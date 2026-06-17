/**
 * Referral & earn loop (monetisation, §13.x). Two-sided reward:
 *
 *  - The **referee** redeems a friend's code → gets their wallet credit
 *    **immediately** ("€10 off your first rescue"). One redemption per account.
 *  - The **referrer** earns their reward only when the referee's **first
 *    reservation reaches `completed`** (fraud-resistant). That flip lives in
 *    `creditReferrerOnFirstCompletion` below and is fired from `fulfilment.ts`
 *    on the single `completed` hook — idempotent, so it never double-credits.
 *
 * Conventions: money is integer **minor units** + an explicit currency (the
 * tenant's `defaultCurrency`); every `withIndex` lookup is indexed; the
 * `referrals` table + `users.referralCode/referredBy/walletCreditMinor` already
 * exist in the schema. Respects `tenants.paymentConfig.referralsEnabled`.
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { notify } from "./lib/notify";

/** €10 each side. Currency is resolved per-tenant from `defaultCurrency`. */
export const REFERRAL_REWARD_MINOR = 1000;

/**
 * Credit the referrer the moment their referee's **first** reservation reaches
 * `completed`. Pure side-effect helper (no args validation — it's not a public
 * function); fired from the reservation-completion hook in `fulfilment.ts`.
 *
 * Idempotent + fraud-resistant:
 *  - no-op unless the reservation's user has a `referredBy`;
 *  - finds the single `pending` referral whose `refereeUserId` is this user
 *    (already-credited / expired rows are skipped → never double-credits);
 *  - only fires on the referee's FIRST completed reservation, so a second
 *    completed booking does nothing.
 */
export async function creditReferrerOnFirstCompletion(
  ctx: { db: any },
  reservation: Doc<"reservations">,
): Promise<void> {
  const referee = await ctx.db.get(reservation.userId);
  if (!referee || !referee.referredBy) return; // user was not referred → nothing to do

  // The pending referral for this referee (indexed by referrer, filtered to this referee).
  const referral = (await ctx.db
    .query("referrals")
    .withIndex("by_referrer", (q: any) => q.eq("referrerUserId", referee.referredBy))
    .collect()) as Doc<"referrals">[];
  const pending = referral.find(
    (r) => r.refereeUserId === referee._id && r.status === "pending",
  );
  if (!pending) return; // already credited / expired / missing → idempotent no-op

  // Guard: only the referee's FIRST completed reservation triggers the reward.
  const completedForReferee = (await ctx.db
    .query("reservations")
    .withIndex("by_user", (q: any) => q.eq("userId", referee._id))
    .collect()) as Doc<"reservations">[];
  const firstCompleted = completedForReferee
    .filter((r) => r.status === "completed")
    .sort((a, b) => a.createdAt - b.createdAt)[0];
  // If some *other* completed reservation predates this one, the reward already
  // fired (or should have) for that earlier completion — don't credit again.
  if (firstCompleted && firstCompleted._id !== reservation._id) return;

  const referrer = await ctx.db.get(pending.referrerUserId);
  if (!referrer) return;

  await ctx.db.patch(referrer._id, {
    walletCreditMinor: referrer.walletCreditMinor + pending.rewardMinor,
  });
  await ctx.db.patch(pending._id, { status: "credited" });

  await notify(ctx, {
    userId: referrer._id,
    type: "referral_credited",
    title: "You earned referral credit",
    body: `Your friend completed their first rescue — €${(pending.rewardMinor / 100).toFixed(0)} added to your wallet.`,
    data: { referralId: pending._id, reservationId: reservation._id, amountMinor: pending.rewardMinor },
  });
}

/**
 * Redeem a friend's referral code. Grants the **referee** their wallet credit
 * immediately and opens a `pending` referral row that pays the referrer out when
 * this user's first reservation completes.
 */
export const redeem = mutation({
  args: { userId: v.id("users"), code: v.string() },
  handler: async (ctx, { userId, code }) => {
    const user = await ctx.db.get(userId);
    if (!user) throw new ConvexError({ code: "USER_NOT_FOUND" });

    const tenant = await ctx.db.get(user.tenantId);
    if (!tenant) throw new ConvexError({ code: "TENANT_NOT_FOUND" });
    if (!tenant.paymentConfig.referralsEnabled) {
      throw new ConvexError({ code: "REFERRALS_DISABLED", message: "Referrals are not enabled for this tenant." });
    }

    // One redemption per account (a referred user can't redeem again).
    if (user.referredBy) {
      throw new ConvexError({ code: "ALREADY_REFERRED", message: "You've already redeemed a referral code." });
    }

    const normalized = code.trim();
    if (!normalized) throw new ConvexError({ code: "INVALID_CODE", message: "Enter a referral code." });

    // Resolve the referrer by code, scoped to this user's tenant (codes are unique
    // per user; the by_referralCode index returns all matches, filter to tenant).
    const matches = (await ctx.db
      .query("users")
      .withIndex("by_referralCode", (q) => q.eq("referralCode", normalized))
      .collect()) as Doc<"users">[];
    const referrer = matches.find((u) => u.tenantId === user.tenantId);
    if (!referrer) throw new ConvexError({ code: "UNKNOWN_CODE", message: "That referral code isn't valid." });

    // No self-referral.
    if (referrer._id === user._id) {
      throw new ConvexError({ code: "SELF_REFERRAL", message: "You can't redeem your own code." });
    }

    const rewardMinor = REFERRAL_REWARD_MINOR;
    const currency = tenant.defaultCurrency;

    // Referee gets their credit immediately + is linked to the referrer.
    await ctx.db.patch(user._id, {
      referredBy: referrer._id,
      walletCreditMinor: user.walletCreditMinor + rewardMinor,
    });

    // Pending referral row — the referrer is paid on the referee's first completion.
    await ctx.db.insert("referrals", {
      tenantId: user.tenantId,
      referrerUserId: referrer._id,
      refereeUserId: user._id,
      code: normalized,
      rewardMinor,
      currency,
      status: "pending",
      provider: tenant.paymentConfig.activeProvider,
      createdAt: Date.now(),
    });

    await notify(ctx, {
      userId: user._id,
      type: "referral_redeemed",
      title: "Referral credit added",
      body: `€${(rewardMinor / 100).toFixed(0)} is in your wallet — it'll apply to your first rescue.`,
      data: { creditMinor: rewardMinor },
    });

    return { ok: true, creditMinor: rewardMinor };
  },
});

/**
 * Referral summary for the profile "Refer & earn" card: the user's own code, the
 * tenant currency, current wallet balance, how many friends they've invited, and
 * how much they've actually earned (credited referrals only).
 */
export const myReferral = query({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get(userId);
    if (!user) throw new ConvexError({ code: "USER_NOT_FOUND" });
    const tenant = await ctx.db.get(user.tenantId);

    const mine = (await ctx.db
      .query("referrals")
      .withIndex("by_referrer", (q) => q.eq("referrerUserId", userId))
      .collect()) as Doc<"referrals">[];

    const earnedMinor = mine
      .filter((r) => r.status === "credited")
      .reduce((sum, r) => sum + r.rewardMinor, 0);

    return {
      code: user.referralCode,
      currency: tenant?.defaultCurrency ?? "EUR",
      walletCreditMinor: user.walletCreditMinor,
      invitedCount: mine.length,
      earnedMinor,
    };
  },
});
