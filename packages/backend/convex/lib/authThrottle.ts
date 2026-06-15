import { ConvexError } from "convex/values";

const WINDOW_MS = 5 * 60_000; // 5 minutes
const MAX_ATTEMPTS = 8;

/**
 * Per-identifier sign-in rate limit (abuse guard). Records this attempt and throws
 * TOO_MANY_ATTEMPTS if more than `max` attempts happened within the window for the
 * same key (e.g. `email:<tenant>:<email>`). Pure DB, no external dependency; prunes
 * its own stale rows opportunistically.
 */
export async function assertNotThrottled(
  ctx: any,
  key: string,
  opts: { max?: number; windowMs?: number } = {},
): Promise<void> {
  const max = opts.max ?? MAX_ATTEMPTS;
  const windowMs = opts.windowMs ?? WINDOW_MS;
  const now = Date.now();
  const cutoff = now - windowMs;

  const rows = await ctx.db
    .query("authAttempts")
    .withIndex("by_key", (q: any) => q.eq("key", key))
    .collect();

  let within = 0;
  for (const r of rows) {
    if (r.at >= cutoff) within++;
    else await ctx.db.delete(r._id); // prune stale
  }
  if (within >= max) {
    throw new ConvexError({ code: "TOO_MANY_ATTEMPTS", retryAfterMs: windowMs });
  }
  await ctx.db.insert("authAttempts", { key, at: now });
}
