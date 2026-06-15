/**
 * Privacy / GDPR — self-service data export + account erasure, authenticated by the
 * caller's session token (never an arbitrary userId — erasure is destructive).
 *
 * Erasure deletes the personal rows and scrubs authored chat, then keeps the user
 * row as an **anonymised tombstone** so financial reservations/payments/payouts stay
 * referentially intact (snapshot-at-event ledger integrity).
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

async function requireUserByToken(ctx: any, token: string) {
  const session = await ctx.db
    .query("sessions")
    .withIndex("by_token", (q: any) => q.eq("token", token))
    .unique();
  if (!session || session.expiresAt < Date.now()) throw new ConvexError({ code: "UNAUTHENTICATED" });
  const user = await ctx.db.get(session.userId);
  if (!user) throw new ConvexError({ code: "UNAUTHENTICATED" });
  return user;
}

const byUser = (ctx: any, table: string, uid: Id<"users">) =>
  ctx.db.query(table).withIndex("by_user", (q: any) => q.eq("userId", uid)).collect();

export const exportMyData = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const user = await requireUserByToken(ctx, token);
    const uid = user._id as Id<"users">;
    const [addresses, reservations, reviews, favorites, notifications, ugcShares, subscriptions, blocks] =
      await Promise.all([
        byUser(ctx, "addresses", uid),
        byUser(ctx, "reservations", uid),
        byUser(ctx, "reviews", uid),
        byUser(ctx, "favorites", uid),
        byUser(ctx, "notifications", uid),
        byUser(ctx, "ugcShares", uid),
        byUser(ctx, "subscriptions", uid),
        ctx.db.query("blocks").withIndex("by_blocker", (q: any) => q.eq("blockerId", uid)).collect(),
      ]);
    const payments: any[] = [];
    for (const r of reservations) {
      const ps = await ctx.db
        .query("payments")
        .withIndex("by_reservation", (q: any) => q.eq("reservationId", r._id))
        .collect();
      payments.push(...ps);
    }
    return {
      exportedAt: Date.now(),
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        locale: user.locale,
        roles: user.roles,
        createdAt: user.createdAt,
      },
      addresses,
      reservations,
      payments,
      reviews,
      favorites,
      notifications,
      ugcShares,
      subscriptions,
      blocks,
    };
  },
});

export const deleteMyAccount = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const user = await requireUserByToken(ctx, token);
    const uid = user._id as Id<"users">;
    const counts: Record<string, number> = {};
    const delAll = async (rows: any[], label: string) => {
      for (const r of rows) await ctx.db.delete(r._id);
      counts[label] = rows.length;
    };

    await delAll(await byUser(ctx, "addresses", uid), "addresses");
    await delAll(await byUser(ctx, "favorites", uid), "favorites");
    await delAll(await byUser(ctx, "notifications", uid), "notifications");
    await delAll(await byUser(ctx, "reviews", uid), "reviews");
    await delAll(await byUser(ctx, "ugcShares", uid), "ugcShares");
    await delAll(await byUser(ctx, "subscriptions", uid), "subscriptions");
    await delAll(
      await ctx.db.query("sessions").withIndex("by_user", (q: any) => q.eq("userId", uid)).collect(),
      "sessions",
    );
    const blocksA = await ctx.db.query("blocks").withIndex("by_blocker", (q: any) => q.eq("blockerId", uid)).collect();
    const blocksB = await ctx.db.query("blocks").withIndex("by_blocked", (q: any) => q.eq("blockedId", uid)).collect();
    await delAll([...blocksA, ...blocksB], "blocks");

    // scrub the user's authored messages in their reservation threads
    const reservations = await ctx.db.query("reservations").withIndex("by_user", (q: any) => q.eq("userId", uid)).collect();
    let scrubbed = 0;
    for (const r of reservations) {
      const thread = await ctx.db
        .query("chatThreads")
        .withIndex("by_reservation", (q: any) => q.eq("reservationId", r._id))
        .unique();
      if (!thread) continue;
      const msgs = await ctx.db
        .query("chatMessages")
        .withIndex("by_thread", (q: any) => q.eq("threadId", thread._id))
        .collect();
      for (const m of msgs) {
        if (m.senderUserId === uid) {
          await ctx.db.patch(m._id, { body: "[message removed]" });
          scrubbed++;
        }
      }
    }
    counts.chatMessagesScrubbed = scrubbed;

    // anonymise the tombstone (keep reservations/payments/payouts for ledger integrity)
    await ctx.db.patch(uid, {
      name: "Deleted user",
      email: undefined,
      phone: undefined,
      pushTokens: [],
      avatarStorageId: undefined,
      marketingOptIn: false,
      deletedAt: Date.now(),
    });

    return { ok: true, deleted: counts, anonymizedUser: true, retainedForLedger: reservations.length };
  },
});
