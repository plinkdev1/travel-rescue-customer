/**
 * The two places where a sign-in touches the `users` table.
 *
 * The sign-in components verify a person (a password, an e-mailed link, Google,
 * Apple, or the demo switch) and then call back into the app:
 *
 *   createUser  — once, for an identity that has no account yet → the new user id
 *   onSignIn    — on every sign-in, the first included → may refuse it by throwing
 *
 * Both are internal: no client can call them. A new account is always a plain
 * customer of the deployment's primary tenant. Staff and provider roles come only
 * from an invitation the person accepts after proving their e-mail address
 * (`invitations.ts`) — there is no way to sign up *as* anything.
 */
import { ConvexError, v } from "convex/values";
import { vGoogleProfile } from "@convex-dev/auth/methods/google/server";
import { vAppleProfile } from "@convex-dev/auth/methods/apple/server";
import { components } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { accountWithEmail, insertAccount, normalizeEmail } from "./lib/accounts";
import { demoSignInEnabled } from "./lib/env";
import { writeAudit } from "./lib/functions";
import { endExpiredSessions, setUnknownPassword } from "./lib/identity";
import { permissionsForRoles } from "./lib/rbac";
import { customRolesOf, roleKeysOf } from "./lib/session";
import { resolveTenant } from "./lib/tenant";

const vNoProfile = v.object({});

/** Every sign-in method bound in `auth.ts` / `auth/*.ts`, with the profile it reports. */
const vMethod = v.union(
  v.object({ name: v.literal("emailPassword"), profile: vNoProfile }),
  v.object({ name: v.literal("emailMagicLink"), profile: vNoProfile }),
  v.object({ name: v.literal("google"), profile: vGoogleProfile }),
  v.object({ name: v.literal("apple"), profile: vAppleProfile }),
  v.object({ name: v.literal("demo"), profile: v.object({ role: v.string() }) }),
);

/**
 * Is a provider's "verified e-mail" strong enough to open an *existing* account?
 *
 * Google marks an address verified when its owner proved control once — for an
 * address Google does not host, that proof can be years stale. Google's own
 * guidance is to rely on it only for Gmail addresses and for Workspace accounts
 * (the `hd` claim). Apple verifies every personal Apple Account address.
 */
function provesOwnership(method: { name: "google"; profile: { email?: string; emailVerified: boolean; hostedDomain?: string } } | { name: "apple"; profile: { email?: string; emailVerified: boolean } }): boolean {
  const { email, emailVerified } = method.profile;
  if (!emailVerified || email === undefined) return false;
  if (method.name === "apple") return true;
  const domain = normalizeEmail(email).split("@")[1];
  return domain === "gmail.com" || domain === "googlemail.com" || method.profile.hostedDomain !== undefined;
}

export const createUser = internalMutation({
  args: { method: vMethod },
  returns: v.id("users"),
  handler: async (ctx, { method }) => {
    if (method.name === "demo") {
      // The demo method only ever signs in to a seeded demo account.
      throw new ConvexError({ code: "DEMO_DISABLED" });
    }
    const tenant = await resolveTenant(ctx);

    if (method.name === "google" || method.name === "apple") {
      const { email, emailVerified } = method.profile;
      if (emailVerified && email !== undefined) {
        const existing = await accountWithEmail(ctx, email);
        if (existing !== null) {
          // The address already belongs to an account. Join it only on strong
          // proof; otherwise send the person to the way they signed up.
          if (existing.isDemo || !provesOwnership(method)) {
            throw new ConvexError({ code: "EMAIL_IN_USE", providers: existing.authProviders });
          }
          return existing._id; // onSignIn runs next and refuses a disabled account
        }
      }
      return await insertAccount(ctx, {
        tenant,
        name: method.profile.name,
        verifiedEmail: emailVerified ? email : undefined,
        authProvider: method.name,
        avatarUrl: method.name === "google" ? method.profile.picture : undefined,
      });
    }

    // E-mail methods: the address is proven by the e-mail component and copied
    // onto the account by onSignIn at the first sign-in. Until then the account
    // is an empty shell that holds nothing and can do nothing.
    return await insertAccount(ctx, { tenant, authProvider: method.name, unverified: true });
  },
});

export const onSignIn = internalMutation({
  args: { method: vMethod, userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { method, userId }) => {
    const user = await ctx.db.get(userId);
    if (user === null || user.deletedAt !== undefined) throw new ConvexError({ code: "ACCOUNT_NOT_FOUND" });
    if (user.disabledAt !== undefined) throw new ConvexError({ code: "ACCOUNT_DISABLED" });

    if (method.name === "demo") {
      // Demo sign-in opens demo accounts only, and only while the deployment allows it.
      if (!demoSignInEnabled() || !user.isDemo) throw new ConvexError({ code: "DEMO_DISABLED" });
    } else if (user.isDemo) {
      // A demo account has no credentials of its own and must never gain any.
      throw new ConvexError({ code: "DEMO_ACCOUNT_RESTRICTED" });
    }

    // An account that begins with an e-mailed link, Google or Apple has no
    // password. It gets one nobody knows, so that trying a password on it is an
    // ordinary "wrong password" (see lib/identity).
    const startsWithoutPassword =
      user.lastSignInAt === undefined && method.name !== "emailPassword" && method.name !== "demo" && !user.authProviders.includes("emailPassword");
    if (startsWithoutPassword) await setUnknownPassword(ctx, userId);

    // Sessions of this account that have run out are deleted now, so a person
    // who signs in regularly never accumulates dead ones.
    const now = Date.now();
    await endExpiredSessions(ctx, userId, now);

    const patch: Partial<Doc<"users">> = { lastSignInAt: now, unverifiedSince: undefined, sessionsPurgedAt: undefined };
    if (!user.authProviders.includes(method.name)) {
      patch.authProviders = [...user.authProviders.filter((p) => p !== "invited"), method.name];
    }

    // Keep `users.email` equal to an address the person has proven.
    let proven: string | null = null;
    if (method.name === "emailPassword" || method.name === "emailMagicLink") {
      proven = await ctx.runQuery(components.authEmail.verifiedEmails.getPrimaryEmail, { userId });
    } else if ((method.name === "google" || method.name === "apple") && user.email === undefined) {
      proven = method.profile.emailVerified ? (method.profile.email ?? null) : null;
    }
    if (proven !== null) {
      const email = normalizeEmail(proven);
      if (user.email !== email || !user.emailVerified) {
        const other = await accountWithEmail(ctx, email, userId);
        if (other !== null) {
          // One address, one account. Throwing rolls the whole sign-in back,
          // including the e-mail verification that led here.
          throw new ConvexError({ code: "EMAIL_IN_USE", providers: other.authProviders });
        }
        patch.email = email;
        patch.emailVerified = true;
      }
    }
    if ((method.name === "google" || method.name === "apple") && user.name === undefined && method.profile.name !== undefined) {
      patch.name = method.profile.name.trim().slice(0, 120) || undefined;
    }
    await ctx.db.patch(userId, patch);

    // Staff sign-ins leave an audit entry; customers' do not (volume, privacy).
    const permissions = permissionsForRoles(roleKeysOf(user), await customRolesOf(ctx, user.tenantId));
    if (permissions.size > 0) {
      await writeAudit(ctx, user, "auth.sign_in", { entityType: "users", entityId: userId, metadata: { method: method.name } });
    }
    return null;
  },
});
