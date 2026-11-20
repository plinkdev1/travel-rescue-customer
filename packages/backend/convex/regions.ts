/**
 * Service regions (cities/zones) read API. Admin creates these on demand with
 * optional polygonal geofences (epic E8); the customer app lists active regions
 * with live spot counts to drive the location picker + map default viewport.
 */
import { ConvexError, v } from "convex/values";
import { publicQuery } from "./lib/functions";
import { resolveTenant } from "./lib/tenant";

/** The regions a brand is live in. (Inactive regions are listed for staff by `admin.listRegionsAdmin`.) */
export const list = publicQuery({
  args: {
    tenantId: v.optional(v.id("tenants")),
    slug: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const regions = await ctx.db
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

export const get = publicQuery({
  args: { regionId: v.id("serviceRegions") },
  handler: async (ctx, { regionId }) => {
    const r = await ctx.db.get(regionId);
    if (r === null || !r.active) throw new ConvexError({ code: "REGION_NOT_FOUND", regionId });
    return r;
  },
});
