/**
 * Nodes API (Addendum 1 §1, §5) — the v2 supply model that supersedes `spots`.
 *
 * R1 scope: read queries (`nearby`/`list`/`get`) + an idempotent `spots → nodes`
 * migration. Trusted-vs-sealed rules live in lib/nodes.ts. Assembly / dispense /
 * QC mutations + admin CRUD land in later phases (R4 / R10); `spots` keeps working
 * until the apps adopt nodes.
 */
import { v } from "convex/values";
import { query, internalMutation } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { resolveTenant } from "./lib/tenant";
import { distanceMeters, walkMinutes } from "./lib/geo";
import { canDispense, canReceiveReturn, rolesForMigratedSpot, spotTypeToNodeType, type NodeRole } from "./lib/nodes";

const selector = { tenantId: v.optional(v.id("tenants")), slug: v.optional(v.string()) };
const geoArg = v.object({ lat: v.number(), lng: v.number() });
const roleArg = v.union(
  v.literal("assembly_hub"),
  v.literal("qc_hub"),
  v.literal("dispense_point"),
  v.literal("return_point"),
  v.literal("locker"),
  v.literal("concierge"),
);

function nodeView(n: Doc<"nodes">, origin?: { lat: number; lng: number }) {
  const meters = origin ? Math.round(distanceMeters(origin, n.geo)) : null;
  return {
    _id: n._id,
    name: n.name,
    type: n.type,
    trustTier: n.trustTier,
    roles: n.roles,
    geo: n.geo,
    addressFormatted: n.addressFormatted,
    status: n.status,
    ratingAvg: n.ratingAvg,
    ratingCount: n.ratingCount,
    badges: n.badges,
    discountPct: n.discountPct ?? null,
    priceFromMinor: n.priceFromMinor,
    isPlatformOwned: n.isPlatformOwned,
    lockerConfig: n.lockerConfig ?? null,
    canDispense: canDispense(n.roles as NodeRole[]),
    canReceiveReturn: canReceiveReturn(n.roles as NodeRole[]),
    distanceMeters: meters,
    walkMinutes: meters != null ? walkMinutes(meters) : null,
  };
}

/**
 * Customer-facing: nodes a traveller can use, filtered by role (default a place
 * that can hand over a kit — dispense_point / locker), ranked by distance.
 */
export const nearby = query({
  args: { ...selector, regionId: v.optional(v.id("serviceRegions")), role: v.optional(roleArg), origin: v.optional(geoArg), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const rows = (await ctx.db.query("nodes").withIndex("by_tenant", (q) => q.eq("tenantId", t._id)).collect()).filter(
      (n) =>
        n.status === "active" &&
        (!args.regionId || n.serviceRegionId === args.regionId) &&
        (args.role ? n.roles.includes(args.role) : canDispense(n.roles as NodeRole[])),
    );
    const decorated = rows.map((n) => nodeView(n, args.origin));
    decorated.sort((a, b) => {
      if (a.distanceMeters != null && b.distanceMeters != null) return a.distanceMeters - b.distanceMeters;
      return b.ratingAvg - a.ratingAvg;
    });
    return decorated.slice(0, args.limit ?? 50);
  },
});

/** Admin/ops: list nodes for a tenant (optionally by region or trust tier). */
export const list = query({
  args: { ...selector, regionId: v.optional(v.id("serviceRegions")), trustTier: v.optional(v.union(v.literal("trusted"), v.literal("sealed_only"))) },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const rows = (await ctx.db.query("nodes").withIndex("by_tenant", (q) => q.eq("tenantId", t._id)).collect()).filter(
      (n) => (!args.regionId || n.serviceRegionId === args.regionId) && (!args.trustTier || n.trustTier === args.trustTier),
    );
    return rows.map((n) => nodeView(n));
  },
});

export const get = query({
  args: { nodeId: v.id("nodes") },
  handler: async (ctx, { nodeId }) => {
    const n = await ctx.db.get(nodeId);
    return n ? nodeView(n) : null;
  },
});

/**
 * Idempotent migration: create a `node` for every `spot` that doesn't already have
 * one (matched via `legacySpotId`). Legacy spots become `sealed_only`
 * dispense/return points (lockers keep the locker role). Safe to re-run.
 */
export const migrateFromSpots = internalMutation({
  args: { tenantId: v.optional(v.id("tenants")) },
  handler: async (ctx, args) => {
    const spots = args.tenantId
      ? await ctx.db.query("spots").withIndex("by_tenant", (q) => q.eq("tenantId", args.tenantId!)).collect()
      : await ctx.db.query("spots").collect();

    let created = 0;
    for (const s of spots) {
      const existing = await ctx.db
        .query("nodes")
        .withIndex("by_legacy_spot", (q) => q.eq("legacySpotId", s._id))
        .unique()
        .catch(() => null);
      if (existing) continue;

      await ctx.db.insert("nodes", {
        tenantId: s.tenantId,
        serviceRegionId: s.serviceRegionId,
        ownerUserId: s.ownerUserId,
        name: s.name,
        type: spotTypeToNodeType(s.type),
        trustTier: "sealed_only",
        roles: rolesForMigratedSpot(s.type) as NodeRole[],
        description: s.description,
        photoUrls: s.photoUrls,
        geo: s.geo,
        geohash: s.geohash,
        placeId: s.placeId,
        addressFormatted: s.addressFormatted,
        hours: s.hours,
        status: s.status,
        capacityBySku: {},
        lockerConfig: s.type === "locker" ? { bays: 12, accessType: "code" } : undefined,
        ratingAvg: s.ratingAvg,
        ratingCount: s.ratingCount,
        badges: s.badges,
        discountPct: s.discountPct,
        priceFromMinor: s.priceFromMinor,
        partnerStripeAccountId: s.stripeAccountId,
        isPlatformOwned: s.type === "operated",
        legacySpotId: s._id,
      });
      created += 1;
    }
    return { created, totalSpots: spots.length };
  },
});
