/**
 * Account records — the one place a `users` row is shaped.
 *
 * The app owns the `users` table; the sign-in components only ever hold a user
 * id. `users.email` is set only to an address the person has *proven* they own
 * (our own e-mail challenge, or a provider's verified claim), which is what lets
 * it be used to recognise an existing account.
 */
import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";

/** Lower-case + NFC — the form `users.email` and `invitations.email` are stored and compared in. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase().normalize("NFC");
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I — read aloud at a counter

function randomCode(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = "";
  for (const b of bytes) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return out;
}

/** A referral code no other account holds. */
export async function newReferralCode(ctx: QueryCtx): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = `TR-${randomCode(7)}`;
    const taken = await ctx.db
      .query("users")
      .withIndex("by_referralCode", (q) => q.eq("referralCode", code))
      .first();
    if (taken === null) return code;
  }
  throw new ConvexError({ code: "REFERRAL_CODE_EXHAUSTED" });
}

export type NewAccount = {
  tenant: Doc<"tenants">;
  roles?: Doc<"users">["roles"];
  name?: string;
  /** Only an address the person has proven they own. */
  verifiedEmail?: string;
  authProvider: string;
  avatarUrl?: string;
  locale?: string;
  isDemo?: boolean;
};

/** Insert a new account with the standard defaults. */
export async function insertAccount(ctx: MutationCtx, account: NewAccount): Promise<Id<"users">> {
  const email = account.verifiedEmail !== undefined ? normalizeEmail(account.verifiedEmail) : undefined;
  return await ctx.db.insert("users", {
    tenantId: account.tenant._id,
    roles: account.roles ?? ["customer"],
    name: account.name?.trim().slice(0, 120) || undefined,
    email,
    emailVerified: email !== undefined,
    phoneVerified: false,
    authProviders: [account.authProvider],
    avatarUrl: account.avatarUrl,
    locale: account.locale ?? account.tenant.defaultLocale,
    marketingOptIn: false,
    referralCode: await newReferralCode(ctx),
    walletCreditMinor: 0,
    pushTokens: [],
    isDemo: account.isDemo,
    createdAt: Date.now(),
  });
}

/** Another live account that has proven `email`, if any. */
export async function accountWithEmail(
  ctx: QueryCtx,
  email: string,
  exceptUserId?: Id<"users">,
): Promise<Doc<"users"> | null> {
  const matches = await ctx.db
    .query("users")
    .withIndex("by_email", (q) => q.eq("email", normalizeEmail(email)))
    .collect();
  return matches.find((u) => u._id !== exceptUserId && u.emailVerified && u.deletedAt === undefined) ?? null;
}

/**
 * What a client may know about an account — its own, or (trimmed further by the
 * caller) someone else's. Never includes credentials, tokens or internal flags.
 */
export function publicProfile(user: Doc<"users">) {
  return {
    _id: user._id,
    name: user.name ?? null,
    email: user.email ?? null,
    emailVerified: user.emailVerified,
    locale: user.locale,
    roles: user.roles,
    customRoleKeys: user.customRoleKeys ?? [],
    isDemo: user.isDemo ?? false,
    avatarStorageId: user.avatarStorageId ?? null,
    avatarUrl: user.avatarUrl ?? null,
    providerProfile: user.providerProfile ?? null,
    walletCreditMinor: user.walletCreditMinor,
    referralCode: user.referralCode,
    marketingOptIn: user.marketingOptIn,
    createdAt: user.createdAt,
  };
}
