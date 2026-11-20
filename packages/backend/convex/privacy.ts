/**
 * Privacy — the caller's own data: export it, erase it.
 *
 * Both act on the signed-in account and nothing else. Erasure is destructive, so
 * it also requires a *recent* sign-in (a session left open on a shared device is
 * not enough), is refused while a rental or a dispute is still open, and is not
 * available to the shared demo accounts.
 *
 * What erasure does (docs/POLICIES.md, "Account erasure"):
 *   - ends every session and makes the account impossible to sign in to;
 *   - deletes addresses, favourites, notifications, reviews (and takes them out
 *     of the ratings), UGC shares, subscriptions, blocks, uploaded files, push
 *     tokens and pending invitations;
 *   - removes the text of the caller's chat messages, the free text on their
 *     bookings, the notes on reports they filed and the evidence attached to
 *     their protection claims;
 *   - keeps bookings, payments, payouts, protection claims, moderation reports
 *     and audit entries — financial and legal records, stripped as above —
 *     attached to a tombstone account that holds no name, contact detail,
 *     credential, role or credit. (Audit entries hold ids only, never a name or
 *     an address.)
 */
import { ConvexError } from "convex/values";
import { components } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { userMutation } from "./lib/functions";
import { forgetCredentials, requireRecentSignIn, sessionSummary } from "./lib/identity";
import { enforceRateLimit } from "./lib/rateLimits";
import { isTerminalStatus } from "./lib/reservationStateMachine";
import { requireNotDemo } from "./lib/session";
import { removeReview } from "./reviews";
import { deleteFilesOwnedBy } from "./storage";

const EXPORT_CAP = 2000;
const RECENT_SIGN_IN_MS = 10 * 60 * 1000;

/**
 * Everything the platform holds about the caller, as one JSON document. A
 * mutation rather than a query so that it can be rate limited.
 */
export const exportMyData = userMutation({
  args: {},
  handler: async (ctx) => {
    const user = ctx.user;
    const uid = user._id;
    await enforceRateLimit(ctx, "dataExport", { userId: uid });

    const reservations = await ctx.db.query("reservations").withIndex("by_user", (q) => q.eq("userId", uid)).take(EXPORT_CAP);
    const payments: Doc<"payments">[] = [];
    const payouts: Doc<"payouts">[] = [];
    const chatMessages: { reservationId: Id<"reservations">; body: string; createdAt: number }[] = [];
    for (const r of reservations) {
      payments.push(...(await ctx.db.query("payments").withIndex("by_reservation", (q) => q.eq("reservationId", r._id)).collect()));
      const thread = await ctx.db.query("chatThreads").withIndex("by_reservation", (q) => q.eq("reservationId", r._id)).unique();
      if (thread === null) continue;
      const messages = await ctx.db.query("chatMessages").withIndex("by_thread", (q) => q.eq("threadId", thread._id)).take(EXPORT_CAP);
      for (const m of messages) {
        if (m.senderUserId === uid) chatMessages.push({ reservationId: r._id, body: m.body, createdAt: m.createdAt });
      }
    }
    payouts.push(...(await ctx.db.query("payouts").withIndex("by_payee", (q) => q.eq("payeeUserId", uid)).take(EXPORT_CAP)));

    const files = await ctx.db.query("files").withIndex("by_owner", (q) => q.eq("ownerUserId", uid)).take(EXPORT_CAP);
    const referralsMade = await ctx.db.query("referrals").withIndex("by_referrer", (q) => q.eq("referrerUserId", uid)).take(EXPORT_CAP);
    const referredBy =
      user.referredBy !== undefined
        ? (await ctx.db.query("referrals").withIndex("by_referrer", (q) => q.eq("referrerUserId", user.referredBy!)).collect()).filter(
            (r) => r.refereeUserId === uid,
          )
        : [];
    const invitations =
      user.email !== undefined
        ? [
            ...(await ctx.db.query("invitations").withIndex("by_email_status", (q) => q.eq("email", user.email!).eq("status", "pending")).collect()),
            ...(await ctx.db.query("invitations").withIndex("by_email_status", (q) => q.eq("email", user.email!).eq("status", "accepted")).collect()),
          ].map((i) => ({ roles: i.roles, status: i.status, createdAt: i.createdAt, acceptedAt: i.acceptedAt ?? null }))
        : [];

    return {
      exportedAt: Date.now(),
      account: {
        _id: uid,
        name: user.name ?? null,
        email: user.email ?? null,
        emailVerified: user.emailVerified,
        verifiedEmails: await ctx.runQuery(components.authEmail.verifiedEmails.getEmails, { userId: uid }),
        phone: user.phone ?? null,
        locale: user.locale,
        roles: user.roles,
        customRoleKeys: user.customRoleKeys ?? [],
        providerProfile: user.providerProfile ?? null,
        signInMethods: user.authProviders,
        marketingOptIn: user.marketingOptIn,
        referralCode: user.referralCode,
        walletCreditMinor: user.walletCreditMinor,
        createdAt: user.createdAt,
        lastSignInAt: user.lastSignInAt ?? null,
        sessions: await sessionSummary(ctx, uid),
      },
      addresses: await ctx.db.query("addresses").withIndex("by_user", (q) => q.eq("userId", uid)).take(EXPORT_CAP),
      reservations,
      payments,
      payouts,
      protectionClaims: await ctx.db.query("protectionClaims").withIndex("by_user", (q) => q.eq("userId", uid)).take(EXPORT_CAP),
      reviews: await ctx.db.query("reviews").withIndex("by_user", (q) => q.eq("userId", uid)).take(EXPORT_CAP),
      favorites: await ctx.db.query("favorites").withIndex("by_user", (q) => q.eq("userId", uid)).take(EXPORT_CAP),
      notifications: await ctx.db.query("notifications").withIndex("by_user", (q) => q.eq("userId", uid)).take(EXPORT_CAP),
      chatMessages,
      ugcShares: await ctx.db.query("ugcShares").withIndex("by_user", (q) => q.eq("userId", uid)).take(EXPORT_CAP),
      subscriptions: await ctx.db.query("subscriptions").withIndex("by_user", (q) => q.eq("userId", uid)).take(EXPORT_CAP),
      blocks: await ctx.db.query("blocks").withIndex("by_blocker", (q) => q.eq("blockerId", uid)).take(EXPORT_CAP),
      reports: await ctx.db.query("reports").withIndex("by_reporter", (q) => q.eq("reporterUserId", uid)).take(EXPORT_CAP),
      referrals: { made: referralsMade, received: referredBy },
      invitations,
      files: files.map((f) => ({ purpose: f.purpose, contentType: f.contentType, size: f.size, createdAt: f.createdAt })),
    };
  },
});

export const deleteMyAccount = userMutation({
  args: {},
  handler: async (ctx) => {
    const user = ctx.user;
    const uid = user._id;
    requireNotDemo(user); // demo accounts are shared by every visitor
    await requireRecentSignIn(ctx, uid, RECENT_SIGN_IN_MS);

    // Not while a kit is out, a booking is unpaid, or a dispute or claim is open.
    const reservations = await ctx.db.query("reservations").withIndex("by_user", (q) => q.eq("userId", uid)).collect();
    const open = reservations.filter((r) => !isTerminalStatus(r.status));
    if (open.length > 0) throw new ConvexError({ code: "OPEN_RESERVATIONS", count: open.length });
    const claims = await ctx.db.query("protectionClaims").withIndex("by_user", (q) => q.eq("userId", uid)).collect();
    if (claims.some((c) => c.status === "open")) throw new ConvexError({ code: "OPEN_CLAIMS" });

    // A tenant must not be left without an owner.
    if (user.roles.includes("owner")) {
      const staff = await ctx.db.query("users").withIndex("by_tenant", (q) => q.eq("tenantId", user.tenantId)).collect();
      const otherOwner = staff.some(
        (u) => u._id !== uid && u.roles.includes("owner") && u.deletedAt === undefined && u.disabledAt === undefined && !u.isDemo,
      );
      if (!otherOwner) throw new ConvexError({ code: "LAST_OWNER" });
    }

    const counts: Record<string, number> = {};
    const deleteAll = async (label: string, rows: { _id: Id<any> }[]) => {
      for (const row of rows) await ctx.db.delete(row._id);
      counts[label] = rows.length;
    };

    await deleteAll("addresses", await ctx.db.query("addresses").withIndex("by_user", (q) => q.eq("userId", uid)).collect());
    await deleteAll("favorites", await ctx.db.query("favorites").withIndex("by_user", (q) => q.eq("userId", uid)).collect());
    await deleteAll("notifications", await ctx.db.query("notifications").withIndex("by_user", (q) => q.eq("userId", uid)).collect());
    await deleteAll("ugcShares", await ctx.db.query("ugcShares").withIndex("by_user", (q) => q.eq("userId", uid)).collect());
    await deleteAll("subscriptions", await ctx.db.query("subscriptions").withIndex("by_user", (q) => q.eq("userId", uid)).collect());
    await deleteAll("blocks", [
      ...(await ctx.db.query("blocks").withIndex("by_blocker", (q) => q.eq("blockerId", uid)).collect()),
      ...(await ctx.db.query("blocks").withIndex("by_blocked", (q) => q.eq("blockedId", uid)).collect()),
    ]);

    // Reviews leave the ratings they contributed to.
    const reviews = await ctx.db.query("reviews").withIndex("by_user", (q) => q.eq("userId", uid)).collect();
    for (const review of reviews) await removeReview(ctx, review);
    counts.reviews = reviews.length;

    // Free text the person wrote: chat messages and booking notes.
    let scrubbedMessages = 0;
    for (const r of reservations) {
      if (r.notes !== undefined || r.deliveryAddressId !== undefined || r.lockerAccessCode !== undefined) {
        await ctx.db.patch(r._id, { notes: undefined, deliveryAddressId: undefined, lockerAccessCode: undefined });
      }
      const thread = await ctx.db.query("chatThreads").withIndex("by_reservation", (q) => q.eq("reservationId", r._id)).unique();
      if (thread === null) continue;
      const messages = await ctx.db.query("chatMessages").withIndex("by_thread", (q) => q.eq("threadId", thread._id)).collect();
      for (const m of messages) {
        if (m.senderUserId === uid) {
          await ctx.db.patch(m._id, { body: "", hidden: true, attachments: [] });
          scrubbedMessages++;
        }
      }
    }
    counts.chatMessagesScrubbed = scrubbedMessages;

    // Records that are kept lose what the person typed or attached: the
    // amounts and decisions of a claim stay, its evidence does not; a report
    // keeps its subject, category and outcome, not the reporter's note.
    let scrubbedRecords = 0;
    for (const claim of claims) {
      if (claim.evidencePhotoIds.length > 0) {
        await ctx.db.patch(claim._id, { evidencePhotoIds: [] });
        scrubbedRecords++;
      }
    }
    const reports = await ctx.db.query("reports").withIndex("by_reporter", (q) => q.eq("reporterUserId", uid)).collect();
    for (const report of reports) {
      if (report.note !== undefined) {
        await ctx.db.patch(report._id, { note: undefined });
        scrubbedRecords++;
      }
    }
    counts.recordsScrubbed = scrubbedRecords;

    // Invitations addressed to this person, and e-mail captured for them on a
    // development deployment. (Copies of sent mail held by the delivery
    // component are removed by the daily sweep, at most seven days later.)
    if (user.email !== undefined) {
      for (const status of ["pending", "accepted", "revoked"] as const) {
        const rows = await ctx.db.query("invitations").withIndex("by_email_status", (q) => q.eq("email", user.email!).eq("status", status)).collect();
        for (const i of rows) await ctx.db.delete(i._id);
      }
      const captured = await ctx.db.query("emailOutbox").withIndex("by_created").order("desc").take(EXPORT_CAP);
      for (const message of captured) {
        if (message.to.includes(user.email)) await ctx.db.delete(message._id);
      }
    }

    counts.files = await deleteFilesOwnedBy(ctx, uid);
    await forgetCredentials(ctx, uid);

    // The tombstone: no name, no contact detail, no credential, no role, no credit.
    await ctx.db.patch(uid, {
      name: undefined,
      email: undefined,
      emailVerified: false,
      phone: undefined,
      phoneVerified: false,
      authProviders: [],
      roles: [],
      customRoleKeys: undefined,
      providerProfile: undefined,
      avatarStorageId: undefined,
      avatarUrl: undefined,
      pushTokens: [],
      marketingOptIn: false,
      referralCode: `ERASED-${uid}`,
      referredBy: undefined,
      walletCreditMinor: 0,
      defaultPaymentMethodId: undefined,
      stripeCustomerId: undefined,
      deletedAt: Date.now(),
    });

    return { ok: true, deleted: counts, retainedForRecords: reservations.length };
  },
});
