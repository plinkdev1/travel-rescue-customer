/**
 * Brand Drop (Addendum 1 §3.4) — free, brand-supplied merch in the kit's consumable
 * layer (≈€0 cost, brand-funded). Merchants/admins contribute items; kits reference
 * them via `kitSkus.brandDropItemIds`.
 */
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { resolveTenant } from "./lib/tenant";
import { requireActor } from "./lib/adminAuth";
import { PERMISSIONS } from "./lib/rbac";

const selector = { tenantId: v.optional(v.id("tenants")), slug: v.optional(v.string()) };

export const listForTenant = query({
  args: { ...selector, activeOnly: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const rows = await ctx.db.query("brandDropItems").withIndex("by_tenant", (q) => q.eq("tenantId", t._id)).collect();
    return (args.activeOnly === false ? rows : rows.filter((r) => r.active)).map((r) => ({
      _id: r._id,
      name: r.name,
      brandId: r.brandId ?? null,
      photoUrl: r.photoUrl ?? null,
      isSample: r.isSample,
      costToPlatformMinor: r.costToPlatformMinor,
      active: r.active,
    }));
  },
});

export const add = mutation({
  args: {
    actorUserId: v.id("users"),
    name: v.string(),
    brandId: v.optional(v.id("brands")),
    isSample: v.optional(v.boolean()),
    costToPlatformMinor: v.optional(v.number()),
    photoUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.BRANDS_MANAGE);
    const id = await ctx.db.insert("brandDropItems", {
      tenantId: actor.tenantId,
      brandId: args.brandId,
      name: args.name,
      photoUrl: args.photoUrl,
      isSample: args.isSample ?? true,
      costToPlatformMinor: args.costToPlatformMinor ?? 0,
      active: true,
    });
    return { id };
  },
});
