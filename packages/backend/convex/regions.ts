/**
 * Service regions (cities/zones) read API. Admin creates these on demand with
 * optional polygonal geofences (epic E8); the customer app lists active regions
 * with live spot counts to drive the location picker + map default viewport.
 */
import { ConvexError, v } from "convex/values";
import { query } from "./_generated/server";
import { resolveTenant } from "./lib/tenant";

export const list = query({
  args: {
    tenantId: v.optional(v.id("tenants")),
    slug: v.optional(v.string()),
    includeInactive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const regions = args.includeInactive
      ? await ctx.db
          .query("serviceRegions")
          .withIndex("by_tenant", (q) => q.eq("tenantId", t._id))
          .collect()
      : await ctx.db
          .query("serviceRegions")
          .withIndex("by_tenant_active", (q) => q.eq("tenantId", t._id).eq("active", true))
          .collect();

    const out = [];
    for (const r of regions) {
      const spots = await ctx.db
        .query("spots")
        .withIndex("by_region_status", (q) =>
          q.eq("serviceRegionId", r._id).eq("status", "active"),
        )
        .collect();
      out.push({
        _id: r._id,
        name: r.name,
        cityName: r.cityName ?? r.name,
        country: r.country,
        currency: r.currency,
        centerGeo: r.centerGeo,
        bounds: r.bounds,
        geofence: r.geofence ?? null,
        locales: r.locales,
        active: r.active,
        spotCount: spots.length,
        priceFromMinor: spots.reduce(
          (min, s) => (s.priceFromMinor < min ? s.priceFromMinor : min),
          spots[0]?.priceFromMinor ?? 0,
        ),
      });
    }
    return out.sort((a, b) => b.spotCount - a.spotCount);
  },
});

export const get = query({
  args: { regionId: v.id("serviceRegions") },
  handler: async (ctx, { regionId }) => {
    const r = await ctx.db.get(regionId);
    if (!r) throw new ConvexError({ code: "REGION_NOT_FOUND", regionId });
    return r;
  },
});
