import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

async function fixtures(t: ReturnType<typeof convexTest>) {
  await t.mutation(internal.seed.run, {});
  await t.mutation(internal.nodes.migrateFromSpots, {});
  const customer = (await t.query(api.users.getDemoCustomer, {}))!;
  const ids = await t.run(async (ctx) => {
    const tenant = (await ctx.db.query("tenants").first())!;
    const region = (await ctx.db.query("serviceRegions").first())!;
    const tier = (await ctx.db.query("tiers").first())!;
    const sealedNode = (await ctx.db.query("nodes").first())!; // migrated sealed_only
    const staffId = await ctx.db.insert("users", {
      tenantId: tenant._id, roles: ["owner"], emailVerified: true, phoneVerified: true, authProviders: ["password"],
      locale: "en", marketingOptIn: false, referralCode: "STAFF-" + Math.random().toString(36).slice(2, 7),
      walletCreditMinor: 0, pushTokens: [], createdAt: Date.now(), name: "Hub Staff",
    });
    const hubNodeId = await ctx.db.insert("nodes", {
      tenantId: tenant._id, serviceRegionId: region._id, name: "Central Hub", type: "warehouse",
      trustTier: "trusted", roles: ["assembly_hub", "qc_hub", "concierge"], geo: region.centerGeo, geohash: "hub",
      addressFormatted: "Hub", hours: { open24h: true, days: [] }, status: "active", ratingAvg: 5, ratingCount: 0,
      badges: [], priceFromMinor: 0, isPlatformOwned: true,
    });
    const skuId = await ctx.db.insert("kitSkus", {
      tenantId: tenant._id, tierId: tier._id, sizeCode: "M", variantKey: "default", displayName: "Comfort M",
      componentRefs: {}, consumableItemIds: [], sealable: true, active: true, sortOrder: 0,
    });
    const reservationId = await ctx.db.insert("reservations", {
      tenantId: tenant._id, userId: customer._id, tierId: tier._id, serviceRegionId: region._id,
      fulfillmentMode: "spot_pickup", startAt: Date.now(), endAt: Date.now() + 3 * 86400000, variationSelections: [],
      quantity: 1, rentalMinor: 2400, depositMinor: 6000, waiverMinor: 0, discountMinor: 0, creditAppliedMinor: 0,
      totalMinor: 4500, currency: "EUR", status: "confirmed", timeline: [{ status: "confirmed", at: Date.now() }],
      createdAt: Date.now(), fulfilmentModeV2: "order_ahead", skuId,
    });
    return { tenantId: tenant._id, staffId, hubNodeId, dispenseNodeId: sealedNode._id, skuId, reservationId };
  });
  return { customer, ...ids };
}

describe("fulfilment — order-ahead sealed custody chain (R4)", () => {
  test("full chain assemble→seal→stage→dispense→open→return→receive→qc→complete, with custody events", async () => {
    const t = convexTest(schema, modules);
    const f = await fixtures(t);
    const get = async () => (await t.run(async (ctx) => ctx.db.get(f.reservationId)))!;

    const { jobId } = await t.mutation(api.fulfilment.enqueueAssembly, { actorUserId: f.staffId, skuId: f.skuId, hubNodeId: f.hubNodeId, type: "to_order", reservationId: f.reservationId });
    expect((await get()).status).toBe("assigned_kit");

    await t.mutation(api.fulfilment.seal, { actorUserId: f.staffId, jobId, sealNumber: "SEAL-1", manifest: [{ name: "Comfort kit" }] });
    await t.mutation(api.fulfilment.stage, { actorUserId: f.staffId, jobId, dispenseNodeId: f.dispenseNodeId });
    expect((await get()).status).toBe("staged");

    // wrong seal at dispense is blocked
    await expect(t.mutation(api.fulfilment.dispense, { actorUserId: f.staffId, reservationId: f.reservationId, sealNumberSeen: "WRONG" })).rejects.toThrow();
    await t.mutation(api.fulfilment.dispense, { actorUserId: f.staffId, reservationId: f.reservationId, sealNumberSeen: "SEAL-1" });
    const afterDispense = await get();
    expect(afterDispense.status).toBe("dispensed");
    expect(afterDispense.outboundCustodyOk).toBe(true);

    await t.mutation(api.fulfilment.openByCustomer, { actorUserId: f.customer._id, reservationId: f.reservationId, contentsPhotoId: "photo://open" });
    expect((await get()).status).toBe("active");

    const { returnSealNumber } = await t.mutation(api.fulfilment.startReturn, { actorUserId: f.customer._id, reservationId: f.reservationId });
    // return gate: missing photos rejected
    await expect(t.mutation(api.fulfilment.submitReturn, { actorUserId: f.customer._id, reservationId: f.reservationId, returnSealNumber })).rejects.toThrow();
    await t.mutation(api.fulfilment.submitReturn, { actorUserId: f.customer._id, reservationId: f.reservationId, returnSealNumber, contentsPhotoId: "photo://contents", sealedBagPhotoId: "photo://bag" });
    expect((await get()).status).toBe("returned_sealed");

    await t.mutation(api.fulfilment.receiveAtNode, { actorUserId: f.staffId, reservationId: f.reservationId, nodeId: f.dispenseNodeId, sealNumberSeen: returnSealNumber });
    // a sealed_only node cannot open at QC
    await expect(t.mutation(api.fulfilment.qcOpen, { actorUserId: f.staffId, reservationId: f.reservationId, qcNodeId: f.dispenseNodeId })).rejects.toThrow();
    await t.mutation(api.fulfilment.qcOpen, { actorUserId: f.staffId, reservationId: f.reservationId, qcNodeId: f.hubNodeId });
    expect((await get()).status).toBe("qc");
    await t.mutation(api.fulfilment.qcComplete, { actorUserId: f.staffId, reservationId: f.reservationId, passed: true });
    expect((await get()).status).toBe("completed");

    const hops = await t.run(async (ctx) => (await ctx.db.query("custodyEvents").collect()).filter((e) => e.reservationId === f.reservationId).map((e) => e.hop));
    for (const h of ["hub_sealed", "staged", "dispensed", "opened_by_customer", "customer_resealed", "received_at_node", "opened_at_qc"]) {
      expect(hops).toContain(h);
    }
  });

  test("a non-staff customer cannot run privileged hub hops", async () => {
    const t = convexTest(schema, modules);
    const f = await fixtures(t);
    await expect(
      t.mutation(api.fulfilment.enqueueAssembly, { actorUserId: f.customer._id, skuId: f.skuId, hubNodeId: f.hubNodeId, type: "to_order", reservationId: f.reservationId }),
    ).rejects.toThrow();
  });
});
