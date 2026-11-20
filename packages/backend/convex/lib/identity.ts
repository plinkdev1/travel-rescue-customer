/**
 * What the app may ask of the sign-in components about one account: end its
 * sessions, and forget its credentials. Used when an administrator disables or
 * signs out a user, and when an account is erased.
 */
import { ConvexError } from "convex/values";
import { components } from "../_generated/api";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { sessionExpired } from "./sessionPolicy";

/** End every session of an account. Returns how many were ended. */
export async function endAllSessions(ctx: MutationCtx, userId: Id<"users">): Promise<number> {
  const sessions = await ctx.runQuery(components.auth.public.listSessions, { userId });
  if (sessions.length === 0) return 0;
  const revoked = await ctx.runMutation(components.auth.public.revokeSessions, {
    sessionIds: sessions.map((s) => s.sessionId),
  });
  return revoked.length;
}

/**
 * The sessions of an account that can still be used, newest first. (The auth
 * core keeps a session's row after its tokens have expired, until something
 * deletes it; such rows are left out here.)
 */
export async function liveSessions(
  ctx: Pick<QueryCtx, "runQuery">,
  userId: Id<"users">,
  now: number,
): Promise<{ sessionId: string; creationTime: number; lastRefreshedAt: number }[]> {
  const sessions = await ctx.runQuery(components.auth.public.listSessions, { userId });
  return sessions.filter((s) => !sessionExpired(s, now));
}

/** Delete the sessions of an account that have outlived their lifetime. Returns how many. */
export async function endExpiredSessions(ctx: MutationCtx, userId: Id<"users">, now: number): Promise<number> {
  const sessions = await ctx.runQuery(components.auth.public.listSessions, { userId });
  const expired = sessions.filter((s) => sessionExpired(s, now));
  if (expired.length === 0) return 0;
  const revoked = await ctx.runMutation(components.auth.public.revokeSessions, {
    sessionIds: expired.map((s) => s.sessionId),
  });
  return revoked.length;
}

/** How many sessions an account has, and when it was last active. */
export async function sessionSummary(
  ctx: Pick<MutationCtx, "runQuery">,
  userId: Id<"users">,
): Promise<{ count: number; lastActiveAt: number | null }> {
  const sessions = await liveSessions(ctx, userId, Date.now());
  return {
    count: sessions.length,
    lastActiveAt: sessions.length === 0 ? null : Math.max(...sessions.map((s) => s.lastRefreshedAt)),
  };
}

function randomPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(36));
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

/**
 * Give an account a password that nobody knows.
 *
 * The password component treats "no password stored for this account" as a
 * programming error rather than as a wrong password, so every account has one:
 * an account that came into being through an e-mailed link, Google or Apple gets
 * this at its first sign-in (a password tried on it then fails like any wrong
 * password, and the person can set a real one with "Forgot password"), and an
 * erased account gets it in place of the password it had.
 */
export async function setUnknownPassword(ctx: MutationCtx, userId: Id<"users">): Promise<void> {
  const result = await ctx.runMutation(components.authPassword.public._internal_dangerous_setPassword, {
    userId,
    password: randomPassword(),
    minimumLength: 12,
  });
  if (!result.success) throw new Error(`Could not set a placeholder password: ${result.userError.error}`);
}

/**
 * Make an account impossible to sign in to: end its sessions, release its
 * verified e-mail addresses (so the address can be used again), drop its Google
 * and Apple links, and replace its password with one nobody knows.
 */
export async function forgetCredentials(ctx: MutationCtx, userId: Id<"users">): Promise<void> {
  await endAllSessions(ctx, userId);
  await ctx.runMutation(components.authEmail.verifiedEmails.deleteUser, { userId });
  await ctx.runMutation(components.authGoogle.provider.deleteUser, { userId });
  await ctx.runMutation(components.authApple.provider.deleteUser, { userId });
  await setUnknownPassword(ctx, userId);
}

/**
 * Require that the caller signed in recently — for actions that must not be
 * possible from a session left open on a shared or stolen device (erasing the
 * account). The app asks the person to sign in again and retries.
 */
export async function requireRecentSignIn(ctx: MutationCtx, userId: Id<"users">, maxAgeMs: number): Promise<void> {
  const identity = await ctx.auth.getUserIdentity();
  const sessions = await ctx.runQuery(components.auth.public.listSessions, { userId });
  const current = sessions.find((s) => s.sessionId === identity?.subject);
  if (current === undefined || Date.now() - current.creationTime > maxAgeMs) {
    throw new ConvexError({ code: "RECENT_SIGN_IN_REQUIRED", maxAgeMs });
  }
}
