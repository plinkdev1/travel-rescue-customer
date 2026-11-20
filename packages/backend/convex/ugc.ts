/**
 * Rescue-moment UGC (Pricing v2 §6.2) — after a finished rescue the customer is
 * invited to share how it went, and is thanked with wallet credit, once per
 * booking.
 *
 * Only the booking's own customer can be prompted or rewarded, only for a
 * booking that has finished, and the reward amount is the tenant's setting —
 * never a number sent by the client.
 */
import { ConvexError, v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { getInTenant, requireOwnReservation } from "./lib/access";
import { userMutation } from "./lib/functions";
import { optionalText } from "./lib/validators";

const DEFAULT_REWARD_MINOR = 500;
const MAX_REWARD_MINOR = 5000;

/** The tenant's reward for a shared story, in its default currency. */
async function rewardFor(ctx: QueryCtx, reservation: Doc<"reservations">): Promise<number> {
  const tenant = await ctx.db.get(reservation.tenantId);
  if (tenant === null || tenant.featureConfig?.ugcEngineEnabled === false) return 0;
  // Wallet credit lives in the tenant's default currency; no reward on a booking in another one.
  if (reservation.currency !== tenant.defaultCurrency) return 0;
  const configured = Number(tenant.verticalConfig?.ugcRewardMinor ?? DEFAULT_REWARD_MINOR);
  return Number.isInteger(configured) && configured >= 0 ? Math.min(configured, MAX_REWARD_MINOR) : DEFAULT_REWARD_MINOR;
}

function assertFinished(reservation: Doc<"reservations">): void {
  if (reservation.status !== "completed") throw new ConvexError({ code: "RESERVATION_NOT_COMPLETED" });
}

/** Show the share prompt for the caller's finished booking. Idempotent. */
export const requestShare = userMutation({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, args) => {
    const r = await requireOwnReservation(ctx, ctx.user, args.reservationId);
    assertFinished(r);
    const existing = await ctx.db
      .query("ugcShares")
      .withIndex("by_reservation", (q) => q.eq("reservationId", r._id))
      .first();
    if (existing !== null) return { shareId: existing._id, status: existing.status, rewardMinor: existing.rewardMinor, currency: r.currency };

    const rewardMinor = await rewardFor(ctx, r);
    const shareId = await ctx.db.insert("ugcShares", {
      tenantId: r.tenantId,
      reservationId: r._id,
      userId: r.userId,
      rewardMinor,
      status: "prompted",
      createdAt: Date.now(),
    });
    return { shareId, status: "prompted" as const, rewardMinor, currency: r.currency };
  },
});

/** The caller shares their story → the reward is granted, once. */
export const recordShare = userMutation({
  args: { reservationId: v.id("reservations"), brandId: v.optional(v.id("brands")), text: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const r = await requireOwnReservation(ctx, ctx.user, args.reservationId);
    assertFinished(r);
    if (args.brandId !== undefined) await getInTenant(ctx, r.tenantId, args.brandId);
    const text = optionalText(args.text, { field: "text", max: 1000, multiline: true });

    let share = await ctx.db
      .query("ugcShares")
      .withIndex("by_reservation", (q) => q.eq("reservationId", r._id))
      .first();
    if (share === null) {
      const id = await ctx.db.insert("ugcShares", {
        tenantId: r.tenantId,
        reservationId: r._id,
        userId: r.userId,
        rewardMinor: await rewardFor(ctx, r),
        status: "prompted",
        createdAt: Date.now(),
      });
      share = (await ctx.db.get(id))!;
    }
    if (share.status === "rewarded") return { ok: true, alreadyRewarded: true, rewardMinor: 0 };

    await ctx.db.patch(share._id, { status: "rewarded", brandId: args.brandId, text });
    if (share.rewardMinor > 0) {
      await ctx.db.patch(ctx.user._id, { walletCreditMinor: ctx.user.walletCreditMinor + share.rewardMinor });
    }
    return { ok: true, alreadyRewarded: false, rewardMinor: share.rewardMinor };
  },
});
