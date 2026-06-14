import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

describe("seed v2 (R7) — the sandbox carries the full v2 model", () => {
  test("nodes/hub, SKUs, component pricing, brand drop, protection plan, sealed stock + feature config", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.seed.run, {});

    const d = await t.run(async (ctx) => ({
      tenant: (await ctx.db.query("tenants").first())!,
      tiers: await ctx.db.query("tiers").collect(),
      skus: await ctx.db.query("kitSkus").collect(),
      pricing: await ctx.db.query("componentPricing").collect(),
      drops: await ctx.db.query("brandDropItems").collect(),
      plans: await ctx.db.query("protectionPlans").collect(),
      nodes: await ctx.db.query("nodes").collect(),
      sealedKits: (await ctx.db.query("physicalKits").collect()).filter((k) => k.state === "sealed_staged"),
    }));

    expect(d.skus.length).toBe(d.tiers.length * 3); // S/M/L per tier
    expect(d.pricing.length).toBe(d.tiers.length * 3); // bag/clothing/footwear per tier
    expect(d.drops.length).toBeGreaterThanOrEqual(4);
    expect(d.plans).toHaveLength(1);
    expect(d.plans[0].isInsurance).toBe(false); // discretionary guarantee, never insurance
    expect(d.nodes.some((n) => n.trustTier === "trusted" && n.roles.includes("assembly_hub"))).toBe(true);
    expect(d.sealedKits.length).toBeGreaterThanOrEqual(3); // pre-sealed instant stock
    for (const k of d.sealedKits) expect(k.outboundSeal?.number).toBeTruthy();

    // feature config resolved + persisted (shape A, concierge on → all three modes available)
    const cfg = await t.query(api.config.effective, {});
    expect(cfg.deploymentShape).toBe("A_owned_hub");
    expect(cfg.fulfilmentModes).toEqual(expect.arrayContaining(["order_ahead", "instant", "concierge"]));
    expect(cfg.protectionIsInsurance).toBe(false);
  });
});
