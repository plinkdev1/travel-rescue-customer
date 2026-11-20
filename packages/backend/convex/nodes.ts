/**
 * Nodes API (Addendum 1 §1, §5) — the v2 supply model that supersedes `spots`.
 *
 * R1 scope: read queries (`nearby`/`list`/`get`) + an idempotent `spots → nodes`
 * migration. Trusted-vs-sealed rules live in lib/nodes.ts. Assembly / dispense /
 * QC mutations + admin CRUD land in later phases (R4 / R10); `spots` keeps working
 * until the apps adopt nodes.
 */
import { ConvexError, v } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { getInTenant, isOperationsStaff, requireNodeAccess, worksAtNode } from "./lib/access";
import { publicQuery, staffMutation, staffQuery } from "./lib/functions";
import { distanceMeters, walkMinutes, encodeGeohash } from "./lib/geo";
import { PERMISSIONS } from "./lib/rbac";
import { resolveTenant } from "./lib/tenant";
import { boundedText, latLng, pageSize } from "./lib/validators";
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
export const nearby = publicQuery({
  args: { ...selector, regionId: v.optional(v.id("serviceRegions")), role: v.optional(roleArg), origin: v.optional(geoArg), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const origin = args.origin !== undefined ? latLng(args.origin, "origin") : undefined;
    const rows = (await ctx.db.query("nodes").withIndex("by_tenant", (q) => q.eq("tenantId", t._id)).collect()).filter(
      (n) =>
        n.status === "active" &&
        (!args.regionId || n.serviceRegionId === args.regionId) &&
        (args.role ? n.roles.includes(args.role) : canDispense(n.roles as NodeRole[])),
    );
    const decorated = rows.map((n) => nodeView(n, origin));
    decorated.sort((a, b) => {
      if (a.distanceMeters != null && b.distanceMeters != null) return a.distanceMeters - b.distanceMeters;
      return b.ratingAvg - a.ratingAvg;
    });
    return decorated.slice(0, pageSize(args.limit, 200, 50));
  },
});

/**
 * Staff: the nodes of the caller's tenant, in any status (optionally by region or
 * trust tier) — every node for the back office, their own for a node's owner or
 * staff.
 */
export const list = staffQuery({
  permission: PERMISSIONS.SPOTS_MANAGE,
  args: { regionId: v.optional(v.id("serviceRegions")), trustTier: v.optional(v.union(v.literal("trusted"), v.literal("sealed_only"))) },
  handler: async (ctx, args) => {
    const all = await isOperationsStaff(ctx, ctx.user);
    const rows = (await ctx.db.query("nodes").withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId)).collect()).filter(
      (n) =>
        (all || worksAtNode(ctx.user, n)) &&
        (!args.regionId || n.serviceRegionId === args.regionId) &&
        (!args.trustTier || n.trustTier === args.trustTier),
    );
    return rows.map((n) => nodeView(n));
  },
});

/** A live node, as a traveller sees it. A paused or pending node is not public. */
export const get = publicQuery({
  args: { nodeId: v.id("nodes") },
  handler: async (ctx, { nodeId }) => {
    const n = await ctx.db.get(nodeId);
    return n !== null && n.status === "active" ? nodeView(n) : null;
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

/* ── Node & trust management ──────────────────────────────────────────────── */

/** Trust settings decide who may open a kit, so only the back office changes them. */
async function requireBackOffice(ctx: Parameters<typeof isOperationsStaff>[0], user: Doc<"users">): Promise<void> {
  if (!(await isOperationsStaff(ctx, user))) throw new ConvexError({ code: "FORBIDDEN", required: PERMISSIONS.OPERATIONS_ALL });
}

/** Back-office spots→nodes backfill for the caller's tenant (idempotent). */
export const migrate = staffMutation({
  permission: PERMISSIONS.SPOTS_MANAGE,
  audit: "nodes.migrate_from_spots",
  args: {},
  handler: async (ctx) => {
    await requireBackOffice(ctx, ctx.user);
    const result = await migrateSpots(ctx, ctx.user.tenantId);
    await ctx.audit({ entityType: "tenants", entityId: ctx.user.tenantId, metadata: result });
    return result;
  },
});

export const create = staffMutation({
  permission: PERMISSIONS.SPOTS_MANAGE,
  audit: "nodes.create",
  args: {
    name: v.string(),
    type: nodeTypeArg,
    trustTier: trustTierArg,
    roles: v.array(roleArg),
    serviceRegionId: v.id("serviceRegions"),
    geo: geoArg,
    addressFormatted: v.string(),
  },
  handler: async (ctx, args) => {
    await requireBackOffice(ctx, ctx.user);
    await getInTenant(ctx, ctx.user.tenantId, args.serviceRegionId);
    // The cardinal rule: a sealed_only node may hold only sealed-safe roles.
    if (!nodeConfigValid(args.trustTier, args.roles as NodeRole[])) {
      throw new ConvexError({ code: "INVALID_NODE_CONFIG", message: "A sealed-only node may hold only sealed-safe roles (no assembly/QC/concierge)." });
    }
    const geo = latLng(args.geo, "geo");
    const nodeId = await ctx.db.insert("nodes", {
      tenantId: ctx.user.tenantId,
      serviceRegionId: args.serviceRegionId,
      name: boundedText(args.name, { field: "name", min: 2, max: 80 }),
      type: args.type,
      trustTier: args.trustTier,
      roles: [...new Set(args.roles)] as NodeRole[],
      geo,
      geohash: encodeGeohash(geo.lat, geo.lng),
      addressFormatted: boundedText(args.addressFormatted, { field: "addressFormatted", min: 3, max: 200 }),
      hours: { open24h: true, days: [] },
      status: "active",
      capacityBySku: {},
      ratingAvg: 0,
      ratingCount: 0,
      badges: [],
      priceFromMinor: 0,
      isPlatformOwned: args.trustTier === "trusted",
    });
    await ctx.audit({ entityType: "nodes", entityId: nodeId, metadata: { trustTier: args.trustTier, roles: args.roles } });
    return { ok: true, nodeId };
  },
});

export const update = staffMutation({
  permission: PERMISSIONS.SPOTS_MANAGE,
  audit: "nodes.update",
  args: {
    nodeId: v.id("nodes"),
    name: v.optional(v.string()),
    trustTier: v.optional(trustTierArg),
    roles: v.optional(v.array(roleArg)),
    status: v.optional(nodeStatusArg),
  },
  handler: async (ctx, args) => {
    // A node's owner may rename it and pause or resume it; its trust tier and
    // roles — what it is allowed to do with a kit — are the back office's call.
    const node = await requireNodeAccess(ctx, ctx.user, args.nodeId);
    if (args.trustTier !== undefined || args.roles !== undefined) await requireBackOffice(ctx, ctx.user);
    const trustTier = (args.trustTier ?? node.trustTier) as TrustTier;
    const roles = (args.roles !== undefined ? [...new Set(args.roles)] : node.roles) as NodeRole[];
    if (!nodeConfigValid(trustTier, roles)) {
      throw new ConvexError({ code: "INVALID_NODE_CONFIG", message: "A sealed-only node may hold only sealed-safe roles (no assembly/QC/concierge)." });
    }
    const patch: Partial<Doc<"nodes">> = { trustTier, roles };
    if (args.name !== undefined) patch.name = boundedText(args.name, { field: "name", min: 2, max: 80 });
    if (args.status !== undefined) {
      // Approving a pending node is a back-office decision.
      if (node.status === "pending" && args.status !== "pending") await requireBackOffice(ctx, ctx.user);
      patch.status = args.status;
    }
    await ctx.db.patch(node._id, patch);
    await ctx.audit({ entityType: "nodes", entityId: node._id, metadata: { changed: Object.keys(args).filter((k) => k !== "nodeId") } });
    return { ok: true };
  },
});
