import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

/** Stand up a trusted hub + a migrated sealed_only node, plus three staff:
 *  one homed at the hub, one at the sealed node, one with no home node. */
async function setup(t: ReturnType<typeof convexTest>) {
  await t.mutation(internal.seed.run, {});
  await t.mutation(internal.nodes.migrateFromSpots, {});
  const customer = (await t.query(api.users.getDemoCustomer, {}))!;
  const ids = await t.run(async (ctx) => {
    const tenant = (await ctx.db.query("tenants").first())!;
    const region = (await ctx.db.query("serviceRegions").first())!;
    const tier = (await ctx.db.query("tiers").first())!;
    const sealedNode = (await ctx.db.query("nodes").first())!; // migrated → sealed_only dispense/return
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
    const mkStaff = async (name: string, homeNodeId?: any, capabilities: any[] = []) =>
      ctx.db.insert("users", {
        tenantId: tenant._id, roles: ["owner"], emailVerified: true, phoneVerified: true, authProviders: ["password"],
        locale: "en", marketingOptIn: false, referralCode: "S-" + Math.random().toString(36).slice(2, 7),
        walletCreditMinor: 0, pushTokens: [], createdAt: Date.now(), name,
        providerProfile: { type: "agent", capabilities, ratingAvg: 5, ratingCount: 0, status: "active", homeNodeId },
      });
    const hubStaffId = await mkStaff("Hub Staff", hubNodeId, ["assembler", "qc_inspector"]);
    const dispenserId = await mkStaff("Dispenser", sealedNode._id, ["dispenser", "receiver"]);
    const floaterId = await mkStaff("Floater"); // no home node
    const reservationId = await ctx.db.insert("reservations", {
      tenantId: tenant._id, userId: customer._id, tierId: tier._id, serviceRegionId: region._id,
      fulfillmentMode: "spot_pickup", startAt: Date.now(), endAt: Date.now() + 3 * 86400000, variationSelections: [],
      quantity: 1, rentalMinor: 2400, depositMinor: 6000, waiverMinor: 0, discountMinor: 0, creditAppliedMinor: 0,
      totalMinor: 4500, currency: "EUR", status: "confirmed", timeline: [{ status: "confirmed", at: Date.now() }],
      createdAt: Date.now(), fulfilmentModeV2: "order_ahead", skuId,
    });
    return { tenantId: tenant._id, hubNodeId, dispenseNodeId: sealedNode._id, skuId, reservationId, hubStaffId, dispenserId, floaterId };
  });
  return { customer, ...ids };
}

describe("partner node-operator read API (R9)", () => {
  test("nodeContext reflects trust tier + roles — sealed_only can never open, trusted can", async () => {
    const t = convexTest(schema, modules);
    const f = await setup(t);

    const sealed = await t.query(api.fulfilment.nodeContext, { agentId: f.dispenserId });
    expect(sealed.node?.trustTier).toBe("sealed_only");
    expect(sealed.can).toMatchObject({ open: false, dispense: true, receive: true, assemble: false, qc: false });

    const hub = await t.query(api.fulfilment.nodeContext, { agentId: f.hubStaffId });
    expect(hub.node?.trustTier).toBe("trusted");
    expect(hub.can).toMatchObject({ open: true, assemble: true, qc: true });

    const floater = await t.query(api.fulfilment.nodeContext, { agentId: f.floaterId });
    expect(floater.node).toBeNull();
    expect(floater.can).toBeNull();
  });

  test("nodeWork surfaces only role-appropriate work — staged unit appears in the dispenser's queue", async () => {
    const t = convexTest(schema, modules);
    const f = await setup(t);

    // Run the trusted chain up to staging the sealed unit at the dispense node.
    const { jobId } = await t.mutation(api.fulfilment.enqueueAssembly, {
      actorUserId: f.hubStaffId, skuId: f.skuId, hubNodeId: f.hubNodeId, type: "to_order", reservationId: f.reservationId,
    });
    await t.mutation(api.fulfilment.seal, { actorUserId: f.hubStaffId, jobId, sealNumber: "SEAL-9", manifest: [{ name: "Comfort kit" }] });
    await t.mutation(api.fulfilment.stage, { actorUserId: f.hubStaffId, jobId, dispenseNodeId: f.dispenseNodeId });

    // The dispenser at the sealed node sees the staged unit to hand over.
    const work = await t.query(api.fulfilment.nodeWork, { agentId: f.dispenserId });
    expect(work.toDispense.some((d: any) => d.reservationId === f.reservationId && d.outboundSeal === "SEAL-9" && d.status === "staged")).toBe(true);
    // A sealed_only node has no assembly/QC work even if such kits exist.
    expect(work.toAssemble.length).toBe(0);
    expect(work.toQc.length).toBe(0);
    expect(work.inQc.length).toBe(0);

    // The hub doesn't hold staged units (they live at the dispense node), and it can assemble.
    const hubWork = await t.query(api.fulfilment.nodeWork, { agentId: f.hubStaffId });
    expect(hubWork.toDispense.length).toBe(0);
    expect(hubWork.can?.assemble).toBe(true);
  });
});
