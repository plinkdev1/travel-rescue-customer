/**
 * Stock allocation — booking decrements spot capacity (guarded against
 * over-allocation), cancelling restores it, and cancel is illegal post-dispense.
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

async function setup(availableForTier0 = 1) {
  const t = convexTest(schema, modules);
  const res = await t.mutation(internal.seed.run, {});
  const customer = (await t.query(api.users.getDemoCustomer, {}))!;
  const tiers = await t.query(api.catalogue.listTiers, {});
  const tierId = tiers[0]._id;
  const spotId = await t.run(async (ctx: any) => {
    const spot = (await ctx.db.query("spots").withIndex("by_region", (q: any) => q.eq("serviceRegionId", res.regions.lisbon)).collect())[0];
    const capacity = (spot.capacity ?? []).map((c: any) => (c.tierId === tierId ? { ...c, available: availableForTier0 } : c));
    if (!capacity.some((c: any) => c.tierId === tierId)) capacity.push({ tierId, available: availableForTier0 });
    await ctx.db.patch(spot._id, { capacity });
    return spot._id;
  });
  const avail = async () =>
    t.run(async (ctx: any) => (await ctx.db.get(spotId)).capacity.find((c: any) => c.tierId === tierId).available);
  const book = () =>
    t.mutation(api.reservations.createReservation, {
      userId: customer._id, tierId, startAt: Date.UTC(2026, 6, 10), endAt: Date.UTC(2026, 6, 12),
      fulfillmentMode: "spot_pickup", spotId,
    });
  return { t, customer, tierId, spotId, avail, book };
}

describe("stock allocation", () => {
  test("booking decrements, over-allocation is blocked, cancel restores", async () => {
    const { t, customer, avail, book } = await setup(1);
    expect(await avail()).toBe(1);

    const out = await book();
    expect(await avail()).toBe(0); // decremented

    await expect(book()).rejects.toThrow(); // sold out → NO_CAPACITY guard

    await t.mutation(api.reservations.cancel, { actorUserId: customer._id, reservationId: out.reservationId });
    expect(await avail()).toBe(1); // restored

    await book(); // bookable again
    expect(await avail()).toBe(0);
  });

  test("cannot cancel once past dispense (state machine)", async () => {
    const { t, customer, book } = await setup(2);
    const out = await book();
    await t.run(async (ctx: any) => ctx.db.patch(out.reservationId, { status: "completed" }));
    await expect(t.mutation(api.reservations.cancel, { actorUserId: customer._id, reservationId: out.reservationId })).rejects.toThrow();
  });
});
