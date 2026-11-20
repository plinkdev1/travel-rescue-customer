/**
 * Market scaffolding — stand up a new city/country end-to-end in one call, so an
 * operator isn't hand-creating a region + nodes one by one. Enables the country,
 * creates the service region, and seeds a starter node topology: one **trusted hub**
 * (assembly + QC + dispense + return) and N **sealed-only** dispense/return points
 * around the centre. The tenant's existing tiers / SKUs / pricing / feeConfig apply
 * to the new market automatically. See docs/ADD-A-MARKET.md.
 */
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { staffMutation } from "./lib/functions";
import { encodeGeohash } from "./lib/geo";
import { PERMISSIONS } from "./lib/rbac";
import { boundedList, boundedText, count, countryCode, currencyCode, latLng, localeCode, optionalText } from "./lib/validators";

const geoArg = v.object({ lat: v.number(), lng: v.number() });

export const scaffoldMarket = staffMutation({
  permission: PERMISSIONS.REGIONS_MANAGE,
  audit: "market.scaffold",
  args: {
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
    const tenantId = ctx.user.tenantId;
    const country = countryCode(args.country);
    const currency = currencyCode(args.currency);
    const regionName = boundedText(args.regionName, { field: "regionName", min: 2, max: 80 });
    const countryName = optionalText(args.countryName, { field: "countryName", max: 80 }) ?? country;
    const center = latLng(args.center, "center");
    const bounds = { ne: latLng(args.bounds.ne, "bounds.ne"), sw: latLng(args.bounds.sw, "bounds.sw") };
    const locales = boundedList(args.locales ?? ["en"], { field: "locales", min: 1, max: 12 }).map((l) => localeCode(l, "locales"));
    const points = count(args.dispensePoints ?? 3, { field: "dispensePoints", min: 1, max: 10 });

    // 1. Enable the country.
    const existingCountry = await ctx.db
      .query("countries")
      .withIndex("by_tenant_code", (q) => q.eq("tenantId", tenantId).eq("code", country))
      .unique();
    if (existingCountry !== null) await ctx.db.patch(existingCountry._id, { enabled: true });
    else await ctx.db.insert("countries", { tenantId, code: country, name: countryName, currency, defaultLocale: locales[0], enabled: true });

    // 2. Create the service region.
    const regionId = await ctx.db.insert("serviceRegions", {
      tenantId, name: regionName, cityName: regionName, country, currency, centerGeo: center, bounds, locales, active: true,
    });

    // 3. Starter node topology (price-from = the tenant's cheapest tier).
    const tiers = await ctx.db.query("tiers").withIndex("by_tenant", (q) => q.eq("tenantId", tenantId)).collect();
    const priceFromMinor = tiers.length > 0 ? Math.min(...tiers.map((t) => t.dailyPriceMinor)) : 0;
    const hours = { open24h: true, days: [] as { day: number; closed?: boolean; open?: string; close?: string }[] };
    const mkNode = (name: string, type: Doc<"nodes">["type"], trustTier: Doc<"nodes">["trustTier"], roles: Doc<"nodes">["roles"], dx: number, dy: number) => {
      const geo = { lat: center.lat + dy, lng: center.lng + dx };
      return ctx.db.insert("nodes", {
        tenantId, serviceRegionId: regionId, name, type, trustTier, roles, geo,
        geohash: encodeGeohash(geo.lat, geo.lng), addressFormatted: `${name}, ${regionName}`,
        hours, status: "active", ratingAvg: 0, ratingCount: 0, badges: [],
        priceFromMinor, isPlatformOwned: trustTier === "trusted",
      });
    };

    const hubId = await mkNode(`${regionName} Hub`, "warehouse", "trusted", ["assembly_hub", "qc_hub", "dispense_point", "return_point"], 0, 0);
    const pointIds: string[] = [];
    for (let i = 0; i < points; i++) {
      const angle = (2 * Math.PI * i) / points;
      pointIds.push(await mkNode(`${regionName} Point ${i + 1}`, "shop", "sealed_only", ["dispense_point", "return_point"], Math.cos(angle) * 0.01, Math.sin(angle) * 0.01));
    }

    await ctx.audit({ entityType: "serviceRegions", entityId: regionId, metadata: { country, region: regionName, nodes: 1 + points } });
    return { ok: true, regionId, hubId, pointIds, nodesCreated: 1 + points };
  },
});
