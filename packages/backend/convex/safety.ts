/**
 * Safety — blocking another person on a booking.
 *
 * People only meet through a reservation (its chat), so a block is always made
 * from one: the caller must be party to the reservation and so must the person
 * they block. A block in either direction stops new messages between the two
 * (enforced in chat.send via lib/safety).
 */
import { ConvexError, v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { displayName, isAssignedTo, notFound, requireReservation } from "./lib/access";
import { userMutation, userQuery } from "./lib/functions";

/** Is `userId` the customer of, or a provider on, this reservation? */
async function isParty(ctx: QueryCtx, userId: Id<"users">, reservation: Doc<"reservations">): Promise<boolean> {
  if (reservation.userId === userId) return true;
  const user = await ctx.db.get(userId);
  return user !== null && user.tenantId === reservation.tenantId && (await isAssignedTo(ctx, user, reservation));
}

export const block = userMutation({
  args: { reservationId: v.id("reservations"), targetUserId: v.id("users") },
  handler: async (ctx, { reservationId, targetUserId }) => {
    const me = ctx.user;
    if (targetUserId === me._id) throw new ConvexError({ code: "CANNOT_BLOCK_SELF" });
    const { reservation } = await requireReservation(ctx, me, reservationId, ["customer", "assigned"]);
    if (!(await isParty(ctx, targetUserId, reservation))) notFound();
    const existing = await ctx.db
      .query("blocks")
      .withIndex("by_pair", (q) => q.eq("blockerId", me._id).eq("blockedId", targetUserId))
      .unique();
    if (existing !== null) return { ok: true, blockId: existing._id };
    const blockId = await ctx.db.insert("blocks", {
      tenantId: me.tenantId,
      blockerId: me._id,
      blockedId: targetUserId,
      createdAt: Date.now(),
    });
    return { ok: true, blockId };
  },
});

export const unblock = userMutation({
  args: { targetUserId: v.id("users") },
  handler: async (ctx, { targetUserId }) => {
    const existing = await ctx.db
      .query("blocks")
      .withIndex("by_pair", (q) => q.eq("blockerId", ctx.user._id).eq("blockedId", targetUserId))
      .unique();
    if (existing !== null) await ctx.db.delete(existing._id);
    return { ok: true };
  },
});

export const myBlocks = userQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("blocks")
      .withIndex("by_blocker", (q) => q.eq("blockerId", ctx.user._id))
      .take(200);
    const out = [];
    for (const r of rows) {
      out.push({
        blockId: r._id,
        blockedId: r.blockedId,
        name: displayName(await ctx.db.get(r.blockedId), "User"),
        createdAt: r.createdAt,
      });
    }
    return out;
  },
});
