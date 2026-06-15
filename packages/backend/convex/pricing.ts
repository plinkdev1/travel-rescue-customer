/**
 * Customer-facing v2 read API for kit selection + modular pricing (Addendum 1 §5).
 * `quoteModular` is the deterministic quote the booking screen calls live; `skusForTier`
 * lists the sealable size/variant options. The math lives in the pure `lib/pricing.ts`.
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { resolveTenant } from "./lib/tenant";
import { requireActor } from "./lib/adminAuth";
import { PERMISSIONS } from "./lib/rbac";
import {
  computeModularQuote,
  DEFAULT_KIT_FEE_MINOR,
  DEFAULT_PROTECTION_MINOR,
  type ComponentPricingSet,
  type ComponentType,
} from "./lib/pricing";

const choice = v.union(v.literal("rent"), v.literal("keep"));
const componentArg = v.union(v.literal("bag"), v.literal("clothing"), v.literal("footwear"));
const selector = { tenantId: v.optional(v.id("tenants")), slug: v.optional(v.string()) };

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

/* ── Admin: catalogue + component pricing (R10) ───────────────────────────── */

/** All SKUs for a tenant, grouped with their tier name — Admin catalogue table. */
export const listSkus = query({
  args: { ...selector },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const rows = await ctx.db.query("kitSkus").withIndex("by_tenant", (q) => q.eq("tenantId", t._id)).collect();
    const out = [];
    for (const s of rows) {
      const tier = await ctx.db.get(s.tierId);
      out.push({
        _id: s._id, tierId: s.tierId, tierName: tier?.name ?? "Tier", sizeCode: s.sizeCode,
        variantKey: s.variantKey, displayName: s.displayName, sealable: s.sealable, active: s.active,
      });
    }
    out.sort((a, b) => (a.tierName + a.sizeCode).localeCompare(b.tierName + b.sizeCode));
    return out;
  },
});

/** Per-tier component pricing rows (bag/clothing/footwear) for the Admin editor. */
export const componentPricing = query({
  args: { ...selector },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const tiers = await ctx.db.query("tiers").withIndex("by_tenant", (q) => q.eq("tenantId", t._id)).collect();
    const rows = await ctx.db.query("componentPricing").withIndex("by_tenant", (q) => q.eq("tenantId", t._id)).collect();
    return tiers
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((tier) => ({
        tierId: tier._id,
        tierName: tier.name,
        components: (["bag", "clothing", "footwear"] as const).map((componentType) => {
          const r = rows.find((x) => x.tierId === tier._id && x.componentType === componentType);
          return {
            componentType,
            dailyMinor: r?.dailyMinor ?? 0,
            buyoutMinor: r?.buyoutMinor ?? 0,
            depositMinor: r?.depositMinor ?? 0,
            replacementMinor: r?.replacementMinor ?? 0,
            configured: !!r,
          };
        }),
      }));
  },
});

/** Upsert one tier×component price row (CATALOGUE_MANAGE). Money in minor units. */
export const setComponentPricing = mutation({
  args: {
    actorUserId: v.id("users"),
    tierId: v.id("tiers"),
    componentType: componentArg,
    dailyMinor: v.number(),
    buyoutMinor: v.number(),
    depositMinor: v.number(),
    replacementMinor: v.number(),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.CATALOGUE_MANAGE);
    for (const k of ["dailyMinor", "buyoutMinor", "depositMinor", "replacementMinor"] as const) {
      if (!Number.isInteger(args[k]) || args[k] < 0) throw new ConvexError({ code: "INVALID_AMOUNT", field: k });
    }
    const existing = await ctx.db
      .query("componentPricing")
      .withIndex("by_tier_component", (q) => q.eq("tierId", args.tierId).eq("componentType", args.componentType))
      .first();
    const patch = { dailyMinor: args.dailyMinor, buyoutMinor: args.buyoutMinor, depositMinor: args.depositMinor, replacementMinor: args.replacementMinor };
    if (existing) {
      await ctx.db.patch(existing._id, patch);
    } else {
      await ctx.db.insert("componentPricing", { tenantId: actor.tenantId, tierId: args.tierId, componentType: args.componentType, ...patch });
    }
    return { ok: true };
  },
});
