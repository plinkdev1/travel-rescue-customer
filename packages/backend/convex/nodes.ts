/**
 * Nodes API (Addendum 1 §1, §5) — the v2 supply model that supersedes `spots`.
 *
 * R1 scope: read queries (`nearby`/`list`/`get`) + an idempotent `spots → nodes`
 * migration. Trusted-vs-sealed rules live in lib/nodes.ts. Assembly / dispense /
 * QC mutations + admin CRUD land in later phases (R4 / R10); `spots` keeps working
 * until the apps adopt nodes.
 */
import { ConvexError, v } from "convex/values";
import { query, mutation, internalMutation, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { resolveTenant } from "./lib/tenant";
import { requireActor } from "./lib/adminAuth";
import { PERMISSIONS } from "./lib/rbac";
import { distanceMeters, walkMinutes, encodeGeohash } from "./lib/geo";
import {
  canDispense,
  canReceiveReturn,
  rolesForMigratedSpot,
  spotTypeToNodeType,
  nodeConfigValid,
  type NodeRole,
  type TrustTier,
} from "./lib/nodes";

const selector = { tenantId: v.optional(v.id("tenants")), slug: v.optional(v.string()) };
const geoArg = v.object({ lat: v.number(), lng: v.number() });
const trustTierArg = v.union(v.literal("trusted"), v.literal("sealed_only"));
const nodeTypeArg = v.union(
  v.literal("cafe"),
  v.literal("shop"),
  v.literal("hotel"),
  v.literal("locker"),
  v.literal("warehouse"),
  v.literal("operated"),
  v.literal("host"),
);
const nodeStatusArg = v.union(v.literal("active"), v.literal("paused"), v.literal("pending"));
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
 * Idempotent core: create a `node` for every `spot` that doesn't already have one
 * (matched via `legacySpotId`). Legacy spots become `sealed_only` dispense/return
 * points (lockers keep the locker role). Safe to re-run. Shared by the internal
 * migration + the admin-triggered `migrate`.
 */
async function migrateSpots(ctx: MutationCtx, tenantId?: Id<"tenants">): Promise<{ created: number; totalSpots: number }> {
  const spots = tenantId
    ? await ctx.db.query("spots").withIndex("by_tenant", (q) => q.eq("tenantId", tenantId)).collect()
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
}

export const migrateFromSpots = internalMutation({
  args: { tenantId: v.optional(v.id("tenants")) },
  handler: async (ctx, args) => migrateSpots(ctx, args.tenantId),
});

/* ── Admin: node & trust CRUD (R10) ───────────────────────────────────────── */

/** Admin-triggered spots→nodes backfill (idempotent), guarded by RBAC. */
export const migrate = mutation({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.SPOTS_MANAGE);
    return migrateSpots(ctx, actor.tenantId);
  },
});

export const create = mutation({
  args: {
    actorUserId: v.id("users"),
    name: v.string(),
    type: nodeTypeArg,
    trustTier: trustTierArg,
    roles: v.array(roleArg),
    serviceRegionId: v.id("serviceRegions"),
    geo: geoArg,
    addressFormatted: v.string(),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.SPOTS_MANAGE);
    // The cardinal rule: a sealed_only node may hold only sealed-safe roles.
    if (!nodeConfigValid(args.trustTier, args.roles as NodeRole[])) {
      throw new ConvexError({ code: "INVALID_NODE_CONFIG", message: "A sealed-only node may hold only sealed-safe roles (no assembly/QC/concierge)." });
    }
    const nodeId = await ctx.db.insert("nodes", {
      tenantId: actor.tenantId,
      serviceRegionId: args.serviceRegionId,
      name: args.name,
      type: args.type,
      trustTier: args.trustTier,
      roles: args.roles as NodeRole[],
      geo: args.geo,
      geohash: encodeGeohash(args.geo.lat, args.geo.lng),
      addressFormatted: args.addressFormatted,
      hours: { open24h: true, days: [] },
      status: "active",
      capacityBySku: {},
      ratingAvg: 5,
      ratingCount: 0,
      badges: [],
      priceFromMinor: 0,
      isPlatformOwned: args.trustTier === "trusted",
    });
    return { ok: true, nodeId };
  },
});

export const update = mutation({
  args: {
    actorUserId: v.id("users"),
    nodeId: v.id("nodes"),
    name: v.optional(v.string()),
    trustTier: v.optional(trustTierArg),
    roles: v.optional(v.array(roleArg)),
    status: v.optional(nodeStatusArg),
  },
  handler: async (ctx, args) => {
    await requireActor(ctx, args.actorUserId, PERMISSIONS.SPOTS_MANAGE);
    const node = await ctx.db.get(args.nodeId);
    if (!node) throw new ConvexError({ code: "NODE_NOT_FOUND" });
    const trustTier = (args.trustTier ?? node.trustTier) as TrustTier;
    const roles = (args.roles ?? node.roles) as NodeRole[];
    if (!nodeConfigValid(trustTier, roles)) {
      throw new ConvexError({ code: "INVALID_NODE_CONFIG", message: "A sealed-only node may hold only sealed-safe roles (no assembly/QC/concierge)." });
    }
    const patch: Record<string, unknown> = { trustTier, roles };
    if (args.name !== undefined) patch.name = args.name;
    if (args.status !== undefined) patch.status = args.status;
    await ctx.db.patch(node._id, patch);
    return { ok: true };
  },
});
