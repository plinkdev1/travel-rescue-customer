/**
 * E12 (customer choice + separate ratings) and E11/Phase-7 (payout settlement)
 * verification — all offline via convex-test against the seed.
 */
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { as, asDemo, day, demoUser, newBackend } from "./test.setup";

const DAY = 24 * 60 * 60 * 1000;

async function seeded() {
  const t = newBackend();
  const res = await t.mutation(internal.seed.run, {});
  return { t, res };
}

describe("E12 — customer choice & ratings", () => {
  test("spots.ranked scores handover + return points (1-based rank, descending score)", async () => {
    const { t, res } = await seeded();
    const lisbon = res.regions.lisbon as Id<"serviceRegions">;
    const london = res.regions.london as Id<"serviceRegions">;

    const handover = await t.query(api.spots.ranked, { regionId: lisbon, purpose: "handover" });
    expect(handover.length).toBeGreaterThan(0);
    handover.forEach((s, i) => expect(s.rank).toBe(i + 1));
    for (let i = 1; i < handover.length; i++) {
      expect(handover[i].score).toBeLessThanOrEqual(handover[i - 1].score);
    }

    // Handover ranked for a specific tier only surfaces points that can dispense it.
    const tier3 = await t.query(api.spots.ranked, { regionId: lisbon, purpose: "handover", tierLevel: 3 });
    expect(tier3.every((s) => s.hasTierStock)).toBe(true);

    // Return points are intake in the home city; stock is irrelevant.
    const ret = await t.query(api.spots.ranked, { regionId: london, purpose: "return" });
    expect(ret.length).toBeGreaterThan(0);
    expect(ret[0].rank).toBe(1);
  });

  test("driver.availableForHire ranks active delivery drivers with an ETA hint", async () => {
    const { t } = await seeded();
    // Choosing a driver is part of booking, so it needs an account…
    await expect(t.query(api.driver.availableForHire, {})).rejects.toThrow(/UNAUTHENTICATED/);
    const drivers = await (await asDemo(t, "customer")).query(api.driver.availableForHire, {});
    expect(drivers.length).toBeGreaterThanOrEqual(1);
    expect(drivers[0].rank).toBe(1);
    expect(drivers[0].ratingAvg).toBeGreaterThan(0);
    expect(typeof drivers[0].etaMinutes).toBe("number");
    // Free drivers sort ahead of busy ones.
    for (let i = 1; i < drivers.length; i++) {
      expect(Number(drivers[i].busy)).toBeGreaterThanOrEqual(Number(drivers[i - 1].busy));
    }
  });

  test("createReservation persists the handover / return choices + resolves party users", async () => {
    const { t, res } = await seeded();
    const customer = (await demoUser(t, "customer"));
    const tiers = await t.query(api.catalogue.listTiers, {});
    const start = day(30);

    // Owned spots (have an ownerUserId) so settlement can resolve a payee.
    const owned = await t.run(async (ctx) => {
      const all = (await ctx.db.query("spots").collect()).filter((s) => s.ownerUserId);
      const lis = all.find((s) => s.serviceRegionId === res.regions.lisbon)!;
      const lon = all.find((s) => s.serviceRegionId === res.regions.london)!;
      return { handlerSpotId: lis._id, returnSpotId: lon._id };
    });

    const out = await (await as(t, customer._id)).mutation(api.reservations.createReservation, {
      tierId: tiers[1]._id,
      startAt: start,
      endAt: start + 3 * DAY,
      fulfillmentMode: "spot_pickup",
      spotId: owned.handlerSpotId,
      returnRegionId: res.regions.london as Id<"serviceRegions">,
      returnSpotId: owned.returnSpotId });

    const r = (await t.run(async (ctx) => ctx.db.get(out.reservationId)))!;
    expect(r.handlerSpotId).toBe(owned.handlerSpotId);
    expect(r.returnRegionId).toBe(res.regions.london);
    expect(r.returnSpotId).toBe(owned.returnSpotId);
    expect(r.handlerUserId).toBeTruthy();
    expect(r.returnerUserId).toBeTruthy();
  });

  test("reviews.rateableForReservation lists separate parties + tracks alreadyRated", async () => {
    const { t } = await seeded();
    const customer = (await demoUser(t, "customer"));
    // The seeded completed Lisbon→London journey: pickup spot + return point + servicer.
    const completed = (await t.run(async (ctx) =>
      (await ctx.db.query("reservations").collect()).find((r) => r.qrCode === "RES-LIS-DONE"),
    ))!;

    const rateable = await (await as(t, customer._id)).query(api.reviews.rateableForReservation, {
      reservationId: completed._id });
    const pickup = rateable.find((e) => e.kind === "Pickup spot");
    const servicer = rateable.find((e) => e.subjectType === "servicer");
    // Seed already left a spot review on this reservation → pickup is rated.
    expect(pickup?.alreadyRated).toBe(true);
    expect(servicer).toBeTruthy();
    expect(servicer!.alreadyRated).toBe(false);

    // Rate the servicer (separate dimension) → it flips to rated.
    await (await as(t, customer._id)).mutation(api.reviews.create, {
      subjectType: "servicer",
      subjectId: servicer!.subjectId,
      stars: 5,
      reservationId: completed._id });
    const after = await (await as(t, customer._id)).query(api.reviews.rateableForReservation, {
      reservationId: completed._id });
    expect(after.find((e) => e.subjectType === "servicer")?.alreadyRated).toBe(true);
  });
});

describe("E11/Phase-7 — payout settlement", () => {
  test("payouts.settle pays handler + returner + storage and is idempotent", async () => {
    const { t, res } = await seeded();
    const customer = (await demoUser(t, "customer"));
    const tiers = await t.query(api.catalogue.listTiers, {});
    const start = day(39);

    const owned = await t.run(async (ctx) => {
      const all = (await ctx.db.query("spots").collect()).filter((s) => s.ownerUserId);
      const lis = all.find((s) => s.serviceRegionId === res.regions.lisbon)!;
      const lon = all.find((s) => s.serviceRegionId === res.regions.london)!;
      return { handlerSpotId: lis._id, returnSpotId: lon._id };
    });

    const out = await (await as(t, customer._id)).mutation(api.reservations.createReservation, {
      tierId: tiers[2]._id,
      startAt: start,
      endAt: start + 4 * DAY,
      fulfillmentMode: "spot_pickup",
      spotId: owned.handlerSpotId,
      returnRegionId: res.regions.london as Id<"serviceRegions">,
      returnSpotId: owned.returnSpotId });

    // Move it to a settleable state (test setup; the partner flow does this live).
    await t.run(async (ctx) => {
      const r = (await ctx.db.get(out.reservationId))!;
      await ctx.db.patch(out.reservationId, {
        status: "returned",
        timeline: [...r.timeline, { status: "returned" as const, at: Date.now() }],
      });
    });

    const adminId = await t.run(async (ctx) =>
      (await ctx.db.query("users").collect()).find((u) => u.roles.includes("admin"))!._id,
    );

    const settled = await (await as(t, adminId)).mutation(api.payouts.settle, {
      reservationId: out.reservationId });
    const roles = settled.created.map((c) => c.role).sort();
    expect(roles).toContain("handler");
    expect(roles).toContain("returner");
    expect(roles).toContain("storage");

    // Re-running settles nothing new.
    const again = await (await as(t, adminId)).mutation(api.payouts.settle, {
      reservationId: out.reservationId });
    expect(again.created.length).toBe(0);

    const ledger = await (await as(t, adminId)).query(api.payouts.listForReservation, { reservationId: out.reservationId });
    expect(ledger.length).toBeGreaterThanOrEqual(3);
    expect(ledger.every((l) => l.status === "paid")).toBe(true);
    // Who was paid what is for the back office: not the customer, not the public.
    await expect((await asDemo(t, "customer")).query(api.payouts.listForReservation, { reservationId: out.reservationId })).rejects.toThrow(/NOT_FOUND/);
    await expect(t.query(api.payouts.listForReservation, { reservationId: out.reservationId })).rejects.toThrow(/UNAUTHENTICATED/);
  });

  test("payouts.settle refuses a reservation that is not yet returned/completed", async () => {
    const { t } = await seeded();
    const adminId = await t.run(async (ctx) =>
      (await ctx.db.query("users").collect()).find((u) => u.roles.includes("admin"))!._id,
    );
    const confirmed = (await t.run(async (ctx) =>
      (await ctx.db.query("reservations").collect()).find((r) => r.status === "confirmed"),
    ))!;
    await expect(
      (await as(t, adminId)).mutation(api.payouts.settle, { reservationId: confirmed._id }),
    ).rejects.toThrow();
  });
});
