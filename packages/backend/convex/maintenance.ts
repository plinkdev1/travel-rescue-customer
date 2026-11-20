/**
 * Housekeeping run by crons.ts. Nothing here is callable by a client.
 */
import { components } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { endExpiredSessions } from "./lib/identity";
import { SESSION_LIFETIMES } from "./lib/sessionPolicy";

const DAY_MS = 24 * 60 * 60 * 1000;
/** How long someone has to finish an e-mail sign-up before the empty account is removed. */
const UNVERIFIED_ACCOUNT_TTL_MS = 7 * DAY_MS;
const OUTBOX_TTL_MS = 7 * DAY_MS;
/** How long the delivery component keeps a copy of an e-mail it sent (addresses, sign-in links). */
const SENT_MAIL_TTL_MS = 7 * DAY_MS;
const BATCH = 200;

export const sweep = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();

    // 1. Accounts whose owner never proved an e-mail address. They hold nothing
    //    (an unverified account cannot book, be invited, or receive a role).
    const stale = await ctx.db
      .query("users")
      .withIndex("by_unverified", (q) => q.gt("unverifiedSince", 0).lt("unverifiedSince", now - UNVERIFIED_ACCOUNT_TTL_MS))
      .take(BATCH);
    let accountsRemoved = 0;
    for (const user of stale) {
      const hasBooking = (await ctx.db.query("reservations").withIndex("by_user", (q) => q.eq("userId", user._id)).first()) !== null;
      if (hasBooking || user.email !== undefined || user.lastSignInAt !== undefined) {
        // Not an empty shell after all: just stop considering it.
        await ctx.db.patch(user._id, { unverifiedSince: undefined });
        continue;
      }
      // Drop the pending e-mail challenges the sign-up left behind.
      await ctx.runMutation(components.authEmail.verifiedEmails.deleteUser, { userId: user._id });
      await ctx.db.delete(user._id);
      accountsRemoved++;
    }

    // 2. Discount codes that were claimed and never used.
    const claims = await ctx.db
      .query("discountClaims")
      .withIndex("by_expiry", (q) => q.lt("expiresAt", now))
      .take(BATCH);
    for (const claim of claims) await ctx.db.delete(claim._id);

    // 3. Captured development e-mail (it can contain sign-in links).
    const mail = await ctx.db
      .query("emailOutbox")
      .withIndex("by_created", (q) => q.lt("createdAt", now - OUTBOX_TTL_MS))
      .take(BATCH);
    for (const message of mail) await ctx.db.delete(message._id);

    // 4. The delivery component's copies of e-mail it has sent. It removes
    //    these only when asked; both calls work through the backlog in batches.
    await ctx.runMutation(components.resend.lib.cleanupOldEmails, { olderThan: SENT_MAIL_TTL_MS });
    await ctx.runMutation(components.resend.lib.cleanupAbandonedEmails, { olderThan: SENT_MAIL_TTL_MS });

    // 5. Sessions that have outlived their lifetime. The sign-in core keeps a
    //    session's row after its tokens expire. Someone who signs in again has
    //    theirs removed then (authCallbacks.onSignIn); this covers accounts that
    //    have not signed in for longer than a session can live.
    const dormantBefore = now - SESSION_LIFETIMES.sessionMaxLifetimeSeconds * 1000;
    const dormant = await ctx.db
      .query("users")
      .withIndex("by_session_purge", (q) => q.eq("sessionsPurgedAt", undefined).gt("lastSignInAt", 0).lt("lastSignInAt", dormantBefore))
      .take(BATCH);
    let sessionsRemoved = 0;
    for (const user of dormant) {
      sessionsRemoved += await endExpiredSessions(ctx, user._id, now);
      await ctx.db.patch(user._id, { sessionsPurgedAt: now });
    }

    return { accountsRemoved, claimsRemoved: claims.length, outboxRemoved: mail.length, sessionsRemoved };
  },
});
