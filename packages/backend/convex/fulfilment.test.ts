import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import { as, asDemo, demoUser, newBackend, type Backend } from "./test.setup";

async function fixtures(t: Backend) {
  await t.mutation(internal.seed.run, {});
  await t.mutation(internal.nodes.migrateFromSpots, {});
  const customer = (await demoUser(t, "customer"));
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
    const t = newBackend();
    const f = await fixtures(t);
    const get = async () => (await t.run(async (ctx) => ctx.db.get(f.reservationId)))!;

    const { jobId } = await (await as(t, f.staffId)).mutation(api.fulfilment.enqueueAssembly, { skuId: f.skuId, hubNodeId: f.hubNodeId, type: "to_order", reservationId: f.reservationId });
    expect((await get()).status).toBe("assigned_kit");

    await (await as(t, f.staffId)).mutation(api.fulfilment.seal, { jobId, sealNumber: "SEAL-1", manifest: [{ name: "Comfort kit" }] });
    await (await as(t, f.staffId)).mutation(api.fulfilment.stage, { jobId, dispenseNodeId: f.dispenseNodeId });
    expect((await get()).status).toBe("staged");

    // A wrong seal at dispense blocks the handover — and the attempt stays on
    // record (it used to be thrown away together with the refused handover).
    const blocked = await (await as(t, f.staffId)).mutation(api.fulfilment.dispense, { reservationId: f.reservationId, sealNumberSeen: "WRONG" });
    expect(blocked).toEqual({ ok: false, code: "SEAL_INTEGRITY_FAILED" });
    expect((await get()).status).toBe("staged");
    const mismatch = await t.run(async (ctx) => (await ctx.db.query("custodyEvents").collect()).find((e) => e.sealIntegrity === "mismatch"));
    expect(mismatch).toMatchObject({ hop: "dispensed", sealNumberSeen: "WRONG", reservationId: f.reservationId });
    await (await as(t, f.staffId)).mutation(api.fulfilment.dispense, { reservationId: f.reservationId, sealNumberSeen: "SEAL-1" });
    const afterDispense = await get();
    expect(afterDispense.status).toBe("dispensed");
    expect(afterDispense.outboundCustodyOk).toBe(true);

    await (await as(t, f.customer._id)).mutation(api.fulfilment.openByCustomer, { reservationId: f.reservationId, contentsPhotoId: "photo://open" });
    expect((await get()).status).toBe("active");

    const { returnSealNumber } = await (await as(t, f.customer._id)).mutation(api.fulfilment.startReturn, { reservationId: f.reservationId });
    // return gate: missing photos rejected
    await expect((await as(t, f.customer._id)).mutation(api.fulfilment.submitReturn, { reservationId: f.reservationId, returnSealNumber })).rejects.toThrow();
    await (await as(t, f.customer._id)).mutation(api.fulfilment.submitReturn, { reservationId: f.reservationId, returnSealNumber, contentsPhotoId: "photo://contents", sealedBagPhotoId: "photo://bag" });
    expect((await get()).status).toBe("returned_sealed");

    await (await as(t, f.staffId)).mutation(api.fulfilment.receiveAtNode, { reservationId: f.reservationId, nodeId: f.dispenseNodeId, sealNumberSeen: returnSealNumber });
    // a sealed_only node cannot open at QC
    await expect((await as(t, f.staffId)).mutation(api.fulfilment.qcOpen, { reservationId: f.reservationId, qcNodeId: f.dispenseNodeId })).rejects.toThrow();
    await (await as(t, f.staffId)).mutation(api.fulfilment.qcOpen, { reservationId: f.reservationId, qcNodeId: f.hubNodeId });
    expect((await get()).status).toBe("qc");
    await (await as(t, f.staffId)).mutation(api.fulfilment.qcComplete, { reservationId: f.reservationId, passed: true });
    expect((await get()).status).toBe("completed");

    const hops = await t.run(async (ctx) => (await ctx.db.query("custodyEvents").collect()).filter((e) => e.reservationId === f.reservationId).map((e) => e.hop));
    for (const h of ["hub_sealed", "staged", "dispensed", "opened_by_customer", "customer_resealed", "received_at_node", "opened_at_qc"]) {
      expect(hops).toContain(h);
    }
  });

  test("a non-staff customer cannot run privileged hub hops", async () => {
    const t = newBackend();
    const f = await fixtures(t);
    await expect(
      (await as(t, f.customer._id)).mutation(api.fulfilment.enqueueAssembly, { skuId: f.skuId, hubNodeId: f.hubNodeId, type: "to_order", reservationId: f.reservationId }),
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(t.mutation(api.fulfilment.enqueueAssembly, { skuId: f.skuId, hubNodeId: f.hubNodeId, type: "to_order" })).rejects.toThrow(/UNAUTHENTICATED/);
  });

  test("staff act only at the node they work at", async () => {
    const t = newBackend();
    const f = await fixtures(t);
    // The demo agent holds orders:fulfil but works at a sealed dispense point, not at this hub.
    const agent = await asDemo(t, "agent");
    await expect(agent.mutation(api.fulfilment.enqueueAssembly, { skuId: f.skuId, hubNodeId: f.hubNodeId, type: "to_stock" })).rejects.toThrow(/NOT_YOUR_NODE/);
    // The back office prepares a kit and stages it at a point where the agent does NOT work…
    const staff = await as(t, f.staffId);
    const { jobId } = await staff.mutation(api.fulfilment.enqueueAssembly, { skuId: f.skuId, hubNodeId: f.hubNodeId, type: "to_order", reservationId: f.reservationId });
    await staff.mutation(api.fulfilment.seal, { jobId, sealNumber: "SEAL-9" });
    const elsewhere = await t.run(async (ctx) => {
      const agentUser = (await ctx.db.query("users").collect()).find((u) => u.isDemo && u.roles.includes("agent"))!;
      return (await ctx.db.query("nodes").collect()).find((n) => n.roles.includes("dispense_point") && n._id !== agentUser.providerProfile?.homeNodeId && n.ownerUserId !== agentUser._id)!._id;
    });
    await staff.mutation(api.fulfilment.stage, { jobId, dispenseNodeId: elsewhere });
    // …so the agent cannot hand it over, even knowing the seal number.
    await expect(agent.mutation(api.fulfilment.dispense, { reservationId: f.reservationId, sealNumberSeen: "SEAL-9" })).rejects.toThrow(/NOT_YOUR_NODE/);
    await expect(agent.mutation(api.fulfilment.receiveAtNode, { reservationId: f.reservationId, nodeId: f.hubNodeId, sealNumberSeen: "x-y-z" })).rejects.toThrow(/NOT_YOUR_NODE/);
  });

  test("only the booking's customer can open, start or submit its return", async () => {
    const t = newBackend();
    const f = await fixtures(t);
    const stranger = await asDemo(t, "driver");
    for (const call of [
      () => stranger.mutation(api.fulfilment.openByCustomer, { reservationId: f.reservationId }),
      () => stranger.mutation(api.fulfilment.startReturn, { reservationId: f.reservationId }),
      () => stranger.mutation(api.fulfilment.submitReturn, { reservationId: f.reservationId, returnSealNumber: "RET-1", contentsPhotoId: "a", sealedBagPhotoId: "b" }),
    ]) {
      await expect(call()).rejects.toThrow(/NOT_FOUND/);
    }
    await expect(t.mutation(api.fulfilment.startReturn, { reservationId: f.reservationId })).rejects.toThrow(/UNAUTHENTICATED/);
  });
});
