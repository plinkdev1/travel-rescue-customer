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
import type { MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { userMutation, userQuery } from "./lib/functions";
import { notify } from "./lib/notify";
import { enforceRateLimit } from "./lib/rateLimits";
import { boundedText } from "./lib/validators";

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
  ctx: MutationCtx,
  reservation: Doc<"reservations">,
): Promise<void> {
  const referee = await ctx.db.get(reservation.userId);
  const referredBy = referee?.referredBy;
  if (referee === null || referredBy === undefined) return; // user was not referred → nothing to do

  // The pending referral for this referee (indexed by referrer, filtered to this referee).
  const referral = await ctx.db
    .query("referrals")
    .withIndex("by_referrer", (q) => q.eq("referrerUserId", referredBy))
    .collect();
  const pending = referral.find((r) => r.refereeUserId === referee._id && r.status === "pending");
  if (pending === undefined) return; // already credited / expired / missing → idempotent no-op

  // Guard: only the referee's FIRST completed reservation triggers the reward.
  const completedForReferee = await ctx.db
    .query("reservations")
    .withIndex("by_user", (q) => q.eq("userId", referee._id))
    .collect();
  const firstCompleted = completedForReferee
    .filter((r) => r.status === "completed")
    .sort((a, b) => a.createdAt - b.createdAt)[0];
  // If some *other* completed reservation predates this one, the reward already
  // fired (or should have) for that earlier completion — don't credit again.
  if (firstCompleted !== undefined && firstCompleted._id !== reservation._id) return;

  const referrer = await ctx.db.get(pending.referrerUserId);
  if (referrer === null || referrer.deletedAt !== undefined) return;

  await ctx.db.patch(referrer._id, {
    walletCreditMinor: referrer.walletCreditMinor + pending.rewardMinor,
  });
  await ctx.db.patch(pending._id, { status: "credited" });

  await notify(ctx, {
    userId: referrer._id,
    type: "referral_credited",
    title: "You earned referral credit",
    body: "Your friend completed their first rescue — your referral reward is in your wallet.",
    data: { referralId: pending._id, reservationId: reservation._id, amountMinor: pending.rewardMinor },
  });
}

/**
 * Redeem a friend's referral code. Grants the **referee** (the caller) their
 * wallet credit immediately and opens a `pending` referral row that pays the
 * referrer out when the caller's first reservation completes.
 *
 * Returns `{ ok: true, creditMinor, currency }`, or `{ ok: false, reason:
 * "UNKNOWN_CODE" }` for a code nobody in the caller's tenant holds.
 */
export const redeem = userMutation({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const user = ctx.user;
    // Guessing codes is slowed per account. A wrong code is therefore *returned*
    // (`ok: false`), not thrown: a throw would roll the attempt back together
    // with everything else, and the guess would never have counted.
    await enforceRateLimit(ctx, "referralRedeem", { userId: user._id });

    const tenant = await ctx.db.get(user.tenantId);
    if (tenant === null) throw new ConvexError({ code: "TENANT_NOT_FOUND" });
    if (!tenant.paymentConfig.referralsEnabled) {
      throw new ConvexError({ code: "REFERRALS_DISABLED", message: "Referrals are not enabled for this tenant." });
    }

    // One redemption per account (a referred user can't redeem again).
    if (user.referredBy !== undefined) {
      throw new ConvexError({ code: "ALREADY_REFERRED", message: "You've already redeemed a referral code." });
    }

    const normalized = boundedText(code, { field: "code", min: 1, max: 40 }).toUpperCase();

    // Resolve the referrer by code, scoped to the caller's tenant.
    const matches = await ctx.db
      .query("users")
      .withIndex("by_referralCode", (q) => q.eq("referralCode", normalized))
      .collect();
    const referrer = matches.find((u) => u.tenantId === user.tenantId && u.deletedAt === undefined && u.disabledAt === undefined);
    if (referrer === undefined) return { ok: false as const, reason: "UNKNOWN_CODE" as const };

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
      body: "Your referral credit is in your wallet — it will apply to your first rescue.",
      data: { creditMinor: rewardMinor, currency },
    });

    return { ok: true as const, creditMinor: rewardMinor, currency };
  },
});

/**
 * Referral summary for the profile "Refer & earn" card: the caller's own code,
 * the tenant currency, current wallet balance, how many friends they've invited,
 * and how much they've actually earned (credited referrals only).
 */
export const myReferral = userQuery({
  args: {},
  handler: async (ctx) => {
    const user = ctx.user;
    const tenant = await ctx.db.get(user.tenantId);
    const mine = await ctx.db
      .query("referrals")
      .withIndex("by_referrer", (q) => q.eq("referrerUserId", user._id))
      .take(1000);
    const earnedMinor = mine.filter((r) => r.status === "credited").reduce((sum, r) => sum + r.rewardMinor, 0);
    return {
      code: user.referralCode,
      currency: tenant?.defaultCurrency ?? "EUR",
      walletCreditMinor: user.walletCreditMinor,
      rewardMinor: REFERRAL_REWARD_MINOR,
      enabled: tenant?.paymentConfig.referralsEnabled ?? false,
      invitedCount: mine.length,
      earnedMinor,
    };
  },
});
