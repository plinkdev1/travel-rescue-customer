/**
 * Customer-facing v2 read API for kit selection + modular pricing (Addendum 1 §5).
 * `quoteModular` is the deterministic quote the booking screen calls live; `skusForTier`
 * lists the sealable size/variant options. The math lives in the pure `lib/pricing.ts`.
 */
import { ConvexError, v } from "convex/values";
import { getInTenant } from "./lib/access";
import { publicQuery, staffMutation, staffQuery, viewerQuery } from "./lib/functions";
import {
  computeModularQuote,
  DEFAULT_KIT_FEE_MINOR,
  DEFAULT_PROTECTION_MINOR,
  type ComponentPricingSet,
  type ComponentType,
} from "./lib/pricing";
import { PERMISSIONS } from "./lib/rbac";
import { count, minorAmount } from "./lib/validators";

const choice = v.union(v.literal("rent"), v.literal("keep"));
const componentArg = v.union(v.literal("bag"), v.literal("clothing"), v.literal("footwear"));
/** The live modular quote for the booking screen. Works signed out. */
export const quoteModular = viewerQuery({
  args: {
    tierId: v.id("tiers"),
    days: v.number(),
    componentChoices: v.object({ bag: v.optional(choice), clothing: v.optional(choice), footwear: v.optional(choice) }),
    protectionOptIn: v.optional(v.boolean()),
    /** Apply the caller's own wallet credit (ignored when signed out). */
    applyCredit: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const tier = await ctx.db.get(args.tierId);
    if (tier === null || !tier.active) throw new ConvexError({ code: "TIER_NOT_FOUND" });
    const days = count(args.days, { field: "days", min: 1, max: 90 });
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
    const plan = await ctx.db.query("protectionPlans").withIndex("by_tenant", (q) => q.eq("tenantId", tier.tenantId)).first();
    // The credit is the caller's own balance — never an amount the client names.
    const viewer = ctx.viewer;
    const creditMinor = args.applyCredit === true && viewer !== null && viewer.tenantId === tier.tenantId ? viewer.walletCreditMinor : 0;
    return computeModularQuote({
      days,
      componentChoices: args.componentChoices,
      pricing,
      kitFeeMinor: DEFAULT_KIT_FEE_MINOR,
      protectionMinor: plan?.feeMinor ?? DEFAULT_PROTECTION_MINOR,
      protectionOptIn: args.protectionOptIn,
      creditMinor,
    });
  },
});

export const skusForTier = publicQuery({
  args: { tierId: v.id("tiers") },
  handler: async (ctx, { tierId }) => {
    const tier = await ctx.db.get(tierId);
    if (tier === null || !tier.active) return [];
    const rows = await ctx.db.query("kitSkus").withIndex("by_tier", (q) => q.eq("tierId", tierId)).collect();
    return rows
      .filter((s) => s.active)
      .map((s) => ({ _id: s._id, sizeCode: s.sizeCode, variantKey: s.variantKey, displayName: s.displayName }));
  },
});

/* ── Staff: catalogue + component pricing ─────────────────────────────────── */

/** All SKUs of the caller's tenant, with their tier name — the Admin catalogue table. */
export const listSkus = staffQuery({
  permission: PERMISSIONS.CATALOGUE_MANAGE,
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("kitSkus").withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId)).collect();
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
export const componentPricing = staffQuery({
  permission: PERMISSIONS.CATALOGUE_MANAGE,
  args: {},
  handler: async (ctx) => {
    const tenantId = ctx.user.tenantId;
    const tiers = await ctx.db.query("tiers").withIndex("by_tenant", (q) => q.eq("tenantId", tenantId)).collect();
    const rows = await ctx.db.query("componentPricing").withIndex("by_tenant", (q) => q.eq("tenantId", tenantId)).collect();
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
            configured: r !== undefined,
          };
        }),
      }));
  },
});

/** Upsert one tier×component price row. Money in minor units. */
export const setComponentPricing = staffMutation({
  permission: PERMISSIONS.CATALOGUE_MANAGE,
  audit: "catalogue.set_component_pricing",
  args: {
    tierId: v.id("tiers"),
    componentType: componentArg,
    dailyMinor: v.number(),
    buyoutMinor: v.number(),
    depositMinor: v.number(),
    replacementMinor: v.number(),
  },
  handler: async (ctx, args) => {
    const tier = await getInTenant(ctx, ctx.user.tenantId, args.tierId);
    const patch = {
      dailyMinor: minorAmount(args.dailyMinor, { field: "dailyMinor" }),
      buyoutMinor: minorAmount(args.buyoutMinor, { field: "buyoutMinor" }),
      depositMinor: minorAmount(args.depositMinor, { field: "depositMinor" }),
      replacementMinor: minorAmount(args.replacementMinor, { field: "replacementMinor" }),
    };
    const existing = await ctx.db
      .query("componentPricing")
      .withIndex("by_tier_component", (q) => q.eq("tierId", tier._id).eq("componentType", args.componentType))
      .first();
    if (existing !== null) await ctx.db.patch(existing._id, patch);
    else await ctx.db.insert("componentPricing", { tenantId: ctx.user.tenantId, tierId: tier._id, componentType: args.componentType, ...patch });
    await ctx.audit({ entityType: "tiers", entityId: tier._id, metadata: { componentType: args.componentType, ...patch } });
    return { ok: true };
  },
});
