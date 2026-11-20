/**
 * The caller's notification inbox. In-app notifications are written by
 * `lib/notify` as things happen; push and e-mail delivery are added to the same
 * events by workstream 6.
 */
import { v } from "convex/values";
import { notFound } from "./lib/access";
import { userMutation, userQuery } from "./lib/functions";
import { pageSize } from "./lib/validators";

export const list = userQuery({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_user_created", (q) => q.eq("userId", ctx.user._id))
      .order("desc")
      .take(pageSize(limit, 200, 100));
    return {
      unread: rows.filter((r) => r.readAt === undefined).length,
      items: rows.map((n) => ({
        _id: n._id,
        type: n.type,
        title: n.title,
        body: n.body,
        data: n.data ?? {},
        channels: n.channels,
        read: n.readAt !== undefined,
        createdAt: n.createdAt,
      })),
    };
  },
});

export const unreadCount = userQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_user_created", (q) => q.eq("userId", ctx.user._id))
      .order("desc")
      .take(200);
    return rows.filter((r) => r.readAt === undefined).length;
  },
});

export const markRead = userMutation({
  args: { notificationId: v.id("notifications") },
  handler: async (ctx, { notificationId }) => {
    const n = await ctx.db.get(notificationId);
    if (n === null || n.userId !== ctx.user._id) notFound();
    if (n.readAt === undefined) await ctx.db.patch(notificationId, { readAt: Date.now() });
    return { ok: true };
  },
});

export const markAllRead = userMutation({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_user_created", (q) => q.eq("userId", ctx.user._id))
      .order("desc")
      .take(500);
    const now = Date.now();
    let marked = 0;
    for (const n of rows) {
      if (n.readAt === undefined) {
        await ctx.db.patch(n._id, { readAt: now });
        marked += 1;
      }
    }
    return { ok: true, marked };
  },
});
