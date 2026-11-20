/**
 * TEMPORARY AUDIT FILE — quote/booking divergence, promo codes, tips, distance pay, dispute bypass.
 * Each test asserts the CORRECT behaviour; a failure reproduces the bug. Delete after the audit.
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);
const DAY = 24 * 60 * 60 * 1000;

async function setup() {
  const t = convexTest(schema, modules);
  const res = await t.mutation(internal.seed.run, {});
  const customer = (await t.query(api.users.getDemoCustomer, {}))!;
  const driver = (await t.query(api.users.getDemoDriver, {}))!;
  const tiers = await t.query(api.catalogue.listTiers, {});
  const spots = await t.query(api.spots.nearby, { regionId: res.regions.lisbon as Id<"serviceRegions"> });
  const ids = await t.run(async (ctx: any) => {
    const users = await ctx.db.query("users").collect();
    return { adminId: users.find((u: any) => u.roles.includes("admin"))._id as Id<"users">, tenantId: users[0].tenantId as Id<"tenants"> };
  });
  const start = Date.now() + 10 * DAY;
  const book = (extra: Record<string, unknown> = {}) =>
    t.mutation(api.reservations.createReservation, {
      userId: customer._id, tierId: tiers[0]._id, startAt: start, endAt: start + 2 * DAY, fulfillmentMode: "spot_pickup", spotId: spots[0]._id, ...extra,
    } as any);
  const getRes = (id: Id<"reservations">) => t.run(async (ctx: any) => ctx.db.get(id));
  return { t, res, customer, driver, tiers, spots, start, book, getRes, ...ids };
}

describe("AUDIT misc money", () => {
  test("M1: the amount charged equals the amount quoted (or the booking is refused)", async () => {
    const { t, tenantId, tiers, spots, start, book } = await setup();
    await t.run(async (ctx: any) => ctx.db.insert("discountCodes", { tenantId, code: "LAST1", kind: "percent", value: 50, maxRedemptions: 1, redeemedCount: 0, active: true }));
    const quote = await t.query(api.reservations.priceQuote, { tierId: tiers[0]._id, startAt: start, endAt: start + 2 * DAY, spotId: spots[0]._id, discountCode: "LAST1" });
    await book({ spotId: spots[2]._id, discountCode: "LAST1" }); // someone else takes the last redemption
    const mine: any = await book({ discountCode: "LAST1" }).catch((e: any) => ({ rejected: String(e).slice(0, 60) }));
    console.log("M1 quoted total:", quote.totalMinor, "| charged:", mine.totalMinor ?? mine);
    expect(mine.rejected ? quote.totalMinor : mine.totalMinor).toBe(quote.totalMinor);
  });

  test("M1b: a tier price change between quote and booking is not silently charged", async () => {
    const { t, adminId, tiers, spots, start, book } = await setup();
    const quote = await t.query(api.reservations.priceQuote, { tierId: tiers[0]._id, startAt: start, endAt: start + 2 * DAY, spotId: spots[0]._id });
    await t.mutation(api.catalogueAdmin.updateTier, { actorUserId: adminId, tierId: tiers[0]._id, patch: { dailyPriceMinor: 4995 } });
    const mine: any = await book().catch((e: any) => ({ rejected: true }));
    console.log("M1b quoted total:", quote.totalMinor, "| charged:", mine.totalMinor ?? "rejected");
    expect(mine.rejected ? quote.totalMinor : mine.totalMinor).toBe(quote.totalMinor);
  });

  test("M2: book+cancel cycles do not burn a promo code's redemptions", async () => {
    const { t, customer, tenantId, book } = await setup();
    const codeId = await t.run(async (ctx: any) => ctx.db.insert("discountCodes", { tenantId, code: "PROMO3", kind: "percent", value: 20, maxRedemptions: 3, redeemedCount: 0, active: true }));
    for (let i = 0; i < 3; i++) {
      const o = await book({ discountCode: "PROMO3" });
      await t.mutation(api.reservations.cancel, { actorUserId: customer._id, reservationId: o.reservationId });
    }
    const code = await t.run(async (ctx: any) => ctx.db.get(codeId));
    const v = await t.query(api.content.validateDiscount, { code: "PROMO3" });
    console.log("M2 redeemedCount after 3 fully-refunded cancellations by ONE user:", code.redeemedCount, "/", code.maxRedemptions, "| still valid:", JSON.stringify(v));
    expect(code.redeemedCount).toBe(0);
  });

  test("M3: a negative tier price cannot be saved (updateTier applies the raw patch)", async () => {
    const { t, adminId, tiers, book } = await setup();
    const saved = await t.mutation(api.catalogueAdmin.updateTier, { actorUserId: adminId, tierId: tiers[0]._id, patch: { dailyPriceMinor: -1995.5, depositMinor: -1 } }).then(() => "saved").catch(() => "rejected");
    const o: any = await book().catch((e: any) => ({ rejected: true }));
    console.log("M3 updateTier(-1995.5):", saved, "| booking totalMinor:", o.totalMinor, "depositMinor:", o.depositMinor);
    expect(saved).toBe("rejected");
  });

  test("M4: tipping is refused on a cancelled reservation and is bounded", async () => {
    const { t, customer, driver, tiers, book, start } = await setup();
    const o = await book({ fulfillmentMode: "delivery", spotId: undefined, deliveryDriverId: driver._id });
    await t.mutation(api.reservations.cancel, { actorUserId: customer._id, reservationId: o.reservationId });
    const tip: any = await t.mutation(api.reservations.tipDriver, { userId: customer._id, reservationId: o.reservationId, amountMinor: 10_000_000 }).catch(() => ({ rejected: true }));
    const earn = await t.query(api.driver.earnings, { driverId: driver._id });
    console.log("M4 tip on a cancelled booking:", JSON.stringify(tip), "| driver tips total:", earn.tipsMinor);
    expect(tip.rejected).toBe(true);
  });

  test("M4b: the customer cannot name an arbitrary non-driver account as `deliveryDriverId`", async () => {
    const { customer, book, getRes } = await setup();
    const o: any = await book({ fulfillmentMode: "delivery", spotId: undefined, deliveryDriverId: customer._id }).catch(() => ({ rejected: true }));
    const r = o.reservationId ? await getRes(o.reservationId) : null;
    console.log("M4b booking with deliveryDriverId = the customer themself:", o.rejected ? "rejected" : "accepted", "| stored deliveryDriverId is the customer:", r?.deliveryDriverId === customer._id);
    expect(o.rejected).toBe(true);
  });

  test("M5: driver distance pay is bounded by the service region (address is not validated)", async () => {
    const { t, customer, driver, tenantId, book } = await setup();
    const far = await t.run(async (ctx: any) => {
      const other = await ctx.db.insert("users", { tenantId, roles: ["customer"], name: "Someone else", emailVerified: false, phoneVerified: false, authProviders: [], locale: "en", marketingOptIn: false, referralCode: "OTHER", walletCreditMinor: 0, pushTokens: [], createdAt: Date.now() });
      return ctx.db.insert("addresses", { userId: other, label: "Far", formatted: "Sydney", geo: { lat: -33.8688, lng: 151.2093 }, isDefault: true });
    });
    const o = await book({ fulfillmentMode: "delivery", spotId: undefined, deliveryAddressId: far });
    const done = await t.mutation(api.driver.completeLeg, { actorDriverId: driver._id, reservationId: o.reservationId });
    console.log("M5 customer paid:", o.totalMinor, "| another user's address in Sydney accepted | driver delivery payout:", done.earningsMinor);
    expect(done.earningsMinor).toBeLessThanOrEqual(o.totalMinor);
  });

  test("M6: a failed QC (dispute) cannot be flipped to `completed` by re-submitting qcComplete(passed: true)", async () => {
    const { t, adminId, book, getRes } = await setup();
    const owned = await t.run(async (ctx: any) => (await ctx.db.query("spots").collect()).find((s: any) => s.ownerUserId)._id);
    const out = await book({ spotId: owned });
    await t.run(async (ctx: any) => {
      const r = await ctx.db.get(out.reservationId);
      const kitId = await ctx.db.insert("physicalKits", { tenantId: r.tenantId, tierId: r.tierId, qrCode: "qr_m6", state: "in_qc", assignedReservationId: out.reservationId });
      await ctx.db.patch(out.reservationId, { status: "qc", physicalKitId: kitId, timeline: [...r.timeline, { status: "qc", at: Date.now() }] });
    });
    await t.mutation(api.fulfilment.qcComplete, { actorUserId: adminId, reservationId: out.reservationId, passed: false, notes: "bag slashed" });
    const mid = await getRes(out.reservationId);
    const again = await t.mutation(api.fulfilment.qcComplete, { actorUserId: adminId, reservationId: out.reservationId, passed: true }).then(() => "accepted").catch(() => "rejected");
    const r = await getRes(out.reservationId);
    const payouts = await t.query(api.payouts.listForReservation, { reservationId: out.reservationId });
    console.log("M6 after fail:", mid.status, "| second qcComplete(passed:true):", again, "| final:", r.status, "| timeline:", r.timeline.map((x: any) => x.status).join(">"), "| last note:", r.timeline[r.timeline.length - 1].note, "| payouts:", payouts.length);
    expect(again).toBe("rejected");
  });

  test("M7: a driver cannot attach themselves to a finished reservation (and collect later tips)", async () => {
    const { t, customer, driver, tenantId, book, getRes } = await setup();
    const driverB = await t.run(async (ctx: any) =>
      ctx.db.insert("users", { tenantId, roles: ["driver"], name: "Driver B", emailVerified: true, phoneVerified: true, authProviders: [], locale: "en", marketingOptIn: false, referralCode: "DRV-B2", walletCreditMinor: 0, pushTokens: [], createdAt: Date.now() }),
    );
    const o = await book({ fulfillmentMode: "delivery", spotId: undefined, deliveryDriverId: driver._id });
    await t.run(async (ctx: any) => {
      const r = await ctx.db.get(o.reservationId);
      await ctx.db.patch(o.reservationId, { status: "completed", timeline: [...r.timeline, { status: "completed", at: Date.now() }] });
    });
    const acc = await t.mutation(api.driver.acceptLeg, { actorDriverId: driverB, reservationId: o.reservationId }).then(() => "accepted").catch(() => "rejected");
    await t.mutation(api.reservations.tipDriver, { userId: customer._id, reservationId: o.reservationId, amountMinor: 500 });
    const r = await getRes(o.reservationId);
    const tipTo = await t.run(async (ctx: any) => (await ctx.db.query("payouts").withIndex("by_reservation", (q: any) => q.eq("reservationId", o.reservationId)).collect()).find((p: any) => p.payeeRole === "tip")?.payeeUserId);
    console.log("M7 acceptLeg on a completed reservation:", acc, "| deliveryDriverId now B:", r.deliveryDriverId === driverB, "| tip paid to B:", tipTo === driverB);
    expect(acc).toBe("rejected");
  });

  test("M8: referrer reward is clawed back / not granted when the referee's 'completed' booking was fully refunded", async () => {
    const { t, adminId, tenantId, tiers, spots, start } = await setup();
    const { referrer, referee } = await t.run(async (ctx: any) => {
      const mk = (name: string, code: string) => ctx.db.insert("users", { tenantId, roles: ["customer"], name, emailVerified: true, phoneVerified: true, authProviders: [], locale: "en", marketingOptIn: false, referralCode: code, walletCreditMinor: 0, pushTokens: [], createdAt: Date.now() });
      return { referrer: await mk("A", "AUD-A"), referee: await mk("B", "AUD-B") };
    });
    await t.mutation(api.referral.redeem, { userId: referee, code: "AUD-A" });
    const o = await t.mutation(api.reservations.createReservation, { userId: referee, tierId: tiers[0]._id, startAt: start, endAt: start + DAY, fulfillmentMode: "spot_pickup", spotId: spots[0]._id, applyCredit: true });
    // the same staff account drives it to completed with no kit, then refunds it in full
    for (const to of ["active", "return_initiated", "returned", "completed"]) await t.mutation(api.partner.advanceStatus, { actorAgentId: adminId, reservationId: o.reservationId, to });
    await t.mutation(api.admin.refundReservation, { actorUserId: adminId, reservationId: o.reservationId });
    const w = await t.run(async (ctx: any) => ({ a: (await ctx.db.get(referrer)).walletCreditMinor, b: (await ctx.db.get(referee)).walletCreditMinor }));
    console.log("M8 referee paid by card:", o.totalMinor, "(refunded in full) | referrer wallet:", w.a, "| referee wallet left:", w.b);
    expect(w.a).toBe(0);
  });
});
