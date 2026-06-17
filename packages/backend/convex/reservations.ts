/**
 * Reservation read API. `priceQuote` is the live, authoritative price preview
 * for the booking funnel — it routes through the pure `computeQuote` engine
 * (lib/pricing.ts) so the funnel, checkout and Admin all agree to the cent.
 *
 * Writes (create/confirm/cancel/return) land in Phase 2 behind auth + the active
 * payment provider, and must go through lib/reservationStateMachine.ts.
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { computeQuote, computeCancellationSettlement } from "./lib/pricing";
import { applyPct } from "./lib/money";
import { applyRule, DEFAULT_FEE_CONFIG } from "./lib/fees";
import { assertTransition } from "./lib/reservationStateMachine";
import { providerContext } from "./payments";
import { runPaymentOp } from "./lib/paymentAdapter";
import { notify } from "./lib/notify";
import { requireActor } from "./lib/adminAuth";
import { PERMISSIONS } from "./lib/rbac";
import { decrementSpotCapacity, restoreSpotCapacity } from "./lib/inventory";

const DEFAULT_WAIVER_MINOR = 1000;

/** Resolve selected add-ons → validated ids + total charge (tenant-scoped, active,
 *  within any seasonal window, and valid for the tier level). */
async function resolveAddOns(
  ctx: any,
  tenantId: Id<"tenants">,
  tierLevel: number | undefined,
  addOnIds: Id<"addOns">[] | undefined,
): Promise<{ ids: Id<"addOns">[]; minor: number }> {
  if (!addOnIds || addOnIds.length === 0) return { ids: [], minor: 0 };
  const now = Date.now();
  const ids: Id<"addOns">[] = [];
  let minor = 0;
  for (const id of addOnIds) {
    const a = await ctx.db.get(id);
    if (!a || a.tenantId !== tenantId || !a.active) continue;
    if (a.availableFrom != null && a.availableFrom > now) continue;
    if (a.availableUntil != null && a.availableUntil < now) continue;
    if (a.tierLevels && a.tierLevels.length > 0 && tierLevel != null && !a.tierLevels.includes(tierLevel)) continue;
    ids.push(id);
    minor += a.priceMinor;
  }
  return { ids, minor };
}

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
    fulfillmentMode: v.optional(v.union(v.literal("spot_pickup"), v.literal("delivery"), v.literal("locker"))),
    addOnIds: v.optional(v.array(v.id("addOns"))),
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

    const feeCfg = { ...DEFAULT_FEE_CONFIG, ...(tenant?.feeConfig ?? {}) };
    const quoteInput = {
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
    };
    const deliveryFeeMinor =
      args.fulfillmentMode === "delivery"
        ? applyRule(feeCfg.customerDeliveryFee ?? { kind: "fixed", value: 0 }, computeQuote(quoteInput).rentalMinor)
        : 0;
    const addOns = await resolveAddOns(ctx, tier.tenantId, tier.level, args.addOnIds);
    const quote = computeQuote({ ...quoteInput, deliveryFeeMinor, addOnsMinor: addOns.minor });

    return {
      ...quote,
      currency,
      appliedCode,
      appliedAddOnIds: addOns.ids,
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

/**
 * Create a reservation + take payment through the tenant's **active** provider
 * (Phase 2 groundfloor). The provider + its keys come from `paymentConfig` /
 * `integrations` (never hard-coded). With no live key configured this records a
 * clearly-labelled **test charge** (ledger entries) so the whole loop is usable
 * in a sandbox; a live action swaps in the real provider call once keys exist.
 */
export const createReservation = mutation({
  args: {
    userId: v.id("users"),
    tierId: v.id("tiers"),
    startAt: v.number(),
    endAt: v.number(),
    quantity: v.optional(v.number()),
    fulfillmentMode: v.union(v.literal("spot_pickup"), v.literal("delivery"), v.literal("locker")),
    spotId: v.optional(v.id("spots")),
    deliveryAddressId: v.optional(v.id("addresses")),
    waiver: v.optional(v.boolean()),
    discountCode: v.optional(v.string()),
    applyCredit: v.optional(v.boolean()),
    // Customer choice (E12): where to collect (handler), where to return (home
    // city + intake point) and a preferred delivery driver.
    handlerSpotId: v.optional(v.id("spots")),
    returnRegionId: v.optional(v.id("serviceRegions")),
    returnSpotId: v.optional(v.id("spots")),
    deliveryDriverId: v.optional(v.id("users")),
    addOnIds: v.optional(v.array(v.id("addOns"))),
  },
  handler: async (ctx, args) => {
    const tier = await ctx.db.get(args.tierId);
    if (!tier) throw new ConvexError({ code: "TIER_NOT_FOUND" });
    const tenant = await ctx.db.get(tier.tenantId);
    const quantity = Math.max(1, Math.floor(args.quantity ?? 1));

    // Region + currency + spot discount.
    let regionId = null as Id<"serviceRegions"> | null;
    let currency = tenant?.defaultCurrency ?? "EUR";
    let discountPct: number | undefined;
    if (args.spotId) {
      const spot = await ctx.db.get(args.spotId);
      if (spot) {
        regionId = spot.serviceRegionId;
        discountPct = spot.discountPct ?? undefined;
        const region = await ctx.db.get(spot.serviceRegionId);
        if (region) currency = region.currency;
      }
    }
    if (!regionId) {
      const region = await ctx.db
        .query("serviceRegions")
        .withIndex("by_tenant_active", (q) => q.eq("tenantId", tier.tenantId).eq("active", true))
        .first();
      if (!region) throw new ConvexError({ code: "NO_ACTIVE_REGION" });
      regionId = region._id;
      currency = region.currency;
    }

    // Discount code (validate + redeem).
    let extraDiscountMinor = 0;
    let codeDoc = null;
    if (args.discountCode && tenant?.paymentConfig.discountCodesEnabled) {
      codeDoc = await ctx.db
        .query("discountCodes")
        .withIndex("by_tenant_code", (q) => q.eq("tenantId", tier.tenantId).eq("code", args.discountCode!))
        .unique();
      const usable =
        codeDoc &&
        codeDoc.active &&
        (codeDoc.expiresAt == null || codeDoc.expiresAt > Date.now()) &&
        (codeDoc.maxRedemptions == null || codeDoc.redeemedCount < codeDoc.maxRedemptions);
      if (!usable) codeDoc = null;
    }

    const user = await ctx.db.get(args.userId);
    let walletCreditMinor = 0;
    if (args.applyCredit && user) walletCreditMinor = user.walletCreditMinor;

    const waiverPriceMinor = Number((tenant?.verticalConfig?.waiverPriceMinor as number | undefined) ?? 1000);
    if (codeDoc) {
      const rentalForCode = computeQuote({ dailyPriceMinor: tier.dailyPriceMinor, depositMinor: tier.depositMinor, startAt: args.startAt, endAt: args.endAt, quantity }).rentalMinor;
      extraDiscountMinor = codeDoc.kind === "percent" ? applyPct(rentalForCode, codeDoc.value) : codeDoc.value;
    }

    const feeCfg = { ...DEFAULT_FEE_CONFIG, ...(tenant?.feeConfig ?? {}) };
    const quoteInput = {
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
    };
    const deliveryFeeMinor =
      args.fulfillmentMode === "delivery"
        ? applyRule(feeCfg.customerDeliveryFee ?? { kind: "fixed", value: 0 }, computeQuote(quoteInput).rentalMinor)
        : 0;
    const addOns = await resolveAddOns(ctx, tier.tenantId, tier.level, args.addOnIds);
    const q = computeQuote({ ...quoteInput, deliveryFeeMinor, addOnsMinor: addOns.minor });

    const now = Date.now();
    const qr = `RES-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    // Route the charge + deposit hold through the tenant's ACTIVE provider. With
    // no live key these run in labelled test mode (keys never block the flow).
    const pctx = tenant
      ? await providerContext(ctx, tenant)
      : { provider: "lemonsqueezy" as const, live: false, mode: "test" as const, merchantOfRecord: true };
    const provider = pctx.provider;
    const charge = runPaymentOp({ provider, op: "charge", live: pctx.live, idempotencyKey: qr });
    const hold = runPaymentOp({ provider, op: "hold_deposit", live: pctx.live, idempotencyKey: qr });

    // Customer choices (E12): the handover spot is the chosen handler; persist the
    // home-city return region + intake point and any preferred delivery driver so
    // the multi-party economy + settlement (payouts.ts) can pay the right parties.
    const handlerSpotId = args.handlerSpotId ?? (args.fulfillmentMode === "spot_pickup" ? args.spotId : undefined);
    let handlerUserId: Id<"users"> | undefined;
    if (handlerSpotId) {
      const hs = await ctx.db.get(handlerSpotId);
      handlerUserId = hs?.ownerUserId ?? undefined;
    }
    let returnerUserId: Id<"users"> | undefined;
    if (args.returnSpotId) {
      const rs = await ctx.db.get(args.returnSpotId);
      returnerUserId = rs?.ownerUserId ?? undefined;
    }

    // Stock allocation: guarded decrement of the spot's tier capacity (concurrency-safe;
    // throws NO_CAPACITY before anything is created if the tier is tracked + sold out).
    if (args.fulfillmentMode === "spot_pickup" && args.spotId) {
      await decrementSpotCapacity(ctx, args.spotId, args.tierId, quantity);
    }

    // pending_payment → confirmed once the (test) charge succeeds.
    assertTransition("pending_payment", "confirmed");
    const reservationId = await ctx.db.insert("reservations", {
      tenantId: tier.tenantId,
      userId: args.userId,
      tierId: args.tierId,
      serviceRegionId: regionId,
      fulfillmentMode: args.fulfillmentMode,
      spotId: args.spotId,
      deliveryAddressId: args.deliveryAddressId,
      handlerSpotId,
      handlerUserId,
      returnRegionId: args.returnRegionId,
      returnSpotId: args.returnSpotId,
      returnerUserId,
      deliveryDriverId: args.deliveryDriverId,
      startAt: args.startAt,
      endAt: args.endAt,
      variationSelections: [],
      quantity,
      rentalMinor: q.rentalMinor,
      depositMinor: q.depositMinor,
      waiverMinor: q.waiverMinor,
      deliveryFeeMinor: q.deliveryFeeMinor,
      addOnIds: addOns.ids,
      addOnsMinor: q.addOnsMinor,
      discountMinor: q.discountMinor,
      creditAppliedMinor: q.creditAppliedMinor,
      totalMinor: q.totalMinor,
      currency,
      status: "confirmed",
      qrCode: qr,
      paymentIntentId: `pi_${provider}_${qr}`,
      timeline: [
        { status: "pending_payment", at: now },
        { status: "confirmed", at: now + 1, note: pctx.mode === "live" ? "Payment authorised" : "Payment authorised (test mode)" },
      ],
      createdAt: now,
    });

    await ctx.db.insert("payments", { reservationId, type: "rental", provider, amountMinor: q.totalMinor, currency, providerRef: charge.providerRef, status: "succeeded", createdAt: now });
    await ctx.db.insert("payments", { reservationId, type: "deposit_hold", provider, amountMinor: q.depositMinor, currency, providerRef: hold.providerRef, status: "pending", createdAt: now });

    if (codeDoc) await ctx.db.patch(codeDoc._id, { redeemedCount: codeDoc.redeemedCount + 1 });
    if (user && q.creditAppliedMinor > 0) await ctx.db.patch(user._id, { walletCreditMinor: user.walletCreditMinor - q.creditAppliedMinor });

    const tierName = tier.name;
    await notify(ctx, {
      userId: args.userId,
      type: "reservation_confirmed",
      title: "Reservation confirmed",
      body: `Your ${tierName} kit is booked${qr ? ` (${qr})` : ""}.`,
      data: { reservationId },
    });

    return { reservationId, totalMinor: q.totalMinor, depositMinor: q.depositMinor, currency, provider, testMode: pctx.mode === "test", mode: pctx.mode };
  },
});

/** Live tracking for a reservation: status, the assigned agent/driver's last
 *  location, destination, and party names. Powers the customer Track screen and
 *  updates in real time via Convex subscriptions (E12 / §13.3 loop). */
/**
 * Cancel a reservation (the owner, or staff with reservations:write). Only legal
 * from pre-dispense states (enforced by the state machine). The customer keeps
 * paying only for the **days consumed up to now** (rental, discount pro-rated);
 * Kit Protection and the deposit hold are refunded/released, wallet credit on the
 * waived days is restored, and spot stock is freed. Money math lives in the pure
 * `computeCancellationSettlement` (lib/pricing.ts); cash moves through the
 * tenant's active provider (test-mode safe with no live key).
 */
export const cancel = mutation({
  args: { actorUserId: v.id("users"), reservationId: v.id("reservations") },
  handler: async (ctx, { actorUserId, reservationId }) => {
    const r = await ctx.db.get(reservationId);
    if (!r) throw new ConvexError({ code: "RESERVATION_NOT_FOUND" });
    if (r.userId !== actorUserId) await requireActor(ctx, actorUserId, PERMISSIONS.RESERVATIONS_WRITE);
    const next = assertTransition(r.status, "cancelled"); // throws if not cancellable
    const now = Date.now();

    const tier = await ctx.db.get(r.tierId);
    const settlement = computeCancellationSettlement({
      dailyPriceMinor: tier?.dailyPriceMinor ?? 0,
      quantity: r.quantity,
      startAt: r.startAt,
      endAt: r.endAt,
      cancelAt: now,
      rentalMinor: r.rentalMinor,
      discountMinor: r.discountMinor,
      waiverMinor: r.waiverMinor,
      creditAppliedMinor: r.creditAppliedMinor,
      totalMinor: r.totalMinor,
      depositMinor: r.depositMinor,
    });

    await ctx.db.patch(reservationId, {
      status: next,
      timeline: [
        ...r.timeline,
        {
          status: next,
          at: now,
          byUserId: actorUserId,
          note:
            settlement.chargeableDays > 0
              ? `Cancelled — charged ${settlement.chargeableDays}/${settlement.fullDays} day(s); refunded ${settlement.cashRefundMinor} ${r.currency} minor`
              : "Cancelled — full refund",
        },
      ],
    });

    if (r.fulfillmentMode === "spot_pickup" && r.spotId) {
      await restoreSpotCapacity(ctx, r.spotId, r.tierId, r.quantity);
    }

    // Money movement through the tenant's ACTIVE provider (labelled test mode with no live key).
    const tenant = await ctx.db.get(r.tenantId);
    const pctx = tenant
      ? await providerContext(ctx, tenant)
      : { provider: "lemonsqueezy" as const, live: false, mode: "test" as const, merchantOfRecord: true };
    const provider = pctx.provider;
    const key = r.qrCode ?? reservationId;

    // Refund the unused rental days + Kit Protection to the card.
    if (settlement.cashRefundMinor > 0) {
      const refund = runPaymentOp({ provider, op: "refund", live: pctx.live, idempotencyKey: key });
      await ctx.db.insert("payments", {
        reservationId,
        type: "refund",
        provider,
        amountMinor: settlement.cashRefundMinor,
        currency: r.currency,
        providerRef: refund.providerRef,
        status: "succeeded",
        createdAt: now,
      });
    }

    // Release the deposit hold if one is still outstanding.
    const pays = await ctx.db
      .query("payments")
      .withIndex("by_reservation", (q) => q.eq("reservationId", reservationId))
      .collect();
    const hasOutstandingHold =
      pays.some((p) => p.type === "deposit_hold") &&
      !pays.some((p) => p.type === "deposit_release" || p.type === "deposit_capture");
    if (hasOutstandingHold && settlement.depositReleaseMinor > 0) {
      const rel = runPaymentOp({ provider, op: "release_deposit", live: pctx.live, idempotencyKey: key });
      await ctx.db.insert("payments", {
        reservationId,
        type: "deposit_release",
        provider,
        amountMinor: settlement.depositReleaseMinor,
        currency: r.currency,
        providerRef: rel.providerRef,
        status: "released",
        createdAt: now,
      });
    }

    // Restore wallet credit applied to the now-waived days.
    if (settlement.creditRestoredMinor > 0) {
      const u = await ctx.db.get(r.userId);
      if (u) await ctx.db.patch(u._id, { walletCreditMinor: u.walletCreditMinor + settlement.creditRestoredMinor });
    }

    await notify(ctx, {
      userId: r.userId,
      type: "reservation_cancelled",
      title: "Reservation cancelled",
      body:
        settlement.chargeableDays > 0
          ? `Cancelled. You were charged for ${settlement.chargeableDays} day(s); the remaining days and your deposit were refunded.`
          : "Cancelled and fully refunded, including your deposit.",
      data: { reservationId },
    });

    return {
      ok: true,
      chargeableDays: settlement.chargeableDays,
      fullDays: settlement.fullDays,
      retainedChargeMinor: settlement.retainedChargeMinor,
      cashRefundMinor: settlement.cashRefundMinor,
      depositReleaseMinor: settlement.depositReleaseMinor,
      creditRestoredMinor: settlement.creditRestoredMinor,
      currency: r.currency,
    };
  },
});

/**
 * Customer tip to the delivery driver (E11 gig model). Charged through the tenant's
 * active provider (test-mode safe), recorded in the payments ledger, and paid
 * straight to the driver as a `tip` payout. Accumulates on the reservation and
 * flows into the driver's earnings.
 */
export const tipDriver = mutation({
  args: { userId: v.id("users"), reservationId: v.id("reservations"), amountMinor: v.number() },
  handler: async (ctx, { userId, reservationId, amountMinor }) => {
    const r = await ctx.db.get(reservationId);
    if (!r) throw new ConvexError({ code: "RESERVATION_NOT_FOUND" });
    if (r.userId !== userId) throw new ConvexError({ code: "FORBIDDEN" });
    const driverId = r.deliveryDriverId;
    if (!driverId) throw new ConvexError({ code: "NO_DRIVER_TO_TIP" });
    const amt = Math.max(0, Math.round(amountMinor));
    if (amt === 0) return { ok: true, tipMinor: r.tipMinor ?? 0 };

    const now = Date.now();
    const tenant = await ctx.db.get(r.tenantId);
    const pctx = tenant
      ? await providerContext(ctx, tenant)
      : { provider: "lemonsqueezy" as const, live: false, mode: "test" as const, merchantOfRecord: true };
    const charge = runPaymentOp({
      provider: pctx.provider,
      op: "charge",
      live: pctx.live,
      idempotencyKey: `${r.qrCode ?? reservationId}-tip-${now}`,
    });
    await ctx.db.insert("payments", {
      reservationId,
      type: "tip",
      provider: pctx.provider,
      amountMinor: amt,
      currency: r.currency,
      providerRef: charge.providerRef,
      status: "succeeded",
      createdAt: now,
    });
    await ctx.db.insert("payouts", {
      tenantId: r.tenantId,
      reservationId,
      payeeUserId: driverId,
      payeeRole: "tip",
      amountMinor: amt,
      currency: r.currency,
      status: "paid",
      createdAt: now,
    });
    const tipMinor = (r.tipMinor ?? 0) + amt;
    await ctx.db.patch(reservationId, { tipMinor });
    await notify(ctx, {
      userId: driverId,
      type: "tip_received",
      title: "You received a tip",
      body: "A customer added a tip for your delivery. Nice work!",
      data: { reservationId },
    });
    return { ok: true, tipMinor };
  },
});

export const tracking = query({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, { reservationId }) => {
    const r = await ctx.db.get(reservationId);
    if (!r) throw new ConvexError({ code: "RESERVATION_NOT_FOUND" });
    const tier = await ctx.db.get(r.tierId);
    const region = await ctx.db.get(r.serviceRegionId);
    const spot = r.spotId ? await ctx.db.get(r.spotId) : null;
    const address = r.deliveryAddressId ? await ctx.db.get(r.deliveryAddressId) : null;
    const mover = r.deliveryDriverId
      ? await ctx.db.get(r.deliveryDriverId)
      : r.agentId
        ? await ctx.db.get(r.agentId)
        : null;
    const loc = await ctx.db
      .query("agentLocations")
      .withIndex("by_reservation", (q) => q.eq("reservationId", reservationId))
      .unique();
    const destination = r.fulfillmentMode === "delivery" ? address?.geo ?? null : spot?.geo ?? null;

    // Multi-party journey (E10/E12) — surfaced to the customer so they can see the
    // full path: collect (handler) → deliver/return → service.
    const handlerSpot = r.handlerSpotId ? await ctx.db.get(r.handlerSpotId) : spot;
    const returnSpot = r.returnSpotId ? await ctx.db.get(r.returnSpotId) : null;
    const returnRegion = r.returnRegionId ? await ctx.db.get(r.returnRegionId) : null;
    const driver = r.deliveryDriverId ? await ctx.db.get(r.deliveryDriverId) : null;
    let servicerName: string | null = null;
    if (r.serviceJobId) {
      const job = await ctx.db.get(r.serviceJobId);
      if (job?.servicerUserId) servicerName = (await ctx.db.get(job.servicerUserId))?.name ?? null;
    }

    // Deposit state from the payments ledger (E5).
    const pays = await ctx.db
      .query("payments")
      .withIndex("by_reservation", (q) => q.eq("reservationId", reservationId))
      .collect();
    const depositState = pays.some((p) => p.type === "deposit_capture")
      ? "captured"
      : pays.some((p) => p.type === "deposit_release")
        ? "released"
        : pays.some((p) => p.type === "deposit_hold")
          ? "held"
          : "none";

    return {
      _id: r._id,
      status: r.status,
      fulfillmentMode: r.fulfillmentMode,
      currency: r.currency,
      tierName: tier?.name ?? "Rescue kit",
      regionName: region?.name ?? null,
      regionCenter: region?.centerGeo ?? null,
      spotName: spot?.name ?? null,
      addressFormatted: address?.formatted ?? null,
      destination,
      moverName: mover?.name ?? null,
      moverId: mover?._id ?? null,
      spotId: r.spotId ?? null,
      moverKind: r.deliveryDriverId ? "driver" : r.agentId ? "agent" : null,
      moverLocation: loc ? { geo: loc.geo, heading: loc.heading ?? null, updatedAt: loc.updatedAt } : null,
      journey: {
        handoverName: handlerSpot?.name ?? null,
        deliveryDriverName: driver?.name ?? null,
        returnPointName: returnSpot?.name ?? null,
        returnRegionName: returnRegion?.name ?? null,
        servicerName,
        crossCity: !!(returnRegion && r.serviceRegionId !== r.returnRegionId),
      },
      deposit: { minor: r.depositMinor, currency: r.currency, state: depositState },
      timeline: r.timeline,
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
