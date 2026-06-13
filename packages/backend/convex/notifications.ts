/**
 * Notifications centre (Phase 2). Backs the in-app inbox + the header unread
 * badge. Push (Expo) + email (Resend) delivery activate when those keys are set
 * in Admin → Integrations; the in-app channel always works. Records are seeded so
 * the inbox is populated in the sandbox.
 */
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

export const listForUser = query({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_user_created", (q) => q.eq("userId", userId))
      .order("desc")
      .collect();
    return {
      unread: rows.filter((r) => !r.readAt).length,
      items: rows.map((n) => ({
        _id: n._id,
        type: n.type,
        title: n.title,
        body: n.body,
        channels: n.channels,
        read: !!n.readAt,
        createdAt: n.createdAt,
      })),
    };
  },
});

export const unreadCount = query({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    return rows.filter((r) => !r.readAt).length;
  },
});

export const markRead = mutation({
  args: { notificationId: v.id("notifications") },
  handler: async (ctx, { notificationId }) => {
    const n = await ctx.db.get(notificationId);
    if (n && !n.readAt) await ctx.db.patch(notificationId, { readAt: Date.now() });
    return { ok: true };
  },
});

export const markAllRead = mutation({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    const now = Date.now();
    let marked = 0;
    for (const n of rows) {
      if (!n.readAt) {
        await ctx.db.patch(n._id, { readAt: now });
        marked += 1;
      }
    }
    return { ok: true, marked };
  },
});
