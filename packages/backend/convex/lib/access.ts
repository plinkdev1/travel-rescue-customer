/**
 * Whose data is this? — tenant separation and ownership.
 *
 * Two rules hold for every private record:
 *
 *   1. Tenant: a caller only ever reaches records of their own tenant. The tenant
 *      comes from the caller's account (`ctx.user.tenantId`), never from an
 *      argument. A record of another tenant is reported as NOT_FOUND — the same
 *      answer as a record that does not exist — so nothing leaks about it.
 *   2. Ownership: within a tenant, a customer reaches only their own bookings and
 *      everything hanging off them (chat, tracking, payments, claims); a provider
 *      reaches only work assigned to them; back-office staff reach the tenant's
 *      records according to their permissions.
 */
import { ConvexError } from "convex/values";
import type { QueryCtx } from "../_generated/server";
import type { Doc, Id, TableNames } from "../_generated/dataModel";
import { PERMISSIONS } from "./rbac";
import { userCan } from "./session";

export function notFound(): never {
  throw new ConvexError({ code: "NOT_FOUND" });
}

type TenantTable = {
  [T in TableNames]: Doc<T> extends { tenantId: Id<"tenants"> } ? T : never;
}[TableNames];

/** Load a record that must belong to `tenantId`; otherwise NOT_FOUND. */
export async function getInTenant<T extends TenantTable>(
  ctx: QueryCtx,
  tenantId: Id<"tenants">,
  id: Id<T>,
): Promise<Doc<T>> {
  const doc = await ctx.db.get(id);
  if (doc === null || (doc as unknown as { tenantId: Id<"tenants"> }).tenantId !== tenantId) notFound();
  return doc as Doc<T>;
}

/** Like {@link getInTenant}, for an optional id. */
export async function getInTenantOrNull<T extends TenantTable>(
  ctx: QueryCtx,
  tenantId: Id<"tenants">,
  id: Id<T> | undefined | null,
): Promise<Doc<T> | null> {
  return id === undefined || id === null ? null : await getInTenant(ctx, tenantId, id);
}

/** How a caller is connected to a reservation. */
export type ReservationRelation =
  /** The customer who made the booking. */
  | "customer"
  /** A provider with work on it: handler, returner, driver, servicer, or staff/owner of its spot or node. */
  | "assigned"
  /** Back-office staff of the reservation's tenant (reservations:read_all). */
  | "staff";

/** Is `user` a provider with work on `reservation`? */
export async function isAssignedTo(ctx: QueryCtx, user: Doc<"users">, reservation: Doc<"reservations">): Promise<boolean> {
  const me = user._id;
  if (
    reservation.agentId === me ||
    reservation.handlerUserId === me ||
    reservation.returnerUserId === me ||
    reservation.deliveryDriverId === me ||
    reservation.returnDriverId === me
  ) {
    return true;
  }
  const homeNodeId = user.providerProfile?.homeNodeId;
  const homeNode = homeNodeId !== undefined ? await ctx.db.get(homeNodeId) : null;
  for (const spotId of [reservation.spotId, reservation.handlerSpotId, reservation.returnSpotId]) {
    if (spotId === undefined) continue;
    if (homeNode?.legacySpotId === spotId) return true;
    const spot = await ctx.db.get(spotId);
    if (spot?.ownerUserId === me) return true;
  }
  for (const nodeId of [reservation.dispenseNodeId, reservation.returnNodeId]) {
    if (nodeId === undefined) continue;
    if (homeNodeId === nodeId) return true;
    const node = await ctx.db.get(nodeId);
    if (node?.ownerUserId === me) return true;
  }
  if (reservation.serviceJobId !== undefined) {
    const job = await ctx.db.get(reservation.serviceJobId);
    if (job?.servicerUserId === me) return true;
  }
  return false;
}

/** The caller's relation to a reservation, or `null` if they have none. */
export async function relationTo(
  ctx: QueryCtx,
  user: Doc<"users">,
  reservation: Doc<"reservations">,
): Promise<ReservationRelation | null> {
  if (reservation.tenantId !== user.tenantId) return null;
  if (reservation.userId === user._id) return "customer";
  if (await isAssignedTo(ctx, user, reservation)) return "assigned";
  if (await userCan(ctx, user, PERMISSIONS.RESERVATIONS_READ_ALL)) return "staff";
  return null;
}

/**
 * Load a reservation the caller is allowed to reach in one of the `allowed`
 * relations; otherwise NOT_FOUND (also for another tenant's reservation, and for
 * one that does not exist).
 */
export async function requireReservation(
  ctx: QueryCtx,
  user: Doc<"users">,
  reservationId: Id<"reservations">,
  allowed: readonly ReservationRelation[] = ["customer", "assigned", "staff"],
): Promise<{ reservation: Doc<"reservations">; relation: ReservationRelation }> {
  const reservation = await ctx.db.get(reservationId);
  if (reservation === null) notFound();
  const relation = await relationTo(ctx, user, reservation);
  if (relation === null || !allowed.includes(relation)) notFound();
  return { reservation, relation };
}

/** The caller's own reservation (they are its customer); otherwise NOT_FOUND. */
export async function requireOwnReservation(
  ctx: QueryCtx,
  user: Doc<"users">,
  reservationId: Id<"reservations">,
): Promise<Doc<"reservations">> {
  return (await requireReservation(ctx, user, reservationId, ["customer"])).reservation;
}

/**
 * The names a participant may see of the other people on a reservation: first
 * name only for a customer seen by a provider, display name for a provider.
 */
export function displayName(user: Doc<"users"> | null, fallback: string): string {
  if (user === null || user.deletedAt !== undefined) return fallback;
  return user.name?.trim() || fallback;
}

export function firstName(user: Doc<"users"> | null, fallback: string): string {
  return displayName(user, fallback).split(/\s+/)[0];
}

// ---------------------------------------------------------------------------
// Places of work
// ---------------------------------------------------------------------------

/** Back-office staff: may act on any spot, node and job of their tenant. */
export async function isOperationsStaff(ctx: QueryCtx, user: Doc<"users">): Promise<boolean> {
  return await userCan(ctx, user, PERMISSIONS.OPERATIONS_ALL);
}

/** Is this the user's own node — they own it, or it is where they work? */
export function worksAtNode(user: Doc<"users">, node: Doc<"nodes">): boolean {
  return node.ownerUserId === user._id || user.providerProfile?.homeNodeId === node._id;
}

/**
 * A node of the caller's tenant that the caller may act at: their own node, or
 * any node for back-office staff. A node of another tenant is NOT_FOUND; a node
 * of the same tenant that is not theirs is NOT_YOUR_NODE.
 */
export async function requireNodeAccess(ctx: QueryCtx, user: Doc<"users">, nodeId: Id<"nodes">): Promise<Doc<"nodes">> {
  const node = await getInTenant(ctx, user.tenantId, nodeId);
  if (worksAtNode(user, node) || (await isOperationsStaff(ctx, user))) return node;
  throw new ConvexError({ code: "NOT_YOUR_NODE" });
}

/** A spot of the caller's tenant that the caller owns (or any spot, for back-office staff). */
export async function requireSpotAccess(ctx: QueryCtx, user: Doc<"users">, spotId: Id<"spots">): Promise<Doc<"spots">> {
  const spot = await getInTenant(ctx, user.tenantId, spotId);
  if (spot.ownerUserId === user._id || (await isOperationsStaff(ctx, user))) return spot;
  throw new ConvexError({ code: "NOT_YOUR_SPOT" });
}

/** The node the user works at, if any. */
export async function homeNodeOf(ctx: QueryCtx, user: Doc<"users">): Promise<Doc<"nodes"> | null> {
  const nodeId = user.providerProfile?.homeNodeId;
  if (nodeId === undefined) return null;
  const node = await ctx.db.get(nodeId);
  return node !== null && node.tenantId === user.tenantId ? node : null;
}

/** The regions a provider works in: their node's, and those of the spots and nodes they own. */
export async function workRegionsOf(ctx: QueryCtx, user: Doc<"users">): Promise<Set<Id<"serviceRegions">>> {
  const regions = new Set<Id<"serviceRegions">>();
  const home = await homeNodeOf(ctx, user);
  if (home !== null) regions.add(home.serviceRegionId);
  for (const spot of await ctx.db.query("spots").withIndex("by_owner", (q) => q.eq("ownerUserId", user._id)).collect()) {
    regions.add(spot.serviceRegionId);
  }
  for (const node of await ctx.db.query("nodes").withIndex("by_owner", (q) => q.eq("ownerUserId", user._id)).collect()) {
    regions.add(node.serviceRegionId);
  }
  return regions;
}

/**
 * A location blurred to roughly a kilometre — what a provider sees of a
 * customer's destination before they have accepted the job.
 */
export function approximate(geo: { lat: number; lng: number } | null | undefined): { lat: number; lng: number } | null {
  if (geo === null || geo === undefined) return null;
  return { lat: Math.round(geo.lat * 100) / 100, lng: Math.round(geo.lng * 100) / 100 };
}
