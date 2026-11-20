/**
 * Reservation chat.
 *
 * Only the people on a reservation can read or post in its thread: the customer
 * and the providers assigned to it. Back-office staff can read (to resolve a
 * dispute) but do not post here. Everything is derived from the caller's session
 * and the reservation — no participant id is ever taken from the client.
 */
import { ConvexError, v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { displayName, firstName, requireReservation } from "./lib/access";
import { chatState } from "./lib/chatState";
import { userMutation, userQuery } from "./lib/functions";
import { enforceRateLimit } from "./lib/rateLimits";
import { isBlockedBetween } from "./lib/safety";
import { boundedText } from "./lib/validators";

const MAX_MESSAGES = 300;

async function threadFor(ctx: QueryCtx, reservationId: Id<"reservations">): Promise<Doc<"chatThreads"> | null> {
  return await ctx.db
    .query("chatThreads")
    .withIndex("by_reservation", (q) => q.eq("reservationId", reservationId))
    .unique();
}

/** The accounts named on the reservation (the people a message reaches). */
function namedParties(reservation: Doc<"reservations">): Id<"users">[] {
  const ids = [
    reservation.userId,
    reservation.agentId,
    reservation.handlerUserId,
    reservation.returnerUserId,
    reservation.deliveryDriverId,
    reservation.returnDriverId,
  ].filter((id): id is Id<"users"> => id !== undefined);
  return [...new Set(ids)];
}

export const byReservation = userQuery({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, { reservationId }) => {
    const { reservation, relation } = await requireReservation(ctx, ctx.user, reservationId);
    const state = chatState(reservation.status);
    const canPost = relation !== "staff" && state === "open";
    const thread = await threadFor(ctx, reservationId);
    if (thread === null) return { threadId: null, state, canPost, messages: [] };
    const docs = (
      await ctx.db
        .query("chatMessages")
        .withIndex("by_thread_created", (q) => q.eq("threadId", thread._id))
        .order("desc")
        .take(MAX_MESSAGES)
    ).reverse();
    const names = new Map<Id<"users">, string>();
    const messages = [];
    for (const m of docs) {
      if (!names.has(m.senderUserId)) {
        const sender = await ctx.db.get(m.senderUserId);
        // A provider sees the customer by first name only; everyone sees a provider's display name.
        names.set(
          m.senderUserId,
          m.senderUserId === reservation.userId && relation === "assigned"
            ? firstName(sender, "Traveller")
            : displayName(sender, m.senderUserId === reservation.userId ? "Traveller" : "Team member"),
        );
      }
      messages.push({
        _id: m._id,
        // Moderation: a hidden message's text is withheld from participants.
        body: m.hidden ? null : m.body,
        hidden: m.hidden === true,
        mine: m.senderUserId === ctx.user._id,
        senderUserId: m.senderUserId,
        senderName: names.get(m.senderUserId)!,
        createdAt: m.createdAt,
      });
    }
    return { threadId: thread._id, state, canPost, messages };
  },
});

export const send = userMutation({
  args: { reservationId: v.id("reservations"), body: v.string() },
  handler: async (ctx, args) => {
    const me = ctx.user;
    const { reservation } = await requireReservation(ctx, me, args.reservationId, ["customer", "assigned"]);
    const body = boundedText(args.body, { field: "body", min: 1, max: 2000, multiline: true });
    await enforceRateLimit(ctx, "chatMessage", { userId: me._id });

    // Chat opens at confirmation and closes when the reservation ends (a dispute re-opens it).
    const state = chatState(reservation.status);
    if (state === "locked") throw new ConvexError({ code: "CHAT_LOCKED" });
    if (state === "readonly") throw new ConvexError({ code: "CHAT_READONLY" });

    // No messaging if either side has blocked the other.
    for (const other of namedParties(reservation)) {
      if (other !== me._id && (await isBlockedBetween(ctx, me._id, other))) {
        throw new ConvexError({ code: "BLOCKED" });
      }
    }

    const now = Date.now();
    let thread = await threadFor(ctx, args.reservationId);
    if (thread === null) {
      const threadId = await ctx.db.insert("chatThreads", {
        tenantId: reservation.tenantId,
        reservationId: args.reservationId,
        participantUserIds: namedParties(reservation),
        lastMessageAt: now,
        status: "open",
      });
      thread = (await ctx.db.get(threadId))!;
    }
    const messageId = await ctx.db.insert("chatMessages", {
      threadId: thread._id,
      senderUserId: me._id,
      body,
      attachments: [],
      readBy: [me._id],
      createdAt: now,
    });
    await ctx.db.patch(thread._id, { lastMessageAt: now, participantUserIds: [...new Set([...namedParties(reservation), me._id])] });
    return { ok: true, messageId };
  },
});
