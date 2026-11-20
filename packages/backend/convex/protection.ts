/**
 * Kit Protection claims (Addendum 1 §3.9) — a discretionary guarantee, not
 * insurance. A customer files against their own reservation (only if they bought
 * protection for it); staff holding payouts:manage approve or deny; an approved
 * claim is paid to the customer's wallet, capped by the tenant's plan.
 */
import { ConvexError, v } from "convex/values";
import { getInTenant, requireOwnReservation } from "./lib/access";
import { staffMutation, staffQuery, userMutation, userQuery } from "./lib/functions";
import { DEFAULT_PROTECTION_PLAN, resolveClaimPayout } from "./lib/protection";
import { PERMISSIONS } from "./lib/rbac";
import { firstName } from "./lib/access";
import { boundedList, minorAmount } from "./lib/validators";

export const fileClaim = userMutation({
  args: {
    reservationId: v.id("reservations"),
    type: v.union(v.literal("lost"), v.literal("stolen"), v.literal("damaged")),
    amountClaimedMinor: v.number(),
    evidencePhotoIds: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const r = await requireOwnReservation(ctx, ctx.user, args.reservationId);
    if (!r.protectionOptIn) {
      throw new ConvexError({ code: "NO_PROTECTION", message: "Kit Protection was not purchased for this reservation." });
    }
    if (r.status === "pending_payment" || r.status === "cancelled") throw new ConvexError({ code: "CLAIM_NOT_AVAILABLE" });
    const existing = await ctx.db
      .query("protectionClaims")
      .withIndex("by_reservation", (q) => q.eq("reservationId", r._id))
      .collect();
    if (existing.some((c) => c.status === "open")) throw new ConvexError({ code: "CLAIM_ALREADY_OPEN" });

    const claimId = await ctx.db.insert("protectionClaims", {
      tenantId: r.tenantId,
      reservationId: r._id,
      userId: r.userId,
      type: args.type,
      amountClaimedMinor: minorAmount(args.amountClaimedMinor, { field: "amountClaimedMinor", min: 1 }),
      evidencePhotoIds: boundedList(args.evidencePhotoIds ?? [], { field: "evidencePhotoIds", max: 10 }).map((id) => id.slice(0, 200)),
      status: "open",
      createdAt: Date.now(),
    });
    return { claimId };
  },
});

export const decideClaim = staffMutation({
  permission: PERMISSIONS.PAYOUTS_MANAGE,
  audit: "claim.decide",
  args: { claimId: v.id("protectionClaims"), approve: v.boolean() },
  handler: async (ctx, args) => {
    const claim = await getInTenant(ctx, ctx.user.tenantId, args.claimId);
    if (claim.status !== "open") throw new ConvexError({ code: "ALREADY_DECIDED", status: claim.status });

    // The cap is the tenant's plan (or the default) — never a number from the client.
    const plan = await ctx.db
      .query("protectionPlans")
      .withIndex("by_tenant", (q) => q.eq("tenantId", claim.tenantId))
      .first();
    const cap = plan?.coverageCapMinor ?? DEFAULT_PROTECTION_PLAN.coverageCapMinor;
    const payoutMinor = resolveClaimPayout(args.approve ? "approved" : "denied", claim.amountClaimedMinor, cap);
    const status = args.approve ? ("approved" as const) : ("denied" as const);

    await ctx.db.patch(claim._id, { status, payoutMinor, decidedByUserId: ctx.user._id, decidedAt: Date.now() });

    const reservation = await ctx.db.get(claim.reservationId);
    if (args.approve && payoutMinor > 0 && reservation !== null) {
      const customer = await ctx.db.get(claim.userId);
      if (customer !== null && customer.deletedAt === undefined) {
        await ctx.db.patch(customer._id, { walletCreditMinor: customer.walletCreditMinor + payoutMinor });
      }
      await ctx.db.insert("payments", {
        reservationId: claim.reservationId,
        type: "credit",
        provider: "wallet",
        amountMinor: payoutMinor,
        currency: reservation.currency,
        status: "succeeded",
        createdAt: Date.now(),
      });
    }
    await ctx.audit({
      entityType: "protectionClaims",
      entityId: claim._id,
      metadata: { status, payoutMinor, currency: reservation?.currency ?? null, reservationId: claim.reservationId },
    });
    return { ok: true, status, payoutMinor };
  },
});

/** The caller's own claims. */
export const myClaims = userQuery({
  args: {},
  handler: async (ctx) => {
    const claims = await ctx.db
      .query("protectionClaims")
      .withIndex("by_user", (q) => q.eq("userId", ctx.user._id))
      .order("desc")
      .take(100);
    return claims.map((c) => ({
      _id: c._id,
      reservationId: c.reservationId,
      type: c.type,
      status: c.status,
      amountClaimedMinor: c.amountClaimedMinor,
      payoutMinor: c.payoutMinor ?? null,
      createdAt: c.createdAt,
      decidedAt: c.decidedAt ?? null,
    }));
  },
});

/** All claims of the tenant (open first), enriched for the Admin console. */
export const listAll = staffQuery({
  permission: PERMISSIONS.PAYOUTS_MANAGE,
  args: { status: v.optional(v.union(v.literal("open"), v.literal("approved"), v.literal("denied"))) },
  handler: async (ctx, { status }) => {
    const claims = (
      await ctx.db
        .query("protectionClaims")
        .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId))
        .order("desc")
        .take(500)
    ).filter((c) => status === undefined || c.status === status);
    const out = [];
    for (const c of claims) {
      const customer = await ctx.db.get(c.userId);
      const r = await ctx.db.get(c.reservationId);
      const tier = r !== null ? await ctx.db.get(r.tierId) : null;
      out.push({
        _id: c._id,
        reservationId: c.reservationId,
        type: c.type,
        status: c.status,
        amountClaimedMinor: c.amountClaimedMinor,
        payoutMinor: c.payoutMinor ?? null,
        currency: r?.currency ?? "EUR",
        customerName: firstName(customer, "Traveller"),
        tierName: tier?.name ?? "Rescue kit",
        evidenceCount: c.evidencePhotoIds.length,
        createdAt: c.createdAt,
      });
    }
    return out;
  },
});
