/**
 * Reservation chat (customer ⇄ agent). Resource-based auth: only the
 * reservation's customer or its assigned agent may read/post — no role grant
 * needed. Real-time via Convex subscriptions on the customer + partner apps.
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { isBlockedBetween } from "./lib/safety";
import { chatState } from "./lib/chatState";

async function threadFor(ctx: any, reservationId: Id<"reservations">) {
  return await ctx.db
    .query("chatThreads")
    .withIndex("by_reservation", (q: any) => q.eq("reservationId", reservationId))
    .unique();
}

export const byReservation = query({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, { reservationId }) => {
    const reservation = await ctx.db.get(reservationId);
    const state = chatState(reservation?.status ?? "pending_payment");
    const thread = await threadFor(ctx, reservationId);
    if (!thread) return { threadId: null, state, messages: [] as any[] };
    const docs = await ctx.db
      .query("chatMessages")
      .withIndex("by_thread_created", (q) => q.eq("threadId", thread._id))
      .order("asc")
      .collect();
    const messages = [];
    for (const m of docs) {
      const sender = await ctx.db.get(m.senderUserId);
      messages.push({
        _id: m._id,
        // Moderation: hidden bodies are withheld from participants (staff read elsewhere).
        body: m.hidden ? "[removed by a moderator]" : m.body,
        hidden: !!m.hidden,
        senderUserId: m.senderUserId,
        senderName: sender?.name ?? "User",
        createdAt: m.createdAt,
      });
    }
    return { threadId: thread._id, state, messages };
  },
});

export const send = mutation({
  args: { actorUserId: v.id("users"), reservationId: v.id("reservations"), body: v.string() },
  handler: async (ctx, args) => {
    const reservation = await ctx.db.get(args.reservationId);
    if (!reservation) throw new ConvexError({ code: "RESERVATION_NOT_FOUND" });
    // Any party to the order may chat (customer, agent, handler, returner, drivers).
    const participants = [
      reservation.userId,
      reservation.agentId,
      reservation.handlerUserId,
      reservation.returnerUserId,
      reservation.deliveryDriverId,
      reservation.returnDriverId,
    ].filter(Boolean);
    if (!participants.includes(args.actorUserId)) {
      throw new ConvexError({ code: "FORBIDDEN", reason: "not a chat participant" });
    }
    // Block-guard: no messaging if either party blocked the other.
    const others = participants.filter((p) => p && p !== args.actorUserId) as Id<"users">[];
    for (const other of others) {
      if (await isBlockedBetween(ctx, args.actorUserId, other)) {
        throw new ConvexError({ code: "BLOCKED", reason: "messaging is blocked between these users" });
      }
    }
    // State-gate: chat opens at confirmation, closes when the reservation ends
    // (a dispute re-opens it). See lib/chatState.
    const state = chatState(reservation.status);
    if (state === "locked") throw new ConvexError({ code: "CHAT_LOCKED", reason: "chat opens once the reservation is confirmed" });
    if (state === "readonly") throw new ConvexError({ code: "CHAT_READONLY", reason: "this reservation is closed" });

    let thread = await threadFor(ctx, args.reservationId);
    if (!thread) {
      const participants = [reservation.userId, reservation.agentId].filter(Boolean) as Id<"users">[];
      const id = await ctx.db.insert("chatThreads", {
        tenantId: reservation.tenantId,
        reservationId: args.reservationId,
        participantUserIds: participants,
        lastMessageAt: Date.now(),
        status: "open",
      });
      thread = await ctx.db.get(id);
    }
    await ctx.db.insert("chatMessages", {
      threadId: thread!._id,
      senderUserId: args.actorUserId,
      body: args.body,
      attachments: [],
      readBy: [args.actorUserId],
      createdAt: Date.now(),
    });
    await ctx.db.patch(thread!._id, { lastMessageAt: Date.now() });
    return { ok: true };
  },
});
