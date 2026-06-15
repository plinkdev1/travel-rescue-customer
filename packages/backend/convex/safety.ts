/**
 * Safety — user-to-user blocking. A block in either direction stops new chat/contact
 * (enforced server-side in chat.send via lib/safety.isBlockedBetween).
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";

export const block = mutation({
  args: { actorUserId: v.id("users"), targetUserId: v.id("users") },
  handler: async (ctx, { actorUserId, targetUserId }) => {
    if (actorUserId === targetUserId) throw new ConvexError({ code: "CANNOT_BLOCK_SELF" });
    const actor = await ctx.db.get(actorUserId);
    if (!actor) throw new ConvexError({ code: "USER_NOT_FOUND" });
    const existing = await ctx.db
      .query("blocks")
      .withIndex("by_pair", (q) => q.eq("blockerId", actorUserId).eq("blockedId", targetUserId))
      .unique();
    if (existing) return { ok: true, blockId: existing._id };
    const blockId = await ctx.db.insert("blocks", {
      tenantId: actor.tenantId,
      blockerId: actorUserId,
      blockedId: targetUserId,
      createdAt: Date.now(),
    });
    return { ok: true, blockId };
  },
});

export const unblock = mutation({
  args: { actorUserId: v.id("users"), targetUserId: v.id("users") },
  handler: async (ctx, { actorUserId, targetUserId }) => {
    const existing = await ctx.db
      .query("blocks")
      .withIndex("by_pair", (q) => q.eq("blockerId", actorUserId).eq("blockedId", targetUserId))
      .unique();
    if (existing) await ctx.db.delete(existing._id);
    return { ok: true };
  },
});

export const myBlocks = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, { actorUserId }) => {
    const rows = await ctx.db
      .query("blocks")
      .withIndex("by_blocker", (q) => q.eq("blockerId", actorUserId))
      .collect();
    const out = [];
    for (const r of rows) {
      const u = await ctx.db.get(r.blockedId);
      out.push({ blockId: r._id, blockedId: r.blockedId, name: u?.name ?? "User", createdAt: r.createdAt });
    }
    return out;
  },
});
