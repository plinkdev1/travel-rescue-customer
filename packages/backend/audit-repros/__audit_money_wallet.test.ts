/**
 * TEMPORARY AUDIT FILE — wallet credit / UGC reward / protection. Delete after the audit.
 * Each test asserts the CORRECT behaviour; a failure reproduces the bug.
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
  const tiers = await t.query(api.catalogue.listTiers, {});
  const spots = await t.query(api.spots.nearby, { regionId: res.regions.lisbon as Id<"serviceRegions"> });
  const wallet = async () => t.run(async (ctx: any) => (await ctx.db.get(customer._id)).walletCreditMinor as number);
  const start = Date.now() + 10 * DAY;
  const book = (extra: Record<string, unknown> = {}) =>
    t.mutation(api.reservations.createReservation, {
      userId: customer._id,
      tierId: tiers[0]._id,
      startAt: start,
      endAt: start + 2 * DAY,
      fulfillmentMode: "spot_pickup",
      spotId: spots[0]._id,
      ...extra,
    } as any);
  return { t, res, customer, tiers, spots, wallet, book };
}

describe("AUDIT wallet credit", () => {
  test("W1: ugc.requestShare must not let the caller choose the reward amount", async () => {
    const { t, customer, wallet, book } = await setup();
    const before = await wallet();
    const out = await book(); // merely `confirmed` — not completed, nothing shared yet
    await t.mutation(api.ugc.requestShare, { reservationId: out.reservationId, rewardMinor: 5_000_000 });
    await t.mutation(api.ugc.recordShare, { actorUserId: customer._id, reservationId: out.reservationId });
    const gained = (await wallet()) - before;
    console.log("W1 wallet gained (minor):", gained);
    expect(gained).toBeLessThanOrEqual(500); // server default reward is 500
  });

  test("W1b: the minted credit then pays for a Luxury booking in full", async () => {
    const { t, customer, tiers, book } = await setup();
    const out = await book();
    await t.mutation(api.ugc.requestShare, { reservationId: out.reservationId, rewardMinor: 5_000_000 });
    await t.mutation(api.ugc.recordShare, { actorUserId: customer._id, reservationId: out.reservationId });
    const lux = await book({ tierId: tiers[3]._id, applyCredit: true, waiver: true });
    console.log("W1b luxury booking totalMinor charged to card:", lux.totalMinor);
    expect(lux.totalMinor).toBeGreaterThan(0);
  });

  test("W2: book -> share -> cancel loop must not accumulate credit", async () => {
    const { t, customer, wallet, book } = await setup();
    const before = await wallet();
    let refunded = 0;
    let charged = 0;
    for (let i = 0; i < 3; i++) {
      const out = await book();
      charged += out.totalMinor;
      await t.mutation(api.ugc.recordShare, { actorUserId: customer._id, reservationId: out.reservationId });
      const c = await t.mutation(api.reservations.cancel, { actorUserId: customer._id, reservationId: out.reservationId });
      refunded += c.cashRefundMinor;
    }
    console.log("W2 charged:", charged, "refunded:", refunded, "wallet delta:", (await wallet()) - before);
    expect(refunded).toBe(charged); // fully refunded each time …
    expect((await wallet()) - before).toBe(0); // … so no reward should have been kept
  });

  test("W3: a customer who paid for Kit Protection (waiver) can file a claim", async () => {
    const { t, customer, book } = await setup();
    const out = await book({ waiver: true });
    const r = await t.run(async (ctx: any) => ctx.db.get(out.reservationId));
    console.log("W3 waiverMinor charged:", r.waiverMinor, "protectionOptIn:", r.protectionOptIn);
    expect(r.waiverMinor).toBeGreaterThan(0);
    await expect(
      t.mutation(api.protection.fileClaim, {
        actorUserId: customer._id,
        reservationId: out.reservationId,
        type: "damaged",
        amountClaimedMinor: 3000,
      }),
    ).resolves.toBeTruthy();
  });

  test("W4: several approved claims on ONE reservation must not exceed the plan cap in total", async () => {
    const { t, customer, wallet } = await setup();
    const { staffId, reservationId } = await t.run(async (ctx: any) => {
      const tenant = await ctx.db.query("tenants").first();
      const region = await ctx.db.query("serviceRegions").first();
      const tier = await ctx.db.query("tiers").first();
      const admin = (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("admin"));
      const reservationId = await ctx.db.insert("reservations", {
        tenantId: tenant._id, userId: customer._id, tierId: tier._id, serviceRegionId: region._id,
        fulfillmentMode: "spot_pickup", startAt: Date.now(), endAt: Date.now() + DAY, variationSelections: [],
        quantity: 1, rentalMinor: 2400, depositMinor: 6000, waiverMinor: 0, discountMinor: 0, creditAppliedMinor: 0,
        totalMinor: 4500, currency: "EUR", status: "completed", timeline: [{ status: "completed", at: Date.now() }],
        createdAt: Date.now(), protectionOptIn: true,
      });
      return { staffId: admin._id, reservationId };
    });
    const before = await wallet();
    const cap = 1_000_000; // seeded plan coverageCapMinor
    for (let i = 0; i < 3; i++) {
      const { claimId } = await t.mutation(api.protection.fileClaim, { actorUserId: customer._id, reservationId, type: "lost", amountClaimedMinor: 1_000_000 });
      await t.mutation(api.protection.decideClaim, { actorUserId: staffId, claimId, approve: true });
    }
    const paid = (await wallet()) - before;
    console.log("W4 total protection payout on one reservation:", paid, "cap:", cap);
    expect(paid).toBeLessThanOrEqual(cap);
  });

  test("W5: referee credit for an account that already completed rentals (not a first rescue)", async () => {
    const { t, customer, wallet } = await setup();
    // The seeded demo customer already has a `completed` reservation (RES-LIS-DONE).
    const completedBefore = await t.run(async (ctx: any) =>
      (await ctx.db.query("reservations").withIndex("by_user", (q: any) => q.eq("userId", customer._id)).collect()).filter((r: any) => r.status === "completed").length,
    );
    const before = await wallet();
    const out = await t.mutation(api.referral.redeem, { userId: customer._id, code: "REBOUND-AGENT" }).catch((e: any) => ({ error: String(e) }));
    console.log("W5 prior completed reservations:", completedBefore, "redeem result:", JSON.stringify(out), "wallet delta:", (await wallet()) - before);
    expect(completedBefore).toBeGreaterThan(0);
    expect((await wallet()) - before).toBe(0);
  });
});
