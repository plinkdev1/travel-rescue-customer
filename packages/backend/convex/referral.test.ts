/**
 * Referral & earn loop (referral.ts + the fulfilment completion hook).
 *
 * Two-sided reward, €10 (1000 minor) each side:
 *  - referee is credited immediately on redeem;
 *  - referrer is credited only when the referee's FIRST reservation completes,
 *    flipping the referral row pending → credited, and never double-credits.
 *
 * Fresh referrer/referee users are created per test so the assertions don't
 * collide with the demo data the seed inserts (the seeded demo customer is a
 * referrer in its own pre-existing referral rows).
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);
const DAY = 24 * 60 * 60 * 1000;
const REWARD = 1000;

async function setup(t: ReturnType<typeof convexTest>) {
  await t.mutation(internal.seed.run, {});
  return t.run(async (ctx) => {
    const tenant = (await ctx.db.query("tenants").first())!;
    const region = (await ctx.db.query("serviceRegions").first())!;
    const tier = (await ctx.db.query("tiers").first())!;

    const mkUser = (name: string, referralCode: string, walletCreditMinor = 0) =>
      ctx.db.insert("users", {
        tenantId: tenant._id,
        roles: ["customer"],
        emailVerified: true,
        phoneVerified: true,
        authProviders: ["password"],
        locale: "en",
        marketingOptIn: false,
        referralCode,
        walletCreditMinor,
        pushTokens: [],
        createdAt: Date.now(),
        name,
      });

    const referrerId = await mkUser("Referrer Rae", "REF-RAE", 0);
    const refereeId = await mkUser("Referee Remy", "REF-REMY", 0);
    // Staff actor able to drive QC completion (needs servicing:manage via owner role).
    const staffId = await ctx.db.insert("users", {
      tenantId: tenant._id, roles: ["owner"], emailVerified: true, phoneVerified: true,
      authProviders: ["password"], locale: "en", marketingOptIn: false,
      referralCode: "REF-STAFF", walletCreditMinor: 0, pushTokens: [], createdAt: Date.now(), name: "Hub Staff",
    });

    return { tenantId: tenant._id, regionId: region._id, tierId: tier._id, referrerId, refereeId, staffId };
  });
}

/** Insert a reservation for `userId` already at the `qc` stage with an in-QC kit,
 *  so `fulfilment.qcComplete` can drive it through the real `completed` hook. */
async function makeQcReservation(
  t: ReturnType<typeof convexTest>,
  f: { tenantId: Id<"tenants">; regionId: Id<"serviceRegions">; tierId: Id<"tiers">; refereeId: Id<"users"> },
  createdAt: number,
): Promise<Id<"reservations">> {
  return t.run(async (ctx) => {
    const reservationId = await ctx.db.insert("reservations", {
      tenantId: f.tenantId, userId: f.refereeId, tierId: f.tierId, serviceRegionId: f.regionId,
      fulfillmentMode: "spot_pickup", startAt: createdAt, endAt: createdAt + 3 * DAY, variationSelections: [],
      quantity: 1, rentalMinor: 2400, depositMinor: 6000, waiverMinor: 0, discountMinor: 0, creditAppliedMinor: 0,
      totalMinor: 4500, currency: "EUR", status: "qc", timeline: [{ status: "qc", at: createdAt }], createdAt,
    });
    const kitId = await ctx.db.insert("physicalKits", {
      tenantId: f.tenantId, tierId: f.tierId, qrCode: "qr_" + Math.random().toString(36).slice(2, 8),
      state: "in_qc", assignedReservationId: reservationId,
    });
    await ctx.db.patch(reservationId, { physicalKitId: kitId });
    return reservationId;
  });
}

const getUser = (t: ReturnType<typeof convexTest>, id: Id<"users">) =>
  t.run(async (ctx) => (await ctx.db.get(id))!);
const referralsFor = (t: ReturnType<typeof convexTest>, referrerId: Id<"users">) =>
  t.run(async (ctx: any) =>
    (await ctx.db.query("referrals").withIndex("by_referrer", (q: any) => q.eq("referrerUserId", referrerId)).collect()),
  );

describe("referral redeem", () => {
  test("redeem sets referredBy, grants the referee 1000, and opens a pending row", async () => {
    const t = convexTest(schema, modules);
    const f = await setup(t);

    const out = await t.mutation(api.referral.redeem, { userId: f.refereeId, code: "REF-RAE" });
    expect(out).toEqual({ ok: true, creditMinor: REWARD });

    const referee = await getUser(t, f.refereeId);
    expect(referee.referredBy).toBe(f.referrerId);
    expect(referee.walletCreditMinor).toBe(REWARD);

    const rows = await referralsFor(t, f.referrerId);
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({
      status: "pending",
      rewardMinor: REWARD,
      currency: "EUR",
      referrerUserId: f.referrerId,
      refereeUserId: f.refereeId,
      code: "REF-RAE",
    });

    // myReferral reflects the invite for the referrer.
    const summary = await t.query(api.referral.myReferral, { userId: f.referrerId });
    expect(summary).toMatchObject({ code: "REF-RAE", currency: "EUR", invitedCount: 1, earnedMinor: 0 });
  });

  test("self-referral is rejected", async () => {
    const t = convexTest(schema, modules);
    const f = await setup(t);
    await expect(t.mutation(api.referral.redeem, { userId: f.referrerId, code: "REF-RAE" })).rejects.toThrow();
  });

  test("an unknown code is rejected", async () => {
    const t = convexTest(schema, modules);
    const f = await setup(t);
    await expect(t.mutation(api.referral.redeem, { userId: f.refereeId, code: "NOPE-404" })).rejects.toThrow();
  });

  test("double-redeem is rejected (one code per account)", async () => {
    const t = convexTest(schema, modules);
    const f = await setup(t);
    await t.mutation(api.referral.redeem, { userId: f.refereeId, code: "REF-RAE" });
    await expect(t.mutation(api.referral.redeem, { userId: f.refereeId, code: "REF-RAE" })).rejects.toThrow();
    // Still exactly one referral row + the referee credited only once.
    expect((await referralsFor(t, f.referrerId)).length).toBe(1);
    expect((await getUser(t, f.refereeId)).walletCreditMinor).toBe(REWARD);
  });

  test("redeem throws when referrals are disabled for the tenant", async () => {
    const t = convexTest(schema, modules);
    const f = await setup(t);
    await t.run(async (ctx: any) => {
      const tenant = (await ctx.db.get(f.tenantId))!;
      await ctx.db.patch(f.tenantId, {
        paymentConfig: { ...tenant.paymentConfig, referralsEnabled: false },
      });
    });
    await expect(t.mutation(api.referral.redeem, { userId: f.refereeId, code: "REF-RAE" })).rejects.toThrow();
  });
});

describe("referrer reward on first completion", () => {
  test("completing the referee's first reservation credits the referrer 1000 and flips the row to credited", async () => {
    const t = convexTest(schema, modules);
    const f = await setup(t);

    await t.mutation(api.referral.redeem, { userId: f.refereeId, code: "REF-RAE" });
    expect((await getUser(t, f.referrerId)).walletCreditMinor).toBe(0); // not yet — pending

    const reservationId = await makeQcReservation(t, f, Date.now());
    await t.mutation(api.fulfilment.qcComplete, { actorUserId: f.staffId, reservationId, passed: true });

    // Referrer is now credited the reward; the row flipped to credited.
    expect((await getUser(t, f.referrerId)).walletCreditMinor).toBe(REWARD);
    const rows = await referralsFor(t, f.referrerId);
    expect(rows.length).toBe(1);
    expect(rows[0].status).toBe("credited");

    // myReferral surfaces the earnings for the referrer.
    const summary = await t.query(api.referral.myReferral, { userId: f.referrerId });
    expect(summary).toMatchObject({ invitedCount: 1, earnedMinor: REWARD });
  });

  test("a second completed reservation does NOT double-credit the referrer", async () => {
    const t = convexTest(schema, modules);
    const f = await setup(t);
    await t.mutation(api.referral.redeem, { userId: f.refereeId, code: "REF-RAE" });

    const first = await makeQcReservation(t, f, Date.now());
    await t.mutation(api.fulfilment.qcComplete, { actorUserId: f.staffId, reservationId: first, passed: true });
    expect((await getUser(t, f.referrerId)).walletCreditMinor).toBe(REWARD);

    // A later, second completed reservation for the same referee must not pay again.
    const second = await makeQcReservation(t, f, Date.now() + DAY);
    await t.mutation(api.fulfilment.qcComplete, { actorUserId: f.staffId, reservationId: second, passed: true });

    expect((await getUser(t, f.referrerId)).walletCreditMinor).toBe(REWARD); // unchanged
    const credited = (await referralsFor(t, f.referrerId)).filter((r: any) => r.status === "credited");
    expect(credited.length).toBe(1);
  });

  test("completing a reservation for a non-referred user credits nobody", async () => {
    const t = convexTest(schema, modules);
    const f = await setup(t);
    // referee never redeemed → no referredBy → no referral payout on completion.
    const reservationId = await makeQcReservation(t, f, Date.now());
    await t.mutation(api.fulfilment.qcComplete, { actorUserId: f.staffId, reservationId, passed: true });
    expect((await getUser(t, f.referrerId)).walletCreditMinor).toBe(0);
    expect((await referralsFor(t, f.referrerId)).length).toBe(0);
  });
});
