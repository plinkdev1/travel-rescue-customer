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
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { as, newBackend, type Backend } from "./test.setup";

const DAY = 24 * 60 * 60 * 1000;
const REWARD = 1000;

async function setup(t: Backend) {
  await t.mutation(internal.seed.run, {});
  return t.run(async (ctx) => {
    const tenant = (await ctx.db.query("tenants").first())!;
    const region = (await ctx.db.query("serviceRegions").first())!;
    const tier = (await ctx.db.query("tiers").first())!;
    const hub = (await ctx.db.query("nodes").collect()).find((n) => n.roles.includes("qc_hub"))!;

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

    return { tenantId: tenant._id, regionId: region._id, tierId: tier._id, hubId: hub._id, referrerId, refereeId, staffId };
  });
}

/** Insert a reservation for `userId` already at the `qc` stage with an in-QC kit,
 *  so `fulfilment.qcComplete` can drive it through the real `completed` hook. */
async function makeQcReservation(
  t: Backend,
  f: { tenantId: Id<"tenants">; regionId: Id<"serviceRegions">; tierId: Id<"tiers">; hubId: Id<"nodes">; refereeId: Id<"users"> },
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
      state: "in_qc", assignedReservationId: reservationId, currentNodeId: f.hubId,
    });
    await ctx.db.patch(reservationId, { physicalKitId: kitId });
    return reservationId;
  });
}

const getUser = (t: Backend, id: Id<"users">) =>
  t.run(async (ctx) => (await ctx.db.get(id))!);
const referralsFor = (t: Backend, referrerId: Id<"users">) =>
  t.run(async (ctx) =>
    (await ctx.db.query("referrals").withIndex("by_referrer", (q) => q.eq("referrerUserId", referrerId)).collect()),
  );

describe("referral redeem", () => {
  test("redeem sets referredBy, grants the referee 1000, and opens a pending row", async () => {
    const t = newBackend();
    const f = await setup(t);

    const out = await (await as(t, f.refereeId)).mutation(api.referral.redeem, { code: "REF-RAE" });
    expect(out).toEqual({ ok: true, creditMinor: REWARD, currency: "EUR" });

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
    const summary = await (await as(t, f.referrerId)).query(api.referral.myReferral, {});
    expect(summary).toMatchObject({ code: "REF-RAE", currency: "EUR", invitedCount: 1, earnedMinor: 0 });
  });

  test("self-referral is rejected", async () => {
    const t = newBackend();
    const f = await setup(t);
    await expect((await as(t, f.referrerId)).mutation(api.referral.redeem, { code: "REF-RAE" })).rejects.toThrow();
  });

  test("an unknown code is refused, and guessing is slowed", async () => {
    const t = newBackend();
    const f = await setup(t);
    const referee = await as(t, f.refereeId);
    // A wrong guess is an answer, not an exception — so the attempt counts.
    for (let i = 0; i < 5; i++) {
      expect(await referee.mutation(api.referral.redeem, { code: `NOPE-${i}` })).toEqual({ ok: false, reason: "UNKNOWN_CODE" });
    }
    // Out of guesses for now — even the right code has to wait.
    await expect(referee.mutation(api.referral.redeem, { code: "REF-RAE" })).rejects.toThrow(/RATE_LIMITED/);
    expect((await getUser(t, f.refereeId)).walletCreditMinor).toBe(0);
    // Someone else is not slowed by this account's guesses.
    expect((await (await as(t, f.staffId)).mutation(api.referral.redeem, { code: "REF-RAE" })).ok).toBe(true);
  });

  test("double-redeem is rejected (one code per account)", async () => {
    const t = newBackend();
    const f = await setup(t);
    await (await as(t, f.refereeId)).mutation(api.referral.redeem, { code: "REF-RAE" });
    await expect((await as(t, f.refereeId)).mutation(api.referral.redeem, { code: "REF-RAE" })).rejects.toThrow();
    // Still exactly one referral row + the referee credited only once.
    expect((await referralsFor(t, f.referrerId)).length).toBe(1);
    expect((await getUser(t, f.refereeId)).walletCreditMinor).toBe(REWARD);
  });

  test("redeem throws when referrals are disabled for the tenant", async () => {
    const t = newBackend();
    const f = await setup(t);
    await t.run(async (ctx: any) => {
      const tenant = (await ctx.db.get(f.tenantId))!;
      await ctx.db.patch(f.tenantId, {
        paymentConfig: { ...tenant.paymentConfig, referralsEnabled: false },
      });
    });
    await expect((await as(t, f.refereeId)).mutation(api.referral.redeem, { code: "REF-RAE" })).rejects.toThrow();
  });
});

describe("referrer reward on first completion", () => {
  test("completing the referee's first reservation credits the referrer 1000 and flips the row to credited", async () => {
    const t = newBackend();
    const f = await setup(t);

    await (await as(t, f.refereeId)).mutation(api.referral.redeem, { code: "REF-RAE" });
    expect((await getUser(t, f.referrerId)).walletCreditMinor).toBe(0); // not yet — pending

    const reservationId = await makeQcReservation(t, f, Date.now());
    await (await as(t, f.staffId)).mutation(api.fulfilment.qcComplete, { reservationId, passed: true });

    // Referrer is now credited the reward; the row flipped to credited.
    expect((await getUser(t, f.referrerId)).walletCreditMinor).toBe(REWARD);
    const rows = await referralsFor(t, f.referrerId);
    expect(rows.length).toBe(1);
    expect(rows[0].status).toBe("credited");

    // myReferral surfaces the earnings for the referrer.
    const summary = await (await as(t, f.referrerId)).query(api.referral.myReferral, {});
    expect(summary).toMatchObject({ invitedCount: 1, earnedMinor: REWARD });
  });

  test("a second completed reservation does NOT double-credit the referrer", async () => {
    const t = newBackend();
    const f = await setup(t);
    await (await as(t, f.refereeId)).mutation(api.referral.redeem, { code: "REF-RAE" });

    const first = await makeQcReservation(t, f, Date.now());
    await (await as(t, f.staffId)).mutation(api.fulfilment.qcComplete, { reservationId: first, passed: true });
    expect((await getUser(t, f.referrerId)).walletCreditMinor).toBe(REWARD);

    // A later, second completed reservation for the same referee must not pay again.
    const second = await makeQcReservation(t, f, Date.now() + DAY);
    await (await as(t, f.staffId)).mutation(api.fulfilment.qcComplete, { reservationId: second, passed: true });

    expect((await getUser(t, f.referrerId)).walletCreditMinor).toBe(REWARD); // unchanged
    const credited = (await referralsFor(t, f.referrerId)).filter((r: any) => r.status === "credited");
    expect(credited.length).toBe(1);
  });

  test("completing a reservation for a non-referred user credits nobody", async () => {
    const t = newBackend();
    const f = await setup(t);
    // referee never redeemed → no referredBy → no referral payout on completion.
    const reservationId = await makeQcReservation(t, f, Date.now());
    await (await as(t, f.staffId)).mutation(api.fulfilment.qcComplete, { reservationId, passed: true });
    expect((await getUser(t, f.referrerId)).walletCreditMinor).toBe(0);
    expect((await referralsFor(t, f.referrerId)).length).toBe(0);
  });
});
