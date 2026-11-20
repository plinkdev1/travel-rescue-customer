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
