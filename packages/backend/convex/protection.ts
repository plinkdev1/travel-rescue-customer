/**
 * Kit Protection claims (Addendum 1 §3.9) — file + adjudicate a discretionary
 * guarantee claim. A customer files against their own reservation (only if they
 * opted into protection); staff (payouts:manage) approve/deny; an approved claim
 * pays out to the customer's wallet, capped at the plan's coverage. Not insurance.
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireActor } from "./lib/adminAuth";
import { PERMISSIONS } from "./lib/rbac";
import { resolveClaimPayout, DEFAULT_PROTECTION_PLAN } from "./lib/protection";

export const fileClaim = mutation({
  args: {
    actorUserId: v.id("users"),
    reservationId: v.id("reservations"),
    type: v.union(v.literal("lost"), v.literal("stolen"), v.literal("damaged")),
    amountClaimedMinor: v.number(),
    evidencePhotoIds: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const r = await ctx.db.get(args.reservationId);
    if (!r) throw new ConvexError({ code: "RESERVATION_NOT_FOUND" });
    if (r.userId !== args.actorUserId) throw new ConvexError({ code: "NOT_YOUR_RESERVATION" });
    if (!r.protectionOptIn) throw new ConvexError({ code: "NO_PROTECTION", message: "Kit Protection was not purchased for this reservation." });

    const claimId = await ctx.db.insert("protectionClaims", {
      tenantId: r.tenantId,
      reservationId: r._id,
      userId: r.userId,
      type: args.type,
      amountClaimedMinor: Math.max(0, Math.round(args.amountClaimedMinor)),
      evidencePhotoIds: args.evidencePhotoIds ?? [],
      status: "open",
      createdAt: Date.now(),
    });
    return { claimId };
  },
});

export const decideClaim = mutation({
  args: { actorUserId: v.id("users"), claimId: v.id("protectionClaims"), approve: v.boolean(), coverageCapMinor: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.PAYOUTS_MANAGE);
    const claim = await ctx.db.get(args.claimId);
    if (!claim) throw new ConvexError({ code: "CLAIM_NOT_FOUND" });
    if (claim.status !== "open") throw new ConvexError({ code: "ALREADY_DECIDED", status: claim.status });

    // Cap: explicit arg → tenant plan → default. Discretionary guarantee, not insurance.
    const plan = await ctx.db.query("protectionPlans").withIndex("by_tenant", (q) => q.eq("tenantId", claim.tenantId)).first();
    const cap = args.coverageCapMinor ?? plan?.coverageCapMinor ?? DEFAULT_PROTECTION_PLAN.coverageCapMinor;
    const payoutMinor = resolveClaimPayout(args.approve ? "approved" : "denied", claim.amountClaimedMinor, cap);

    await ctx.db.patch(claim._id, {
      status: args.approve ? "approved" : "denied",
      payoutMinor,
      decidedByUserId: actor._id,
      decidedAt: Date.now(),
    });

    if (args.approve && payoutMinor > 0) {
      const r = await ctx.db.get(claim.reservationId);
      const user = await ctx.db.get(claim.userId);
      if (user) await ctx.db.patch(user._id, { walletCreditMinor: user.walletCreditMinor + payoutMinor });
      await ctx.db.insert("payments", {
        reservationId: claim.reservationId,
        type: "credit",
        provider: "wallet",
        amountMinor: payoutMinor,
        currency: r?.currency ?? "EUR",
        status: "succeeded",
        createdAt: Date.now(),
      });
    }
    return { ok: true, status: args.approve ? "approved" : "denied", payoutMinor };
  },
});

export const myClaims = query({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) =>
    ctx.db.query("protectionClaims").withIndex("by_user", (q) => q.eq("userId", userId)).collect(),
});

export const listOpen = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, { actorUserId }) => {
    const actor = await requireActor(ctx, actorUserId, PERMISSIONS.PAYOUTS_MANAGE);
    return ctx.db
      .query("protectionClaims")
      .withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId))
      .filter((q) => q.eq(q.field("status"), "open"))
      .collect();
  },
});

/** All claims for the tenant (open + decided), enriched for the Admin console. */
export const listAll = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, { actorUserId }) => {
    const actor = await requireActor(ctx, actorUserId, PERMISSIONS.PAYOUTS_MANAGE);
    const claims = await ctx.db
      .query("protectionClaims")
      .withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId))
      .collect();
    claims.sort((a, b) => b.createdAt - a.createdAt);
    const out = [];
    for (const c of claims) {
      const user = await ctx.db.get(c.userId);
      const r = await ctx.db.get(c.reservationId);
      const tier = r ? await ctx.db.get(r.tierId) : null;
      out.push({
        _id: c._id,
        type: c.type,
        status: c.status,
        amountClaimedMinor: c.amountClaimedMinor,
        payoutMinor: c.payoutMinor ?? null,
        currency: r?.currency ?? "EUR",
        customerName: user?.name ?? "Traveller",
        tierName: tier?.name ?? "Rescue kit",
        evidenceCount: c.evidencePhotoIds.length,
        createdAt: c.createdAt,
      });
    }
    return out;
  },
});
