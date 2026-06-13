/**
 * Reservation read API. `priceQuote` is the live, authoritative price preview
 * for the booking funnel — it routes through the pure `computeQuote` engine
 * (lib/pricing.ts) so the funnel, checkout and Admin all agree to the cent.
 *
 * Writes (create/confirm/cancel/return) land in Phase 2 behind auth + the active
 * payment provider, and must go through lib/reservationStateMachine.ts.
 */
import { ConvexError, v } from "convex/values";
import { query } from "./_generated/server";
import { computeQuote } from "./lib/pricing";
import { applyPct } from "./lib/money";

const DEFAULT_WAIVER_MINOR = 1000;

export const priceQuote = query({
  args: {
    tierId: v.id("tiers"),
    startAt: v.number(),
    endAt: v.number(),
    quantity: v.optional(v.number()),
    spotId: v.optional(v.id("spots")),
    waiver: v.optional(v.boolean()),
    discountCode: v.optional(v.string()),
    applyCredit: v.optional(v.boolean()),
    userId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const tier = await ctx.db.get(args.tierId);
    if (!tier) throw new ConvexError({ code: "TIER_NOT_FOUND", tierId: args.tierId });
    const tenant = await ctx.db.get(tier.tenantId);

    // Currency follows the region (Lisbon EUR / London GBP); fall back to tenant default.
    let currency = tenant?.defaultCurrency ?? "EUR";
    let discountPct: number | undefined;
    if (args.spotId) {
      const spot = await ctx.db.get(args.spotId);
      if (spot) {
        discountPct = spot.discountPct ?? undefined;
        const region = await ctx.db.get(spot.serviceRegionId);
        if (region) currency = region.currency;
      }
    }

    // Quantity-aware rental, before any code discount, for percent-code maths.
    const quantity = Math.max(1, Math.floor(args.quantity ?? 1));

    // Discount code (validated; redemption happens at checkout in Phase 2).
    let extraDiscountMinor = 0;
    let appliedCode:
      | { code: string; kind: "percent" | "fixed"; value: number }
      | null = null;
    if (args.discountCode && tenant?.paymentConfig.discountCodesEnabled) {
      const code = await ctx.db
        .query("discountCodes")
        .withIndex("by_tenant_code", (q) =>
          q.eq("tenantId", tier.tenantId).eq("code", args.discountCode!),
        )
        .unique();
      const usable =
        code &&
        code.active &&
        (code.expiresAt == null || code.expiresAt > Date.now()) &&
        (code.maxRedemptions == null || code.redeemedCount < code.maxRedemptions);
      if (usable) {
        const rentalForCode = computeQuote({
          dailyPriceMinor: tier.dailyPriceMinor,
          depositMinor: tier.depositMinor,
          startAt: args.startAt,
          endAt: args.endAt,
          quantity,
        }).rentalMinor;
        extraDiscountMinor =
          code!.kind === "percent" ? applyPct(rentalForCode, code!.value) : code!.value;
        appliedCode = { code: code!.code, kind: code!.kind, value: code!.value };
      }
    }

    // Wallet credit (only when an authenticated user opts in).
    let walletCreditMinor = 0;
    if (args.applyCredit && args.userId) {
      const u = await ctx.db.get(args.userId);
      if (u) walletCreditMinor = u.walletCreditMinor;
    }

    const waiverPriceMinor = Number(
      (tenant?.verticalConfig?.waiverPriceMinor as number | undefined) ?? DEFAULT_WAIVER_MINOR,
    );

    const quote = computeQuote({
      dailyPriceMinor: tier.dailyPriceMinor,
      depositMinor: tier.depositMinor,
      startAt: args.startAt,
      endAt: args.endAt,
      quantity,
      discountPct,
      waiver: args.waiver,
      waiverPriceMinor,
      extraDiscountMinor,
      walletCreditMinor,
    });

    return {
      ...quote,
      currency,
      appliedCode,
      tier: {
        _id: tier._id,
        level: tier.level,
        name: tier.name,
        dailyPriceMinor: tier.dailyPriceMinor,
        depositMinor: tier.depositMinor,
      },
    };
  },
});

/** Reservations for a user (Bookings tab). Auth-gated in Phase 2; explicit userId for now. */
export const listForUser = query({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const rows = await ctx.db
      .query("reservations")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .collect();
    const out = [];
    for (const r of rows) {
      const tier = await ctx.db.get(r.tierId);
      const region = await ctx.db.get(r.serviceRegionId);
      const spot = r.spotId ? await ctx.db.get(r.spotId) : null;
      out.push({
        _id: r._id,
        status: r.status,
        fulfillmentMode: r.fulfillmentMode,
        startAt: r.startAt,
        endAt: r.endAt,
        totalMinor: r.totalMinor,
        depositMinor: r.depositMinor,
        currency: r.currency,
        qrCode: r.qrCode ?? null,
        tierName: tier?.name ?? null,
        tierLevel: tier?.level ?? null,
        regionName: region?.name ?? null,
        spotName: spot?.name ?? null,
      });
    }
    return out;
  },
});
