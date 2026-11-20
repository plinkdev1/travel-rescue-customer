import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import { as, demoUser, newBackend, type Backend } from "./test.setup";

async function setup(t: Backend) {
  await t.mutation(internal.seed.run, {});
  return await t.run(async (ctx) => {
    const tenant = (await ctx.db.query("tenants").first())!;
    const region = (await ctx.db.query("serviceRegions").first())!;
    const tier = (await ctx.db.query("tiers").first())!;
    const hub = (await ctx.db.query("nodes").filter((q) => q.eq(q.field("trustTier"), "trusted")).first())!;
    const sku = (await ctx.db.query("kitSkus").first())!;
    const ownerId = await ctx.db.insert("users", {
      tenantId: tenant._id, roles: ["owner"], emailVerified: true, phoneVerified: true, authProviders: ["password"],
      locale: "en", marketingOptIn: false, referralCode: "OWN-" + Math.random().toString(36).slice(2, 7),
      walletCreditMinor: 0, pushTokens: [], createdAt: Date.now(), name: "Owner",
    });
    return { tenantId: tenant._id, regionId: region._id, tierId: tier._id, hubId: hub._id, skuId: sku._id, ownerId };
  });
}

describe("admin v2 — nodes / pricing / custody audit (R10)", () => {
  test("node CRUD enforces the trust invariant (sealed_only may not hold opening roles)", async () => {
    const t = newBackend();
    const f = await setup(t);

    // valid sealed_only dispense/return node
    const { nodeId } = await (await as(t, f.ownerId)).mutation(api.nodes.create, { name: "Baixa Kiosk", type: "shop", trustTier: "sealed_only",
      roles: ["dispense_point", "return_point"], serviceRegionId: f.regionId,
      geo: { lat: 38.71, lng: -9.14 }, addressFormatted: "Baixa" });
    expect(nodeId).toBeTruthy();

    // invalid: a sealed_only node cannot hold an opening role
    await expect(
      (await as(t, f.ownerId)).mutation(api.nodes.create, { name: "Bad", type: "shop", trustTier: "sealed_only",
        roles: ["assembly_hub"], serviceRegionId: f.regionId, geo: { lat: 38.7, lng: -9.1 }, addressFormatted: "x" }),
    ).rejects.toThrow();

    // promoting to trusted + adding qc_hub is allowed; demoting back while keeping qc_hub is not
    await (await as(t, f.ownerId)).mutation(api.nodes.update, { nodeId, trustTier: "trusted", roles: ["dispense_point", "qc_hub"] });
    await expect(
      (await as(t, f.ownerId)).mutation(api.nodes.update, { nodeId, trustTier: "sealed_only" }),
    ).rejects.toThrow();

    // non-privileged actor is rejected
    const customer = (await demoUser(t, "customer"));
    const node = { name: "Corner shop", type: "shop" as const, roles: ["locker" as const], serviceRegionId: f.regionId, geo: { lat: 38.7, lng: -9.1 }, addressFormatted: "Rua X 1" };
    await expect((await as(t, customer._id)).mutation(api.nodes.create, { ...node, trustTier: "sealed_only" })).rejects.toThrow(/FORBIDDEN/);

    // A spot owner manages their own place, but what a node may do with a kit —
    // its trust tier and roles — is the back office's decision, not theirs.
    const spotOwner = await as(t, (await demoUser(t, "spot_owner"))._id);
    await expect(spotOwner.mutation(api.nodes.create, { ...node, trustTier: "trusted", roles: ["assembly_hub"] })).rejects.toThrow(/FORBIDDEN/);
    await expect(spotOwner.mutation(api.nodes.update, { nodeId, name: "Mine now" })).rejects.toThrow(/NOT_YOUR_NODE/);
    const ownNode = (await spotOwner.query(api.nodes.list, {}))[0];
    await spotOwner.mutation(api.nodes.update, { nodeId: ownNode._id, name: "Renamed by its owner" });
    await expect(spotOwner.mutation(api.nodes.update, { nodeId: ownNode._id, trustTier: "trusted" })).rejects.toThrow(/FORBIDDEN/);
  });

  test("migrate is idempotent after seed (nodes already exist)", async () => {
    const t = newBackend();
    const f = await setup(t);
    const res = await (await as(t, f.ownerId)).mutation(api.nodes.migrate, {});
    expect(res.created).toBe(0);
    expect(res.totalSpots).toBeGreaterThan(0);
  });

  test("component pricing upsert is reflected in the read model", async () => {
    const t = newBackend();
    const f = await setup(t);
    await (await as(t, f.ownerId)).mutation(api.pricing.setComponentPricing, { tierId: f.tierId, componentType: "bag",
      dailyMinor: 500, buyoutMinor: 3500, depositMinor: 4000, replacementMinor: 4500 });
    const grid = await (await as(t, f.ownerId)).query(api.pricing.componentPricing, {});
    const tierRow = grid.find((g: any) => g.tierId === f.tierId)!;
    const bag = tierRow.components.find((c: any) => c.componentType === "bag")!;
    expect(bag).toMatchObject({ dailyMinor: 500, buyoutMinor: 3500, configured: true });

    // bad amounts rejected
    await expect(
      (await as(t, f.ownerId)).mutation(api.pricing.setComponentPricing, { tierId: f.tierId, componentType: "bag", dailyMinor: -1, buyoutMinor: 0, depositMinor: 0, replacementMinor: 0 }),
    ).rejects.toThrow();

    const skus = await (await as(t, f.ownerId)).query(api.pricing.listSkus, {});
    expect(skus.length).toBeGreaterThan(0);
    expect(skus[0]).toHaveProperty("tierName");
  });

  test("custody audit surfaces seal events tenant-wide", async () => {
    const t = newBackend();
    const f = await setup(t);
    const before = (await (await as(t, f.ownerId)).query(api.fulfilment.custodyAudit, {})).length; // seed lays a short trail

    const { jobId } = await (await as(t, f.ownerId)).mutation(api.fulfilment.enqueueAssembly, { skuId: f.skuId, hubNodeId: f.hubId, type: "to_stock" });
    await (await as(t, f.ownerId)).mutation(api.fulfilment.seal, { jobId, sealNumber: "AUDIT-1", manifest: [{ name: "kit" }] });

    const audit = await (await as(t, f.ownerId)).query(api.fulfilment.custodyAudit, {});
    expect(audit.length).toBe(before + 1);
    // newest first — the seal we just applied
    expect(audit[0]).toMatchObject({ hop: "hub_sealed", sealIntegrity: "ok", sealNumberSeen: "AUDIT-1" });
    expect(audit[0].nodeTrustTier).toBe("trusted");
  });
});
