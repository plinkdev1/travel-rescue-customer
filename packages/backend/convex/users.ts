/**
 * The caller's own account.
 *
 * `me` is what every app reads to know who is signed in. Everything here acts on
 * `ctx.user` — the account resolved from the session — and takes no user id.
 */
import { ConvexError, v } from "convex/values";
import { components } from "./_generated/api";
import type { QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { accountWithEmail, normalizeEmail, publicProfile } from "./lib/accounts";
import { userMutation, userQuery, viewerQuery } from "./lib/functions";
import { endAllSessions, liveSessions } from "./lib/identity";
import { permissionsOf, requireNotDemo } from "./lib/session";
import { boundedText, optionalPhone } from "./lib/validators";
import { deleteOwnedFile, requireOwnedFile } from "./storage";

async function avatarUrlOf(ctx: QueryCtx, user: Doc<"users">): Promise<string | null> {
  if (user.avatarStorageId !== undefined) return await ctx.storage.getUrl(user.avatarStorageId);
  return user.avatarUrl ?? null;
}

/**
 * The signed-in account, or `null` when signed out (or when the session has
 * ended, or the account was disabled or erased). Includes the permission list a
 * client may use to shape its navigation — the server still checks every call.
 */
export const me = viewerQuery({
  args: {},
  handler: async (ctx) => {
    const user = ctx.viewer;
    if (user === null) return null;
    const tenant = await ctx.db.get(user.tenantId);
    const now = Date.now();
    const invitations =
      user.email !== undefined && user.emailVerified
        ? await ctx.db
            .query("invitations")
            .withIndex("by_email_status", (q) => q.eq("email", user.email!).eq("status", "pending"))
            .collect()
        : [];
    return {
      ...publicProfile(user),
      avatarUrl: await avatarUrlOf(ctx, user),
      phone: user.phone ?? null,
      tenant: tenant === null ? null : { _id: tenant._id, slug: tenant.slug, name: tenant.name },
      // Wallet credit is held in the tenant's default currency.
      walletCurrency: tenant?.defaultCurrency ?? "EUR",
      // How this account can sign in ("emailPassword", "emailMagicLink", "google", "apple", "demo").
      signInMethods: user.authProviders,
      permissions: await permissionsOf(ctx, user),
      isPlatformStaff: user.roles.includes("platform_admin"),
      pendingInvitations: invitations.filter((i) => i.expiresAt > now).length,
    };
  },
});

export const updateProfile = userMutation({
  args: {
    name: v.optional(v.string()),
    locale: v.optional(v.string()),
    marketingOptIn: v.optional(v.boolean()),
    /** `null` removes the number. */
    phone: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    // The demo accounts are shared by every visitor: what one visitor would see
    // of another's edits — a name, a phone number, a photo — stays as seeded.
    // (The language is a per-visit preference and may change.)
    if (args.name !== undefined || args.phone !== undefined || args.marketingOptIn !== undefined) requireNotDemo(ctx.user);
    const patch: Partial<Doc<"users">> = {};
    if (args.name !== undefined) patch.name = boundedText(args.name, { field: "name", min: 1, max: 80 });
    if (args.locale !== undefined) {
      const tenant = await ctx.db.get(ctx.user.tenantId);
      if (tenant === null || !tenant.supportedLocales.includes(args.locale)) {
        throw new ConvexError({ code: "LOCALE_NOT_SUPPORTED", locale: args.locale });
      }
      patch.locale = args.locale;
    }
    if (args.marketingOptIn !== undefined) patch.marketingOptIn = args.marketingOptIn;
    if (args.phone !== undefined) {
      const phone = optionalPhone(args.phone);
      if (phone !== ctx.user.phone) {
        patch.phone = phone;
        patch.phoneVerified = false; // a changed number has not been proven
      }
    }
    await ctx.db.patch(ctx.user._id, patch);
    return { ok: true };
  },
});

/** Use an uploaded image (storage.register, purpose "avatar") as the caller's picture. */
export const setAvatar = userMutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, { storageId }) => {
    requireNotDemo(ctx.user);
    const file = await requireOwnedFile(ctx, ctx.user, storageId, "avatar");
    const previous = ctx.user.avatarStorageId;
    await ctx.db.patch(ctx.user._id, { avatarStorageId: storageId });
    await ctx.db.patch(file._id, { attachedTo: { table: "users", id: ctx.user._id } });
    if (previous !== undefined && previous !== storageId) await deleteOwnedFile(ctx, previous);
    return { ok: true };
  },
});

export const removeAvatar = userMutation({
  args: {},
  handler: async (ctx) => {
    requireNotDemo(ctx.user);
    const previous = ctx.user.avatarStorageId;
    await ctx.db.patch(ctx.user._id, { avatarStorageId: undefined, avatarUrl: undefined });
    if (previous !== undefined) await deleteOwnedFile(ctx, previous);
    return { ok: true };
  },
});

/**
 * Copy the address the caller has proven onto their account. Sign-in does this
 * automatically; the apps call it right after an e-mail change completes so
 * receipts go to the new address without waiting for the next sign-in.
 */
export const syncEmail = userMutation({
  args: {},
  handler: async (ctx) => {
    const primary = await ctx.runQuery(components.authEmail.verifiedEmails.getPrimaryEmail, { userId: ctx.user._id });
    if (primary === null) return { email: ctx.user.email ?? null };
    const email = normalizeEmail(primary);
    if (ctx.user.email !== email || !ctx.user.emailVerified) {
      if ((await accountWithEmail(ctx, email, ctx.user._id)) !== null) throw new ConvexError({ code: "EMAIL_IN_USE" });
      await ctx.db.patch(ctx.user._id, { email, emailVerified: true });
    }
    return { email };
  },
});

/**
 * Become a customer of the brand whose app the caller is using.
 *
 * A new account starts in the deployment's primary tenant. On a deployment that
 * hosts several brands, the app calls this once after the first sign-in. It is
 * allowed only while the account is a plain customer with no history, so it can
 * never be used to carry data or authority from one tenant into another.
 */
export const joinTenant = userMutation({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const target = await ctx.db
      .query("tenants")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .unique();
    if (target === null || target.status !== "active") throw new ConvexError({ code: "TENANT_NOT_FOUND" });
    const user = ctx.user;
    if (user.tenantId === target._id) return { ok: true, moved: false };
    const isPlainCustomer =
      user.roles.length === 1 && user.roles[0] === "customer" && (user.customRoleKeys ?? []).length === 0 && !user.isDemo;
    const hasHistory =
      (await ctx.db.query("reservations").withIndex("by_user", (q) => q.eq("userId", user._id)).first()) !== null ||
      (await ctx.db.query("addresses").withIndex("by_user", (q) => q.eq("userId", user._id)).first()) !== null ||
      user.walletCreditMinor !== 0 ||
      user.referredBy !== undefined;
    if (!isPlainCustomer || hasHistory) throw new ConvexError({ code: "ACCOUNT_BELONGS_TO_ANOTHER_TENANT" });
    await ctx.db.patch(user._id, {
      tenantId: target._id,
      locale: target.supportedLocales.includes(user.locale) ? user.locale : target.defaultLocale,
    });
    return { ok: true, moved: true };
  },
});

/**
 * Where the caller is signed in: one entry per live session, newest first, with
 * the one making this call marked. (Shown in the profile as "signed in on N
 * devices".)
 */
export const mySessions = userQuery({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    const sessions = await liveSessions(ctx, ctx.user._id, Date.now());
    return sessions.map((s) => ({
      current: s.sessionId === identity?.subject,
      signedInAt: s.creationTime,
      lastActiveAt: s.lastRefreshedAt,
    }));
  },
});

/**
 * Sign out on every device, this one included. It only ever takes access away,
 * so it needs no more proof than being signed in: someone holding a stolen
 * session gains nothing by it, and its owner uses it to throw them out.
 */
export const signOutEverywhere = userMutation({
  args: {},
  handler: async (ctx) => {
    return { ok: true, sessionsEnded: await endAllSessions(ctx, ctx.user._id) };
  },
});
