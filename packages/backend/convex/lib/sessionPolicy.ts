/**
 * How long a sign-in lasts. Kept in a module of its own (it imports nothing) so
 * that anything may use it.
 *
 * - An access token lives ten minutes and is renewed silently.
 * - A session ends thirty days after it was last renewed, and in any case thirty
 *   days after the sign-in that opened it.
 *
 * The auth core takes all three on every sign-in and refresh; they must be
 * given together.
 */
export const SESSION_LIFETIMES = {
  accessTokenTtlSeconds: 10 * 60,
  refreshInactivityTimeoutSeconds: 30 * 24 * 60 * 60,
  sessionMaxLifetimeSeconds: 30 * 24 * 60 * 60,
} as const;

/** Has a session, as the auth core lists it, outlived its lifetime? */
export function sessionExpired(session: { creationTime: number; lastRefreshedAt: number }, now: number): boolean {
  return (
    session.creationTime + SESSION_LIFETIMES.sessionMaxLifetimeSeconds * 1000 <= now ||
    session.lastRefreshedAt + SESSION_LIFETIMES.refreshInactivityTimeoutSeconds * 1000 <= now
  );
}
