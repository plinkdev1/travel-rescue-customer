/**
 * Sign-in (Convex Auth).
 *
 * This module holds what every app shares: the session functions, Google and
 * Apple, the demo switch, and `providers` (what the sign-in screen may offer).
 * The e-mail methods live in `auth/<app>.ts`, one set per app, because their
 * e-mailed links have to land on the app the person started in.
 *
 * A sign-in function returns `{ status: "complete", tokens }` or
 * `{ status: "error", userError }`. The client hands `tokens` to its auth
 * provider (`setSession`); from then on every call carries a short-lived access
 * token and the backend resolves the caller from the session — see
 * lib/session.ts. Nothing here, or anywhere else, accepts a user id as proof of
 * who is calling.
 */
import { v } from "convex/values";
import { setupGoogle } from "@convex-dev/auth/methods/google/server";
import { setupApple } from "@convex-dev/auth/methods/apple/server";
import { components } from "./_generated/api";
import { authCore, openSession, userCallbacks } from "./lib/authSetup";
import { appOrigins, demoSignInEnabled, socialProviderConfigured } from "./lib/env";
import { publicMutation, publicQuery } from "./lib/functions";
import { rateLimit } from "./lib/rateLimits";
import { resolveTenant } from "./lib/tenant";

const core = authCore();

/**
 * `signOut({ refreshToken })` ends the session; `refreshSession({ refreshToken })`
 * rotates it; `isAuthenticated()` tells a client whether its session is still
 * alive (it turns false the moment the session is ended elsewhere).
 */
export const { signOut, refreshSession, isAuthenticated } = core;

// --- Google and Apple -------------------------------------------------------
// Available only when the deployment has credentials for them (docs/SIGN-IN.md);
// `providers` tells the apps, which hide the buttons otherwise.

export const { startSignInWithGoogle, completeSignInWithGoogle } = setupGoogle(core, {
  component: components.authGoogle,
  allowedRedirectOrigins: appOrigins(),
}).attachUserCallbacks(userCallbacks);

export const { startSignInWithApple, completeSignInWithApple } = setupApple(core, {
  component: components.authApple,
  allowedRedirectOrigins: appOrigins(),
}).attachUserCallbacks(userCallbacks);

// --- Demo ---------------------------------------------------------------------

/** The seeded demo accounts a visitor may open, by the role they demonstrate. */
export const DEMO_ROLES = ["customer", "agent", "spot_owner", "host", "driver", "servicer", "merchant", "admin"] as const;
const vDemoRole = v.union(
  v.literal("customer"),
  v.literal("agent"),
  v.literal("spot_owner"),
  v.literal("host"),
  v.literal("driver"),
  v.literal("servicer"),
  v.literal("merchant"),
  v.literal("admin"),
);

const vTokens = v.object({
  accessToken: v.string(),
  refreshToken: v.string(),
  refreshTokenExpiresAt: v.number(),
  userId: v.string(),
});

/**
 * One-tap demo sign-in. Refuses unless the deployment sets
 * `DEMO_SIGN_IN=enabled`, and can only ever open an account marked `isDemo` —
 * it takes a *role to demonstrate*, never an account id. `authCallbacks.onSignIn`
 * enforces both again, so no other path can reach a demo account either.
 *
 * It is a sign-in method of our own: there is no credential to check, so after
 * the checks above it asks the auth core for a session directly.
 */
export const signInDemo = publicMutation({
  args: { role: vDemoRole },
  returns: v.union(
    v.object({ status: v.literal("complete"), tokens: vTokens }),
    v.object({
      status: v.literal("error"),
      userError: v.union(
        v.object({ error: v.literal("DEMO_DISABLED") }),
        v.object({ error: v.literal("NO_DEMO_ACCOUNT") }),
        v.object({ error: v.literal("RATE_LIMITED"), retryAfterMs: v.number() }),
      ),
    }),
  ),
  handler: async (ctx, { role }) => {
    if (!demoSignInEnabled()) return { status: "error" as const, userError: { error: "DEMO_DISABLED" as const } };
    const limited = await rateLimit(ctx, "demoSignIn", { byIp: true });
    if (!limited.ok) {
      return { status: "error" as const, userError: { error: "RATE_LIMITED" as const, retryAfterMs: limited.retryAfterMs } };
    }
    const tenant = await resolveTenant(ctx);
    const demoAccounts = await ctx.db
      .query("users")
      .withIndex("by_tenant_demo", (q) => q.eq("tenantId", tenant._id).eq("isDemo", true))
      .collect();
    const account = demoAccounts.find(
      (u) => u.roles.includes(role) && u.deletedAt === undefined && u.disabledAt === undefined,
    );
    if (account === undefined) return { status: "error" as const, userError: { error: "NO_DEMO_ACCOUNT" as const } };
    const tokens = await openSession(ctx, account._id, { name: "demo", profile: { role } });
    return { status: "complete" as const, tokens };
  },
});

// --- What the sign-in screen may offer ----------------------------------------

export const providers = publicQuery({
  args: { slug: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const tenant = await resolveTenant(ctx, { slug: args.slug });
    const demoEnabled = demoSignInEnabled();
    return {
      brandName: tenant.name,
      emailPassword: true,
      emailLink: true,
      google: socialProviderConfigured("google"),
      apple: socialProviderConfigured("apple"),
      demo: demoEnabled,
      demoRoles: demoEnabled ? [...DEMO_ROLES] : [],
    };
  },
});
