/**
 * Discount codes, from the customer's side.
 *
 * A customer enters a code once (`claim`); if it is valid the server remembers
 * it for an hour and price quotes and the booking apply it. Checking a code is a
 * rate-limited mutation, and a quote ignores any code that has not been claimed,
 * so there is no unlimited way to guess codes.
 */
import { ConvexError, v } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { userMutation, userQuery } from "./lib/functions";
import { enforceRateLimit } from "./lib/rateLimits";
import { boundedText } from "./lib/validators";

const CLAIM_TTL_MS = 60 * 60 * 1000;

/** Codes are compared in upper case, without surrounding spaces. */
export function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

/** Why a code cannot be used right now, or `null` if it can. */
export function codeProblem(code: Doc<"discountCodes"> | null, now: number): "NOT_FOUND" | "EXPIRED" | "EXHAUSTED" | null {
  if (code === null || !code.active) return "NOT_FOUND";
  if (code.expiresAt !== undefined && code.expiresAt <= now) return "EXPIRED";
  if (code.maxRedemptions !== undefined && code.redeemedCount >= code.maxRedemptions) return "EXHAUSTED";
  return null;
}

/** The code the user has claimed, if the claim and the code are both still good. */
export async function claimedCode(ctx: QueryCtx, userId: Id<"users">, now: number): Promise<Doc<"discountCodes"> | null> {
  const claim = await ctx.db
    .query("discountClaims")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .first();
  if (claim === null || claim.expiresAt <= now) return null;
  const code = await ctx.db.get(claim.discountCodeId);
  return codeProblem(code, now) === null ? code : null;
}

async function dropClaims(ctx: MutationCtx, userId: Id<"users">): Promise<void> {
  const claims = await ctx.db
    .query("discountClaims")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const claim of claims) await ctx.db.delete(claim._id);
}

/** Redeem the user's claimed code at booking: count it and forget the claim. */
export async function redeemClaim(ctx: MutationCtx, userId: Id<"users">, code: Doc<"discountCodes">): Promise<void> {
  await ctx.db.patch(code._id, { redeemedCount: code.redeemedCount + 1 });
  await dropClaims(ctx, userId);
}

export const claim = userMutation({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    const user = ctx.user;
    await enforceRateLimit(ctx, "discountCheck", { userId: user._id });
    const tenant = await ctx.db.get(user.tenantId);
    if (tenant === null) throw new ConvexError({ code: "TENANT_NOT_FOUND" });
    if (!tenant.paymentConfig.discountCodesEnabled) return { valid: false as const, reason: "DISABLED" as const };

    const wanted = normalizeCode(boundedText(args.code, { field: "code", min: 1, max: 40 }));
    const code = await ctx.db
      .query("discountCodes")
      .withIndex("by_tenant_code", (q) => q.eq("tenantId", user.tenantId).eq("code", wanted))
      .unique();
    const now = Date.now();
    const problem = codeProblem(code, now);
    if (problem !== null || code === null) return { valid: false as const, reason: problem ?? ("NOT_FOUND" as const) };

    await dropClaims(ctx, user._id);
    await ctx.db.insert("discountClaims", { userId: user._id, discountCodeId: code._id, createdAt: now, expiresAt: now + CLAIM_TTL_MS });
    return { valid: true as const, code: code.code, kind: code.kind, value: code.value, currency: code.currency ?? null };
  },
});

/** Forget the claimed code (the customer removed it). */
export const clear = userMutation({
  args: {},
  handler: async (ctx) => {
    await dropClaims(ctx, ctx.user._id);
    return { ok: true };
  },
});

/** The code currently applied to the caller's quotes, if any. */
export const mine = userQuery({
  args: {},
  handler: async (ctx) => {
    const code = await claimedCode(ctx, ctx.user._id, Date.now());
    return code === null ? null : { code: code.code, kind: code.kind, value: code.value, currency: code.currency ?? null };
  },
});
