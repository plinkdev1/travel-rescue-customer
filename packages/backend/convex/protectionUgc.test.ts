import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

async function setup(t: ReturnType<typeof convexTest>) {
  await t.mutation(internal.seed.run, {});
  const customer = (await t.query(api.users.getDemoCustomer, {}))!;
  const ids = await t.run(async (ctx) => {
    const tenant = (await ctx.db.query("tenants").first())!;
    const region = (await ctx.db.query("serviceRegions").first())!;
    const tier = (await ctx.db.query("tiers").first())!;
    const staffId = await ctx.db.insert("users", {
      tenantId: tenant._id, roles: ["owner"], emailVerified: true, phoneVerified: true, authProviders: ["password"],
      locale: "en", marketingOptIn: false, referralCode: "ST-" + Math.random().toString(36).slice(2, 7),
      walletCreditMinor: 0, pushTokens: [], createdAt: Date.now(), name: "Ops",
    });
    const baseRes = {
      tenantId: tenant._id, userId: customer._id, tierId: tier._id, serviceRegionId: region._id,
      fulfillmentMode: "spot_pickup" as const, startAt: Date.now(), endAt: Date.now() + 86400000, variationSelections: [],
      quantity: 1, rentalMinor: 2400, depositMinor: 6000, waiverMinor: 0, discountMinor: 0, creditAppliedMinor: 0,
      totalMinor: 4500, currency: "EUR", status: "completed" as const, timeline: [{ status: "completed" as const, at: Date.now() }], createdAt: Date.now(),
    };
    const protectedRes = await ctx.db.insert("reservations", { ...baseRes, protectionOptIn: true });
    const unprotectedRes = await ctx.db.insert("reservations", { ...baseRes, protectionOptIn: false });
    return { staffId, protectedRes, unprotectedRes };
  });
  const wallet = async () => (await t.run(async (ctx) => (await ctx.db.get(customer._id))!.walletCreditMinor));
  return { customer, wallet, ...ids };
}

describe("Kit Protection claims (R5)", () => {
  test("file requires protection opt-in; approve pays capped to wallet; deny pays nothing; RBAC on decide", async () => {
    const t = convexTest(schema, modules);
    const f = await setup(t);

    // no opt-in → cannot file
    await expect(t.mutation(api.protection.fileClaim, { actorUserId: f.customer._id, reservationId: f.unprotectedRes, type: "lost", amountClaimedMinor: 5000 })).rejects.toThrow();

    const { claimId } = await t.mutation(api.protection.fileClaim, { actorUserId: f.customer._id, reservationId: f.protectedRes, type: "damaged", amountClaimedMinor: 5000, evidencePhotoIds: ["photo://dmg"] });

    // a customer cannot adjudicate
    await expect(t.mutation(api.protection.decideClaim, { actorUserId: f.customer._id, claimId, approve: true })).rejects.toThrow();

    const before = await f.wallet();
    const res = await t.mutation(api.protection.decideClaim, { actorUserId: f.staffId, claimId, approve: true, coverageCapMinor: 3000 });
    expect(res.payoutMinor).toBe(3000); // €50 claim capped to €30
    expect(await f.wallet()).toBe(before + 3000);

    // re-deciding a settled claim fails
    await expect(t.mutation(api.protection.decideClaim, { actorUserId: f.staffId, claimId, approve: false })).rejects.toThrow();

    // a denied claim pays nothing
    const second = await t.mutation(api.protection.fileClaim, { actorUserId: f.customer._id, reservationId: f.protectedRes, type: "stolen", amountClaimedMinor: 4000 });
    const w = await f.wallet();
    const denied = await t.mutation(api.protection.decideClaim, { actorUserId: f.staffId, claimId: second.claimId, approve: false });
    expect(denied.payoutMinor).toBe(0);
    expect(await f.wallet()).toBe(w);
  });
});

describe("rescue-moment UGC engine (R5)", () => {
  test("requestShare is idempotent; recordShare rewards once", async () => {
    const t = convexTest(schema, modules);
    const f = await setup(t);

    const p1 = await t.mutation(api.ugc.requestShare, { reservationId: f.protectedRes });
    const p2 = await t.mutation(api.ugc.requestShare, { reservationId: f.protectedRes });
    expect(p2.shareId).toEqual(p1.shareId); // idempotent

    const before = await f.wallet();
    const r1 = await t.mutation(api.ugc.recordShare, { actorUserId: f.customer._id, reservationId: f.protectedRes, text: "Saved my trip!" });
    expect(r1.rewardMinor).toBeGreaterThan(0);
    expect(await f.wallet()).toBe(before + r1.rewardMinor);

    // sharing again grants nothing extra
    const r2 = await t.mutation(api.ugc.recordShare, { actorUserId: f.customer._id, reservationId: f.protectedRes });
    expect(r2.alreadyRewarded).toBe(true);
    expect(await f.wallet()).toBe(before + r1.rewardMinor);
  });
});

describe("Brand Drop (R5)", () => {
  test("staff can add a drop item and list it", async () => {
    const t = convexTest(schema, modules);
    const f = await setup(t);
    await t.mutation(api.brandDrop.add, { actorUserId: f.staffId, name: "Sticker pack", isSample: false, costToPlatformMinor: 0 });
    const items = await t.query(api.brandDrop.listForTenant, {});
    expect(items.some((i) => i.name === "Sticker pack")).toBe(true);
  });
});
