/**
 * Sign-in wiring shared by `auth.ts` and the per-app modules in `auth/`.
 *
 * Sessions: an access token lives 10 minutes and is refreshed silently; a
 * session lasts 30 days. Because every function resolves the caller through the
 * session row (lib/session.ts), ending a session takes effect at once — the
 * token's remaining minutes buy nothing.
 *
 * E-mailed links ("confirm your address", "sign in", "reset your password") must
 * be opened where the person started, so each app gets its own set of e-mail
 * functions whose links land on that app's own origin (lib/env `appUrl`). They
 * all share the same accounts: one person, one account, whichever app they use.
 */
import { createFunctionHandle, type FunctionReference } from "convex/server";
import { setupConvexAuth } from "@convex-dev/auth/server";
import { setupEmailPassword, type EmailSenderOptions } from "@convex-dev/auth/methods/email-password/server";
import { setupEmailMagicLink } from "@convex-dev/auth/methods/email-magic-link/server";
import { components, internal } from "../_generated/api";
import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { appUrl, type AppKey } from "./env";

/** Passed to the core on every sign-in and refresh; all three must be given together. */
export const SESSION_LIFETIMES = {
  accessTokenTtlSeconds: 10 * 60,
  refreshInactivityTimeoutSeconds: 30 * 24 * 60 * 60,
  sessionMaxLifetimeSeconds: 30 * 24 * 60 * 60,
} as const;

// The explicit types below matter: these values are used to build exported
// functions, and without an annotation TypeScript would have to know the type
// of every module (through `internal`) to know the type of this one.
type UserCallbacks = {
  createUser: FunctionReference<"mutation", "internal", { method: any }, Id<"users">>;
  onSignIn: FunctionReference<"mutation", "internal", { method: any; userId: Id<"users"> }, null>;
};

/** The app's two hooks into every sign-in (authCallbacks.ts). */
export const userCallbacks: UserCallbacks = {
  createUser: internal.authCallbacks.createUser,
  onSignIn: internal.authCallbacks.onSignIn,
};

/** A core handle: the session functions, and what sign-in methods bind to. */
export function authCore() {
  return setupConvexAuth({ component: components.auth, ...SESSION_LIFETIMES });
}

/**
 * How the e-mail methods send. The library expects the Resend component's
 * `sendEmail`; we hand it our own function with the same arguments
 * (`email.sendFromAuth`), which re-renders the message in the brand's layout and
 * decides how it is delivered. The key and From address below are therefore
 * placeholders — the real ones come from Admin → Integrations.
 */
const emailSender: EmailSenderOptions = {
  kind: "resend",
  sendEmail: internal.email.sendFromAuth as unknown as EmailSenderOptions["sendEmail"],
  apiKey: "set-in-admin-integrations",
  from: "set-in-admin-integrations",
};

/** Paths every app serves for e-mailed links. */
export const AUTH_PATHS = {
  verifyEmail: "/auth/verify",
  confirmEmailChange: "/auth/confirm-email",
  resetPassword: "/auth/reset-password",
  signInLink: "/auth/link",
  oauthReturn: "/auth/return",
} as const;

/** The e-mail sign-in functions for one app, with links that land on that app. */
export function emailMethodsFor(app: AppKey) {
  const core = authCore();
  const origin = appUrl(app);
  return {
    ...setupEmailPassword(core, {
      component: components.authEmail,
      passwordComponent: components.authPassword,
      emailSender,
      urls: {
        signUp: origin + AUTH_PATHS.verifyEmail,
        changeEmail: origin + AUTH_PATHS.confirmEmailChange,
        recovery: origin + AUTH_PATHS.resetPassword,
      },
    }).attachUserCallbacks(userCallbacks),
    ...setupEmailMagicLink(core, {
      component: components.authEmail,
      emailSender,
      url: origin + AUTH_PATHS.signInLink,
    }).attachUserCallbacks(userCallbacks),
  };
}

/**
 * Ask the auth core for a session for `userId`, for a sign-in method of our own
 * (the demo switch; tests). `authCallbacks.onSignIn` runs first and may refuse.
 *
 * This is the one call that mints a session without the library checking a
 * credential, so every caller must have established who the person is — it is
 * not exported from any module a client can reach.
 */
export async function openSession(
  ctx: MutationCtx,
  userId: Id<"users">,
  method: { name: "demo"; profile: { role: string } },
): Promise<{ accessToken: string; refreshToken: string; refreshTokenExpiresAt: number; userId: string }> {
  return await ctx.runMutation(components.auth.public._internal_dangerous_signIn, {
    claims: { method: method.name, profile: method.profile },
    // The component that vouches for the sign-in; ours has none, so the core itself.
    componentPath: "auth",
    userId,
    onSignInHandle: await createFunctionHandle(userCallbacks.onSignIn),
    ...SESSION_LIFETIMES,
  });
}
