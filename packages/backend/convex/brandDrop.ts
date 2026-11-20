/**
 * Brand Drop (Addendum 1 §3.4) — free, brand-supplied merch in the kit's
 * consumable layer. Merchants and admins contribute items; kits reference them
 * via `kitSkus.brandDropItemIds`.
 *
 * Customers see what is in the drop; what an item costs the platform is shown to
 * staff only.
 */
import { v } from "convex/values";
import { getInTenant } from "./lib/access";
import { publicQuery, staffMutation, staffQuery } from "./lib/functions";
import { PERMISSIONS } from "./lib/rbac";
import { resolveTenant } from "./lib/tenant";
import { boundedText, minorAmount, webUrl } from "./lib/validators";

const selector = { tenantId: v.optional(v.id("tenants")), slug: v.optional(v.string()) };

/** The active Brand Drop items of a brand's catalogue. */
export const listForTenant = publicQuery({
  args: { ...selector },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const rows = await ctx.db
      .query("brandDropItems")
      .withIndex("by_tenant", (q) => q.eq("tenantId", t._id))
      .collect();
    return rows
      .filter((r) => r.active)
      .map((r) => ({ _id: r._id, name: r.name, brandId: r.brandId ?? null, photoUrl: r.photoUrl ?? null, isSample: r.isSample }));
  },
});

/** Every Brand Drop item of the tenant, with cost — for the Admin console. */
export const listAdmin = staffQuery({
  permission: PERMISSIONS.BRANDS_MANAGE,
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("brandDropItems")
      .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId))
      .collect();
    return rows.map((r) => ({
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

export const add = staffMutation({
  permission: PERMISSIONS.BRANDS_MANAGE,
  audit: "brand_drop.add",
  args: {
    name: v.string(),
    brandId: v.optional(v.id("brands")),
    isSample: v.optional(v.boolean()),
    costToPlatformMinor: v.optional(v.number()),
    photoUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.brandId !== undefined) await getInTenant(ctx, ctx.user.tenantId, args.brandId);
    const id = await ctx.db.insert("brandDropItems", {
      tenantId: ctx.user.tenantId,
      brandId: args.brandId,
      name: boundedText(args.name, { field: "name", min: 1, max: 120 }),
      photoUrl: args.photoUrl === undefined ? undefined : webUrl(args.photoUrl, "photoUrl"),
      isSample: args.isSample ?? true,
      costToPlatformMinor: args.costToPlatformMinor === undefined ? 0 : minorAmount(args.costToPlatformMinor, { field: "costToPlatformMinor" }),
      active: true,
    });
    await ctx.audit({ entityType: "brandDropItems", entityId: id, metadata: { brandId: args.brandId ?? null } });
    return { id };
  },
});
