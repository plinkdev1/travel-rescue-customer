/**
 * Saved addresses — where a kit can be delivered. A person's address book is
 * theirs alone: every function here acts on the caller's own addresses, and an
 * address of anyone else is reported as not found.
 *
 * An address may be anywhere (a home, a hotel in another country). Whether we
 * deliver there is a separate question, answered per address by `servedBy`: the
 * active region of the caller's tenant that covers the point, if any. A delivery
 * can only be booked to an address that is covered (reservations.ts).
 */
import { ConvexError, v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { notFound } from "./lib/access";
import { userMutation, userQuery } from "./lib/functions";
import { regionCovers } from "./lib/geo";
import { isTerminalStatus } from "./lib/reservationStateMachine";
import { boundedText, latLng, optionalText } from "./lib/validators";

const MAX_ADDRESSES = 20;
const geoArg = v.object({ lat: v.number(), lng: v.number() });

const label = (value: string) => boundedText(value, { field: "label", min: 1, max: 40 });
const formatted = (value: string) => boundedText(value, { field: "formatted", min: 5, max: 200, multiline: true });
const placeId = (value: string | undefined) => optionalText(value, { field: "placeId", max: 300 });

/** The active region of a tenant that covers a point, or null. */
export async function regionCovering(ctx: QueryCtx, tenantId: Id<"tenants">, point: { lat: number; lng: number }): Promise<Doc<"serviceRegions"> | null> {
  const regions = await ctx.db
    .query("serviceRegions")
    .withIndex("by_tenant_active", (q) => q.eq("tenantId", tenantId).eq("active", true))
    .collect();
  return regions.find((region) => regionCovers(region, point)) ?? null;
}

/** An address of the caller's, or NOT_FOUND. */
export async function requireOwnAddress(ctx: QueryCtx, user: Doc<"users">, addressId: Id<"addresses">): Promise<Doc<"addresses">> {
  const address = await ctx.db.get(addressId);
  if (address === null || address.userId !== user._id) notFound();
  return address;
}

async function mine(ctx: QueryCtx, userId: Id<"users">): Promise<Doc<"addresses">[]> {
  return await ctx.db
    .query("addresses")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
}

/** The caller's addresses, default first, each with the region that delivers there (if any). */
export const list = userQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await mine(ctx, ctx.user._id);
    const out = [];
    for (const a of rows) {
      const region = await regionCovering(ctx, ctx.user.tenantId, a.geo);
      out.push({
        _id: a._id,
        label: a.label,
        formatted: a.formatted,
        geo: a.geo,
        isDefault: a.isDefault,
        servedBy: region === null ? null : { _id: region._id, name: region.name, currency: region.currency },
      });
    }
    return out.sort((x, y) => Number(y.isDefault) - Number(x.isDefault));
  },
});

export const add = userMutation({
  args: { label: v.string(), formatted: v.string(), geo: geoArg, placeId: v.optional(v.string()), makeDefault: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const existing = await mine(ctx, ctx.user._id);
    if (existing.length >= MAX_ADDRESSES) throw new ConvexError({ code: "TOO_MANY_ADDRESSES", max: MAX_ADDRESSES });
    const isDefault = existing.length === 0 || args.makeDefault === true;
    if (isDefault) {
      for (const other of existing) if (other.isDefault) await ctx.db.patch(other._id, { isDefault: false });
    }
    const geo = latLng(args.geo, "geo");
    const addressId = await ctx.db.insert("addresses", {
      userId: ctx.user._id,
      label: label(args.label),
      formatted: formatted(args.formatted),
      geo,
      placeId: placeId(args.placeId),
      isDefault,
    });
    const region = await regionCovering(ctx, ctx.user.tenantId, geo);
    return { addressId, servedBy: region === null ? null : { _id: region._id, name: region.name } };
  },
});

export const update = userMutation({
  args: { addressId: v.id("addresses"), label: v.optional(v.string()), formatted: v.optional(v.string()), geo: v.optional(geoArg), placeId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const address = await requireOwnAddress(ctx, ctx.user, args.addressId);
    // A booking on its way keeps the address it was made with.
    if ((args.formatted !== undefined || args.geo !== undefined) && (await inUse(ctx, ctx.user._id, address._id))) {
      throw new ConvexError({ code: "ADDRESS_IN_USE" });
    }
    const patch: Partial<Doc<"addresses">> = {};
    if (args.label !== undefined) patch.label = label(args.label);
    if (args.formatted !== undefined) patch.formatted = formatted(args.formatted);
    if (args.geo !== undefined) patch.geo = latLng(args.geo, "geo");
    if (args.placeId !== undefined) patch.placeId = placeId(args.placeId);
    await ctx.db.patch(address._id, patch);
    return { ok: true };
  },
});

export const setDefault = userMutation({
  args: { addressId: v.id("addresses") },
  handler: async (ctx, { addressId }) => {
    const address = await requireOwnAddress(ctx, ctx.user, addressId);
    for (const other of await mine(ctx, ctx.user._id)) {
      if (other.isDefault !== (other._id === address._id)) await ctx.db.patch(other._id, { isDefault: other._id === address._id });
    }
    return { ok: true };
  },
});

/** Is the address the destination of a booking that has not finished? */
async function inUse(ctx: QueryCtx, userId: Id<"users">, addressId: Id<"addresses">): Promise<boolean> {
  const bookings = await ctx.db
    .query("reservations")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  return bookings.some((r) => r.deliveryAddressId === addressId && !isTerminalStatus(r.status));
}

export const remove = userMutation({
  args: { addressId: v.id("addresses") },
  handler: async (ctx, { addressId }) => {
    const address = await requireOwnAddress(ctx, ctx.user, addressId);
    const bookings = await ctx.db
      .query("reservations")
      .withIndex("by_user", (q) => q.eq("userId", ctx.user._id))
      .collect();
    const using = bookings.filter((r) => r.deliveryAddressId === address._id);
    if (using.some((r) => !isTerminalStatus(r.status))) throw new ConvexError({ code: "ADDRESS_IN_USE" });
    // Finished bookings simply stop pointing at it.
    for (const r of using) await ctx.db.patch(r._id, { deliveryAddressId: undefined });
    await ctx.db.delete(address._id);
    if (address.isDefault) {
      const next = (await mine(ctx, ctx.user._id))[0];
      if (next !== undefined) await ctx.db.patch(next._id, { isDefault: true });
    }
    return { ok: true };
  },
});
