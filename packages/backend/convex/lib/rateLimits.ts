/**
 * Rate limits for the app's own functions (the sign-in components throttle
 * password checks and e-mail sends themselves).
 *
 * Token buckets: `rate` tokens refill per `period`, up to `capacity`. A limit is
 * keyed by the signed-in user where there is one, otherwise by the caller's
 * network address. Limits are consumed inside the calling mutation's transaction,
 * so a refused call changes nothing.
 */
import { ConvexError } from "convex/values";
import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "../_generated/api";
import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

const DAY = 24 * HOUR;

const limiter = new RateLimiter(components.rateLimiter, {
  // Each demo sign-in mints a session; a visitor needs one, a script wants thousands.
  demoSignIn: { kind: "token bucket", rate: 20, period: MINUTE, capacity: 20 },
  // Guessing discount and referral codes.
  discountCheck: { kind: "token bucket", rate: 10, period: MINUTE, capacity: 5 },
  referralRedeem: { kind: "token bucket", rate: 5, period: HOUR, capacity: 5 },
  // Flooding people.
  chatMessage: { kind: "token bucket", rate: 30, period: MINUTE, capacity: 10 },
  report: { kind: "token bucket", rate: 10, period: HOUR, capacity: 5 },
  review: { kind: "token bucket", rate: 20, period: HOUR, capacity: 5 },
  // Sending e-mail on our reputation.
  invitation: { kind: "token bucket", rate: 30, period: HOUR, capacity: 10 },
  // Storage and expensive reads.
  upload: { kind: "token bucket", rate: 60, period: HOUR, capacity: 20 },
  dataExport: { kind: "token bucket", rate: 5, period: DAY, capacity: 2 },
  // Booking attempts (each one reserves stock).
  booking: { kind: "token bucket", rate: 20, period: HOUR, capacity: 6 },
  // Walk-in rentals recorded by a host (each one creates a guest record).
  walkIn: { kind: "token bucket", rate: 30, period: HOUR, capacity: 10 },
});

export type LimitName =
  | "demoSignIn"
  | "discountCheck"
  | "referralRedeem"
  | "chatMessage"
  | "report"
  | "review"
  | "invitation"
  | "upload"
  | "dataExport"
  | "booking"
  | "walkIn";

export type LimitSubject = { userId: Id<"users"> } | { byIp: true } | { key: string };

async function keyFor(ctx: MutationCtx, subject: LimitSubject): Promise<string> {
  if ("userId" in subject) return `user:${subject.userId}`;
  if ("key" in subject) return subject.key;
  const { ip } = await ctx.meta.getRequestMetadata();
  // No address (a scheduled function, a test): one shared bucket, still bounded.
  return `ip:${ip ?? "unknown"}`;
}

/** Take one token. Returns whether the call may proceed and, if not, when to retry. */
export async function rateLimit(
  ctx: MutationCtx,
  name: LimitName,
  subject: LimitSubject,
): Promise<{ ok: true } | { ok: false; retryAfterMs: number }> {
  const status = await limiter.limit(ctx, name, { key: await keyFor(ctx, subject) });
  return status.ok ? { ok: true } : { ok: false, retryAfterMs: Math.ceil(status.retryAfter) };
}

/** Take one token or throw `RATE_LIMITED` (with `retryAfterMs`). */
export async function enforceRateLimit(ctx: MutationCtx, name: LimitName, subject: LimitSubject): Promise<void> {
  const status = await rateLimit(ctx, name, subject);
  if (!status.ok) throw new ConvexError({ code: "RATE_LIMITED", limit: name, retryAfterMs: status.retryAfterMs });
}
