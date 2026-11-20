/**
 * Stock allocation — booking decrements spot capacity (guarded against
 * over-allocation), cancelling restores it, and cancel is illegal post-dispense.
 */
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import { as, asDemo, day, demoUser, newBackend } from "./test.setup";

async function setup(availableForTier0 = 1) {
  const t = newBackend();
  const res = await t.mutation(internal.seed.run, {});
  const customer = (await demoUser(t, "customer"));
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
  const book = async () =>
    (await as(t, customer._id)).mutation(api.reservations.createReservation, { tierId, startAt: day(30), endAt: day(32),
      fulfillmentMode: "spot_pickup", spotId });
  return { t, customer, tierId, spotId, avail, book };
}

describe("stock allocation", () => {
  test("booking decrements, over-allocation is blocked, cancel restores", async () => {
    const { t, customer, avail, book } = await setup(1);
    expect(await avail()).toBe(1);

    const out = await book();
    expect(await avail()).toBe(0); // decremented

    await expect(book()).rejects.toThrow(/NO_CAPACITY/); // sold out

    await (await as(t, customer._id)).mutation(api.reservations.cancel, { reservationId: out.reservationId });
    expect(await avail()).toBe(1); // restored

    await book(); // bookable again
    expect(await avail()).toBe(0);
  });

  test("cannot cancel once past dispense (state machine)", async () => {
    const { t, customer, book } = await setup(2);
    const out = await book();
    await t.run(async (ctx: any) => ctx.db.patch(out.reservationId, { status: "completed" }));
    await expect((await as(t, customer._id)).mutation(api.reservations.cancel, { reservationId: out.reservationId })).rejects.toThrow();
  });

  test("only the booking's customer or the back office can cancel it", async () => {
    const { t, customer, avail, book } = await setup(2);
    const out = await book();
    await expect(t.mutation(api.reservations.cancel, { reservationId: out.reservationId })).rejects.toThrow(/UNAUTHENTICATED/);
    // A stranger — and a provider who merely holds reservations:read — cannot.
    await expect((await asDemo(t, "driver")).mutation(api.reservations.cancel, { reservationId: out.reservationId })).rejects.toThrow(/NOT_FOUND/);
    expect(await avail()).toBe(1);
    // The back office can, and it is recorded against the person who did it.
    await (await asDemo(t, "admin")).mutation(api.reservations.cancel, { reservationId: out.reservationId });
    expect(await avail()).toBe(2);
    const audit = await (await asDemo(t, "admin")).query(api.admin.listAuditLogs, {});
    expect(audit.find((entry) => entry.action === "reservation.cancel")).toMatchObject({ actorName: "Demo Admin", entityId: out.reservationId });
    expect(customer._id).toBeTruthy();
  });
});
