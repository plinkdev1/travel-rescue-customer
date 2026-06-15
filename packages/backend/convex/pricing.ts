/**
 * Customer-facing v2 read API for kit selection + modular pricing (Addendum 1 §5).
 * `quoteModular` is the deterministic quote the booking screen calls live; `skusForTier`
 * lists the sealable size/variant options. The math lives in the pure `lib/pricing.ts`.
 */
import { v } from "convex/values";
import { query } from "./_generated/server";
import {
  computeModularQuote,
  DEFAULT_KIT_FEE_MINOR,
  DEFAULT_PROTECTION_MINOR,
  type ComponentPricingSet,
  type ComponentType,
} from "./lib/pricing";

const choice = v.union(v.literal("rent"), v.literal("keep"));

export const quoteModular = query({
  args: {
    tierId: v.id("tiers"),
    days: v.number(),
    componentChoices: v.object({ bag: v.optional(choice), clothing: v.optional(choice), footwear: v.optional(choice) }),
    protectionOptIn: v.optional(v.boolean()),
    creditMinor: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const tier = await ctx.db.get(args.tierId);
    const rows = await ctx.db.query("componentPricing").withIndex("by_tier", (q) => q.eq("tierId", args.tierId)).collect();
    const pricing: Partial<ComponentPricingSet> = {};
    for (const r of rows) {
      pricing[r.componentType as ComponentType] = {
        dailyMinor: r.dailyMinor,
        buyoutMinor: r.buyoutMinor,
        depositMinor: r.depositMinor,
        replacementMinor: r.replacementMinor,
      };
    }
    const plan = tier
      ? await ctx.db.query("protectionPlans").withIndex("by_tenant", (q) => q.eq("tenantId", tier.tenantId)).first()
      : null;
    return computeModularQuote({
      days: args.days,
      componentChoices: args.componentChoices,
      pricing,
      kitFeeMinor: DEFAULT_KIT_FEE_MINOR,
      protectionMinor: plan?.feeMinor ?? DEFAULT_PROTECTION_MINOR,
      protectionOptIn: args.protectionOptIn,
      creditMinor: args.creditMinor,
    });
  },
});

export const skusForTier = query({
  args: { tierId: v.id("tiers") },
  handler: async (ctx, { tierId }) => {
    const rows = await ctx.db.query("kitSkus").withIndex("by_tier", (q) => q.eq("tierId", tierId)).collect();
    return rows
      .filter((s) => s.active)
      .map((s) => ({ _id: s._id, sizeCode: s.sizeCode, variantKey: s.variantKey, displayName: s.displayName }));
  },
});
