/**
 * Spots read API — the marketplace supply (café/shop/hotel/locker/operated
 * dispensing & return points). `nearby` powers the map + bottom-sheet list with
 * great-circle distance, walking time, per-tier availability and an open-now
 * flag; `get` returns the spot detail with recent reviews.
 */
import { ConvexError, v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { firstName } from "./lib/access";
import { publicQuery } from "./lib/functions";
import { distanceMeters, walkMinutes, geohashesForRadius, geohashPrefixRange } from "./lib/geo";
import { resolveTenant } from "./lib/tenant";
import { boundedNumber, latLng, pageSize } from "./lib/validators";

const geoArg = v.object({ lat: v.number(), lng: v.number() });

/** Best-effort open-now check (PoC; treats stored "HH:mm" as wall-clock UTC). */
function isOpenNow(hours: Doc<"spots">["hours"], now = new Date()): boolean {
  if (hours.open24h) return true;
  const dow = (now.getUTCDay() + 6) % 7; // schema days: 0=Mon … 6=Sun
  const entry = hours.days.find((d) => d.day === dow);
  if (!entry || entry.closed || !entry.open || !entry.close) return false;
  const mins = now.getUTCHours() * 60 + now.getUTCMinutes();
  const [oh, om] = entry.open.split(":").map(Number);
  const [ch, cm] = entry.close.split(":").map(Number);
  return mins >= oh * 60 + om && mins <= ch * 60 + cm;
}

async function tierLevelMap(ctx: QueryCtx, tenantId: Id<"tenants">): Promise<Map<string, number>> {
  const tiers = await ctx.db
    .query("tiers")
    .withIndex("by_tenant", (q) => q.eq("tenantId", tenantId))
    .collect();
  return new Map(tiers.map((t) => [t._id as string, t.level]));
}

/** An active region, or REGION_NOT_FOUND. */
async function activeRegion(ctx: QueryCtx, regionId: Id<"serviceRegions">): Promise<Doc<"serviceRegions">> {
  const region = await ctx.db.get(regionId);
  if (region === null || !region.active) throw new ConvexError({ code: "REGION_NOT_FOUND", regionId });
  return region;
}

function decorate(spot: Doc<"spots">, origin: { lat: number; lng: number }, levels: Map<string, number>) {
  const meters = distanceMeters(origin, spot.geo);
  return {
    _id: spot._id,
    serviceRegionId: spot.serviceRegionId,
    name: spot.name,
    type: spot.type,
    description: spot.description ?? null,
    photoUrl: spot.photoUrls?.[0] ?? null,
    geo: spot.geo,
    addressFormatted: spot.addressFormatted,
    status: spot.status,
    badges: spot.badges,
    discountPct: spot.discountPct ?? null,
    priceFromMinor: spot.priceFromMinor,
    ratingAvg: spot.ratingAvg,
    ratingCount: spot.ratingCount,
    open24h: spot.hours.open24h,
    openNow: isOpenNow(spot.hours),
    distanceMeters: meters,
    walkMinutes: walkMinutes(meters),
    availableByTier: spot.capacity.map((c) => ({
      tierId: c.tierId,
      level: levels.get(c.tierId) ?? null,
      available: c.available,
    })),
  };
}

export const nearby = publicQuery({
  args: {
    regionId: v.id("serviceRegions"),
    origin: v.optional(geoArg),
    limit: v.optional(v.number()),
    tierLevel: v.optional(v.number()),
    openNow: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const region = await activeRegion(ctx, args.regionId);
    const origin = args.origin !== undefined ? latLng(args.origin, "origin") : region.centerGeo;
    const levels = await tierLevelMap(ctx, region.tenantId);

    const spots = await ctx.db
      .query("spots")
      .withIndex("by_region_status", (q) =>
        q.eq("serviceRegionId", args.regionId).eq("status", "active"),
      )
      .collect();

    let decorated = spots.map((s) => decorate(s, origin, levels));
    if (args.openNow) decorated = decorated.filter((s) => s.openNow);
    if (args.tierLevel != null) {
      decorated = decorated.filter((s) =>
        s.availableByTier.some((c) => c.level === args.tierLevel && c.available > 0),
      );
    }
    decorated.sort((a, b) => a.distanceMeters - b.distanceMeters);
    return decorated.slice(0, pageSize(args.limit, 200, 50));
  },
});

/**
 * Ranked supply for **customer choice** (E12). Same data as `nearby` but ordered
 * by a composite score (proximity + rating + availability) and stamped with a
 * 1-based `rank`, so the funnel can present "best handover spot" / "best return
 * point" lists. `purpose: "return"` ranks intake points in the home city and
 * ignores per-tier stock (any partner can take a used bag back).
 */
export const ranked = publicQuery({
  args: {
    regionId: v.id("serviceRegions"),
    origin: v.optional(geoArg),
    tierLevel: v.optional(v.number()),
    purpose: v.optional(v.union(v.literal("handover"), v.literal("return"))),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const region = await activeRegion(ctx, args.regionId);
    const origin = args.origin !== undefined ? latLng(args.origin, "origin") : region.centerGeo;
    const levels = await tierLevelMap(ctx, region.tenantId);
    const purpose = args.purpose ?? "handover";

    const spots = await ctx.db
      .query("spots")
      .withIndex("by_region_status", (q) =>
        q.eq("serviceRegionId", args.regionId).eq("status", "active"),
      )
      .collect();

    const scored = spots.map((s) => {
      const d = decorate(s, origin, levels);
      const hasTierStock =
        args.tierLevel == null
          ? d.availableByTier.some((c) => c.available > 0)
          : d.availableByTier.some((c) => c.level === args.tierLevel && c.available > 0);
      // Higher score = better. Proximity dominates, rating + availability refine.
      const proximity = Math.max(0, 1 - d.distanceMeters / 5000);
      const rating = (d.ratingAvg ?? 0) / 5;
      const availability = purpose === "return" ? 1 : hasTierStock ? 1 : 0;
      const score = 0.45 * proximity + 0.35 * rating + 0.2 * availability;
      return { ...d, hasTierStock, score: Math.round(score * 1000) / 1000 };
    });

    // For handover, only points that can actually dispense the chosen tier.
    let pool = scored;
    if (purpose === "handover" && args.tierLevel != null) {
      const inStock = scored.filter((s) => s.hasTierStock);
      pool = inStock.length ? inStock : scored;
    }
    pool.sort((a, b) => b.score - a.score || a.distanceMeters - b.distanceMeters);
    return pool.slice(0, pageSize(args.limit, 100, 20)).map((s, i) => ({ ...s, rank: i + 1 }));
  },
});

export const get = publicQuery({
  args: { spotId: v.id("spots"), origin: v.optional(geoArg) },
  handler: async (ctx, { spotId, origin }) => {
    const spot = await ctx.db.get(spotId);
    // Only live spots are public; a paused or pending one is not found.
    if (spot === null || spot.status !== "active") throw new ConvexError({ code: "SPOT_NOT_FOUND", spotId });
    const region = await ctx.db.get(spot.serviceRegionId);
    const levels = await tierLevelMap(ctx, spot.tenantId);

    const reviewDocs = (
      await ctx.db
        .query("reviews")
        .withIndex("by_subject", (q) =>
          q.eq("subjectType", "spot").eq("subjectId", spotId),
        )
        .order("desc")
        .take(40)
    )
      .filter((r) => !r.hidden) // exclude moderated-out reviews
      .slice(0, 10);
    const reviews = [];
    for (const r of reviewDocs) {
      reviews.push({
        _id: r._id,
        stars: r.stars,
        text: r.text ?? null,
        authorName: firstName(await ctx.db.get(r.userId), "Traveller"),
        createdAt: r.createdAt,
      });
    }

    return {
      ...decorate(spot, origin !== undefined ? latLng(origin, "origin") : (region?.centerGeo ?? spot.geo), levels),
      photoUrls: spot.photoUrls ?? [],
      hours: spot.hours,
      onlineBookingRequired: spot.onlineBookingRequired,
      region: region
        ? { _id: region._id, name: region.name, currency: region.currency, country: region.country }
        : null,
      reviews,
    };
  },
});

/**
 * Scale-ready geo search: a bounding-box scan over the `by_geohash` index (center
 * cell + 8 neighbours) instead of collecting a whole region. Returns active spots
 * within `radiusMeters`, nearest first. Use this instead of `nearby` when supply
 * grows large or spans regions. See docs/SCALING.md.
 */
export const searchByRadius = publicQuery({
  args: {
    center: geoArg,
    radiusMeters: v.number(),
    slug: v.optional(v.string()),
    tenantId: v.optional(v.id("tenants")),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const tenant = await resolveTenant(ctx, { slug: args.slug, tenantId: args.tenantId });
    const center = latLng(args.center, "center");
    const radiusMeters = boundedNumber(args.radiusMeters, { field: "radiusMeters", min: 50, max: 50_000 });
    const prefixes = geohashesForRadius(center.lat, center.lng, radiusMeters);
    const seen = new Set<string>();
    const candidates: Doc<"spots">[] = [];
    for (const p of prefixes) {
      const { start, end } = geohashPrefixRange(p);
      const rows = await ctx.db
        .query("spots")
        .withIndex("by_tenant_geohash", (q) => q.eq("tenantId", tenant._id).gte("geohash", start).lt("geohash", end))
        .collect();
      for (const s of rows) {
        if (s.status !== "active" || seen.has(s._id)) continue;
        seen.add(s._id);
        candidates.push(s);
      }
    }
    const levels = await tierLevelMap(ctx, tenant._id);
    const decorated = candidates
      .map((s) => decorate(s, center, levels))
      .filter((s) => s.distanceMeters <= radiusMeters);
    decorated.sort((a, b) => a.distanceMeters - b.distanceMeters);
    return decorated.slice(0, pageSize(args.limit, 200, 50));
  },
});
