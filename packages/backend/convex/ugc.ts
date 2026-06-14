/**
 * Rescue-moment UGC engine (Pricing v2 §6.2) — a post-rescue share prompt that
 * captures an authentic "[brand] saved my trip" story and rewards the customer
 * with wallet credit. Idempotent per reservation.
 */
import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";

const DEFAULT_REWARD_MINOR = 500; // €5 wallet credit for a shared rescue story

/** Fire the share prompt (post-completion). Idempotent — returns the existing prompt if any. */
export const requestShare = mutation({
  args: { reservationId: v.id("reservations"), rewardMinor: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const r = await ctx.db.get(args.reservationId);
    if (!r) throw new ConvexError({ code: "RESERVATION_NOT_FOUND" });
    const existing = await ctx.db
      .query("ugcShares")
      .withIndex("by_reservation", (q) => q.eq("reservationId", r._id))
      .first();
    if (existing) return { shareId: existing._id, status: existing.status, rewardMinor: existing.rewardMinor };

    const rewardMinor = args.rewardMinor ?? DEFAULT_REWARD_MINOR;
    const shareId = await ctx.db.insert("ugcShares", {
      tenantId: r.tenantId,
      reservationId: r._id,
      userId: r.userId,
      rewardMinor,
      status: "prompted",
      createdAt: Date.now(),
    });
    return { shareId, status: "prompted" as const, rewardMinor, prompt: "Share how your rescue went and tag the brand — earn wallet credit." };
  },
});

/** Customer shares their story → grant the reward (once). */
export const recordShare = mutation({
  args: { actorUserId: v.id("users"), reservationId: v.id("reservations"), brandId: v.optional(v.id("brands")), text: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const r = await ctx.db.get(args.reservationId);
    if (!r) throw new ConvexError({ code: "RESERVATION_NOT_FOUND" });
    if (r.userId !== args.actorUserId) throw new ConvexError({ code: "NOT_YOUR_RESERVATION" });

    let share = await ctx.db.query("ugcShares").withIndex("by_reservation", (q) => q.eq("reservationId", r._id)).first();
    if (!share) {
      const id = await ctx.db.insert("ugcShares", { tenantId: r.tenantId, reservationId: r._id, userId: r.userId, rewardMinor: DEFAULT_REWARD_MINOR, status: "prompted", createdAt: Date.now() });
      share = (await ctx.db.get(id))!;
    }
    if (share.status === "rewarded") return { ok: true, alreadyRewarded: true, rewardMinor: 0 };

    await ctx.db.patch(share._id, { status: "rewarded", brandId: args.brandId, text: args.text });
    const user = await ctx.db.get(r.userId);
    if (user) await ctx.db.patch(user._id, { walletCreditMinor: user.walletCreditMinor + share.rewardMinor });
    return { ok: true, alreadyRewarded: false, rewardMinor: share.rewardMinor };
  },
});
