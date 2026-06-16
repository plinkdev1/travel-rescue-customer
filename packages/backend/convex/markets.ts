/**
 * Market scaffolding — stand up a new city/country end-to-end in one call, so an
 * operator isn't hand-creating a region + nodes one by one. Enables the country,
 * creates the service region, and seeds a starter node topology: one **trusted hub**
 * (assembly + QC + dispense + return) and N **sealed-only** dispense/return points
 * around the centre. The tenant's existing tiers / SKUs / pricing / feeConfig apply
 * to the new market automatically. See docs/ADD-A-MARKET.md.
 */
import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { requireActor } from "./lib/adminAuth";
import { PERMISSIONS } from "./lib/rbac";
import { encodeGeohash } from "./lib/geo";

const geoArg = v.object({ lat: v.number(), lng: v.number() });

export const scaffoldMarket = mutation({
  args: {
    actorUserId: v.id("users"),
    country: v.string(), // ISO 3166-1 alpha-2
    countryName: v.optional(v.string()),
    regionName: v.string(),
    currency: v.string(),
    center: geoArg,
    bounds: v.object({ ne: geoArg, sw: geoArg }),
    locales: v.optional(v.array(v.string())),
    dispensePoints: v.optional(v.number()), // sealed-only points to seed (1..10, default 3)
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.REGIONS_MANAGE);
    const tenantId = actor.tenantId;

    // 1. Enable the country.
    const existingCountry = await ctx.db
      .query("countries")
      .withIndex("by_tenant_code", (q) => q.eq("tenantId", tenantId).eq("code", args.country))
      .unique();
    if (existingCountry) await ctx.db.patch(existingCountry._id, { enabled: true });
    else
      await ctx.db.insert("countries", {
        tenantId, code: args.country, name: args.countryName ?? args.country,
        currency: args.currency, defaultLocale: args.locales?.[0] ?? "en", enabled: true,
      });

    // 2. Create the service region.
    const regionId = await ctx.db.insert("serviceRegions", {
      tenantId, name: args.regionName, cityName: args.regionName, country: args.country,
      currency: args.currency, centerGeo: args.center, bounds: args.bounds,
      locales: args.locales ?? ["en"], active: true,
    });

    // 3. Starter node topology (price-from = the tenant's cheapest tier).
    const tiers = await ctx.db.query("tiers").withIndex("by_tenant", (q) => q.eq("tenantId", tenantId)).collect();
    const priceFromMinor = tiers.length ? Math.min(...tiers.map((t) => t.dailyPriceMinor)) : 0;
    const hours = { open24h: true, days: [] as { day: number; closed?: boolean; open?: string; close?: string }[] };
    const mkNode = (name: string, type: any, trustTier: "trusted" | "sealed_only", roles: any[], dx: number, dy: number) => {
      const geo = { lat: args.center.lat + dy, lng: args.center.lng + dx };
      return ctx.db.insert("nodes", {
        tenantId, serviceRegionId: regionId, name, type, trustTier, roles, geo,
        geohash: encodeGeohash(geo.lat, geo.lng), addressFormatted: `${name}, ${args.regionName}`,
        hours, status: "active", ratingAvg: 0, ratingCount: 0, badges: [],
        priceFromMinor, isPlatformOwned: trustTier === "trusted",
      });
    };

    const hubId = await mkNode(`${args.regionName} Hub`, "warehouse", "trusted", ["assembly_hub", "qc_hub", "dispense_point", "return_point"], 0, 0);
    const n = Math.max(1, Math.min(args.dispensePoints ?? 3, 10));
    const pointIds: string[] = [];
    for (let i = 0; i < n; i++) {
      const ang = (2 * Math.PI * i) / n;
      pointIds.push(await mkNode(`${args.regionName} Point ${i + 1}`, "shop", "sealed_only", ["dispense_point", "return_point"], Math.cos(ang) * 0.01, Math.sin(ang) * 0.01));
    }

    await ctx.db.insert("auditLogs", {
      tenantId, actorUserId: actor._id, action: "market.scaffold", entityType: "serviceRegions",
      entityId: regionId, metadata: { country: args.country, region: args.regionName, nodes: 1 + n }, createdAt: Date.now(),
    });

    return { ok: true, regionId, hubId, pointIds, nodesCreated: 1 + n };
  },
});
