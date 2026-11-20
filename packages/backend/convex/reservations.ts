/**
 * Reservations — the customer's side: quote, book, cancel, tip, track, list.
 *
 * The customer is always the signed-in caller, and the tenant is the caller's
 * tenant; neither is taken from an argument. Everything a booking refers to (the
 * tier, the spot, the return point, the address, the driver, the add-ons) must
 * belong to that tenant, and the address must be the caller's own.
 *
 * `priceQuote` and `createReservation` price through the same function
 * (`quoteFor`), which routes through the pure engine in lib/pricing.ts — so what
 * is shown is exactly what is charged.
 */
import { ConvexError, v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { regionCovering } from "./addresses";
import { claimedCode, normalizeCode, redeemClaim } from "./discounts";
import { displayName, getInTenant, notFound, requireOwnReservation, requireReservation } from "./lib/access";
import { applyRule, DEFAULT_FEE_CONFIG } from "./lib/fees";
import { userMutation, userQuery, viewerQuery, writeAudit } from "./lib/functions";
import { decrementSpotCapacity, restoreSpotCapacity } from "./lib/inventory";
import { applyPct } from "./lib/money";
import { notify } from "./lib/notify";
import { runPaymentOp } from "./lib/paymentAdapter";
import { computeCancellationSettlement, computeQuote } from "./lib/pricing";
import { randomCode } from "./lib/random";
import { enforceRateLimit } from "./lib/rateLimits";
import { PERMISSIONS } from "./lib/rbac";
import { assertTransition } from "./lib/reservationStateMachine";
import { userCan } from "./lib/session";
import { boundedList, boundedText, count, minorAmount, optionalText, pageSize, timestamp } from "./lib/validators";
import { providerContext } from "./payments";

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_WAIVER_MINOR = 1000;
const MAX_QUANTITY = 10;
const MAX_RENTAL_MS = 90 * DAY_MS;
const MAX_TIP_MINOR = 50_000;

const fulfillmentModeArg = v.union(v.literal("spot_pickup"), v.literal("delivery"), v.literal("locker"));

const quoteArgs = {
  tierId: v.id("tiers"),
  startAt: v.number(),
  endAt: v.number(),
  quantity: v.optional(v.number()),
  spotId: v.optional(v.id("spots")),
  waiver: v.optional(v.boolean()),
  /** Applied only if the caller has claimed this code (discounts.claim). */
  discountCode: v.optional(v.string()),
  applyCredit: v.optional(v.boolean()),
  fulfillmentMode: v.optional(fulfillmentModeArg),
  addOnIds: v.optional(v.array(v.id("addOns"))),
  /** For a delivery: where to. It must be the caller's own, and inside a served area. */
  deliveryAddressId: v.optional(v.id("addresses")),
};

type QuoteArgs = {
  tierId: Id<"tiers">;
  startAt: number;
  endAt: number;
  quantity?: number;
  spotId?: Id<"spots">;
  waiver?: boolean;
  discountCode?: string;
  applyCredit?: boolean;
  fulfillmentMode?: "spot_pickup" | "delivery" | "locker";
  addOnIds?: Id<"addOns">[];
  deliveryAddressId?: Id<"addresses">;
};

/** Selected add-ons that may be sold with this tier, in this currency, right now. */
async function resolveAddOns(
  ctx: QueryCtx,
  tier: Doc<"tiers">,
  currency: string,
  addOnIds: Id<"addOns">[] | undefined,
  now: number,
): Promise<{ ids: Id<"addOns">[]; minor: number }> {
  const ids: Id<"addOns">[] = [];
  let minor = 0;
  for (const id of boundedList([...new Set(addOnIds ?? [])], { field: "addOnIds", max: 20 })) {
    const addOn = await ctx.db.get(id);
    if (addOn === null || addOn.tenantId !== tier.tenantId || !addOn.active) continue;
    if (addOn.currency !== currency) continue; // never add amounts in different currencies
    if (addOn.availableFrom !== undefined && addOn.availableFrom > now) continue;
    if (addOn.availableUntil !== undefined && addOn.availableUntil < now) continue;
    if (addOn.tierLevels !== undefined && addOn.tierLevels.length > 0 && !addOn.tierLevels.includes(tier.level)) continue;
    ids.push(id);
    minor += addOn.priceMinor;
  }
  return { ids, minor };
}

/**
 * Price a booking. `viewer` is the signed-in caller or null; personal inputs
 * (wallet credit, a claimed discount code) apply only to a viewer of the tier's
 * own tenant.
 */
async function quoteFor(ctx: QueryCtx, viewer: Doc<"users"> | null, args: QuoteArgs, now: number) {
  const tier = await ctx.db.get(args.tierId);
  if (tier === null || !tier.active) throw new ConvexError({ code: "TIER_NOT_FOUND" });
  const tenant = await ctx.db.get(tier.tenantId);
  if (tenant === null || tenant.status !== "active") throw new ConvexError({ code: "TIER_NOT_FOUND" });
  const member = viewer !== null && viewer.tenantId === tier.tenantId ? viewer : null;

  const quantity = count(args.quantity ?? 1, { field: "quantity", min: 1, max: MAX_QUANTITY });
  const startAt = timestamp(args.startAt, { field: "startAt" });
  const endAt = timestamp(args.endAt, { field: "endAt", min: startAt, max: startAt + MAX_RENTAL_MS });

  // The spot decides the region, and the region decides the currency.
  let spot: Doc<"spots"> | null = null;
  let region: Doc<"serviceRegions"> | null = null;
  if (args.spotId !== undefined) {
    spot = await ctx.db.get(args.spotId);
    if (spot === null || spot.tenantId !== tier.tenantId || spot.status !== "active") {
      throw new ConvexError({ code: "SPOT_NOT_AVAILABLE" });
    }
    region = await ctx.db.get(spot.serviceRegionId);
  }
  // A delivery goes to an address, and the address decides the region: it has
  // to be the caller's own and inside an area this tenant serves.
  if (args.fulfillmentMode === "delivery" && args.deliveryAddressId !== undefined) {
    const address = await ctx.db.get(args.deliveryAddressId);
    if (address === null || member === null || address.userId !== member._id) notFound();
    const covering = await regionCovering(ctx, tier.tenantId, address.geo);
    if (covering === null || (spot !== null && spot.serviceRegionId !== covering._id)) {
      throw new ConvexError({ code: "ADDRESS_OUTSIDE_SERVICE_AREA" });
    }
    region = covering;
  }
  if (region === null) {
    region = await ctx.db
      .query("serviceRegions")
      .withIndex("by_tenant_active", (q) => q.eq("tenantId", tier.tenantId).eq("active", true))
      .first();
  }
  if (region === null || !region.active) throw new ConvexError({ code: "NO_ACTIVE_REGION" });
  const currency = region.currency;

  const base = { dailyPriceMinor: tier.dailyPriceMinor, depositMinor: tier.depositMinor, startAt, endAt, quantity };

  // A discount code applies only once the caller has claimed it, and a
  // fixed-amount code only in its own currency.
  let extraDiscountMinor = 0;
  let code: Doc<"discountCodes"> | null = null;
  if (args.discountCode !== undefined && member !== null && tenant.paymentConfig.discountCodesEnabled) {
    const claimed = await claimedCode(ctx, member._id, now);
    if (claimed !== null && claimed.tenantId === tier.tenantId && claimed.code === normalizeCode(args.discountCode)) {
      if (claimed.kind === "percent") {
        code = claimed;
        extraDiscountMinor = applyPct(computeQuote(base).rentalMinor, claimed.value);
      } else if ((claimed.currency ?? tenant.defaultCurrency) === currency) {
        code = claimed;
        extraDiscountMinor = claimed.value;
      }
    }
  }

  // Wallet credit is held in the tenant's default currency and is spent only there.
  const walletCreditMinor =
    args.applyCredit === true && member !== null && currency === tenant.defaultCurrency ? member.walletCreditMinor : 0;

  const waiverPriceMinor = Number((tenant.verticalConfig?.waiverPriceMinor as number | undefined) ?? DEFAULT_WAIVER_MINOR);
  const feeConfig = { ...DEFAULT_FEE_CONFIG, ...(tenant.feeConfig ?? {}) };
  const input = {
    ...base,
    discountPct: spot?.discountPct ?? undefined,
    waiver: args.waiver,
    waiverPriceMinor,
    extraDiscountMinor,
    walletCreditMinor,
  };
  const deliveryFeeMinor =
    args.fulfillmentMode === "delivery"
      ? applyRule(feeConfig.customerDeliveryFee ?? { kind: "fixed", value: 0 }, computeQuote(input).rentalMinor)
      : 0;
  const addOns = await resolveAddOns(ctx, tier, currency, args.addOnIds, now);
  const quote = computeQuote({ ...input, deliveryFeeMinor, addOnsMinor: addOns.minor });
  return { quote, tier, tenant, spot, region, currency, code, addOns, startAt, endAt, quantity };
}

/** The live price preview for the booking funnel. Works signed out. */
export const priceQuote = viewerQuery({
  args: quoteArgs,
  handler: async (ctx, args) => {
    const q = await quoteFor(ctx, ctx.viewer, args, Date.now());
    return {
      ...q.quote,
      currency: q.currency,
      appliedCode: q.code === null ? null : { code: q.code.code, kind: q.code.kind, value: q.code.value },
      appliedAddOnIds: q.addOns.ids,
      tier: {
        _id: q.tier._id,
        level: q.tier.level,
        name: q.tier.name,
        dailyPriceMinor: q.tier.dailyPriceMinor,
        depositMinor: q.tier.depositMinor,
      },
    };
  },
});

/**
 * Book. Takes payment through the tenant's single active provider (simulated
 * until workstream 3: with no live key this records a clearly-labelled test
 * charge so the whole loop is usable in a sandbox).
 *
 * `clientRequestId` makes a booking attempt repeatable: the app generates one id
 * per attempt, and sending it again returns the booking that attempt created.
 */
export const createReservation = userMutation({
  args: {
    ...quoteArgs,
    fulfillmentMode: fulfillmentModeArg,
    // Customer choice: where to collect, where to return (home city + intake
    // point) and a preferred delivery driver.
    handlerSpotId: v.optional(v.id("spots")),
    returnRegionId: v.optional(v.id("serviceRegions")),
    returnSpotId: v.optional(v.id("spots")),
    deliveryDriverId: v.optional(v.id("users")),
    notes: v.optional(v.string()),
    clientRequestId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = ctx.user;
    const now = Date.now();

    const clientRequestId =
      args.clientRequestId === undefined ? undefined : boundedText(args.clientRequestId, { field: "clientRequestId", min: 8, max: 64 });
    if (clientRequestId !== undefined) {
      const earlier = await ctx.db
        .query("reservations")
        .withIndex("by_user_request", (q) => q.eq("userId", user._id).eq("clientRequestId", clientRequestId))
        .first();
      if (earlier !== null) {
        const pays = await ctx.db.query("payments").withIndex("by_reservation", (q) => q.eq("reservationId", earlier._id)).first();
        return {
          reservationId: earlier._id,
          totalMinor: earlier.totalMinor,
          depositMinor: earlier.depositMinor,
          currency: earlier.currency,
          provider: pays?.provider ?? null,
          testMode: pays?.providerRef?.includes("_test_") ?? true,
          mode: pays?.providerRef?.includes("_test_") === false ? ("live" as const) : ("test" as const),
          repeated: true,
        };
      }
    }
    await enforceRateLimit(ctx, "booking", { userId: user._id });

    // Everything the booking refers to must be the caller's tenant's.
    const tier = await ctx.db.get(args.tierId);
    if (tier === null || tier.tenantId !== user.tenantId) throw new ConvexError({ code: "TIER_NOT_FOUND" });
    if (args.fulfillmentMode === "delivery" && args.deliveryAddressId === undefined) throw new ConvexError({ code: "ADDRESS_REQUIRED" });
    const q = await quoteFor(ctx, user, args, now);
    const { tenant, quote, currency } = q;
    if (!tenant.fulfillmentModes.includes(args.fulfillmentMode)) throw new ConvexError({ code: "FULFILMENT_MODE_UNAVAILABLE" });
    if (q.startAt < now - 2 * DAY_MS) throw new ConvexError({ code: "INVALID_INPUT", field: "startAt", reason: "IN_THE_PAST" });
    if (args.discountCode !== undefined && q.code === null) {
      // The code was valid when quoted and is not any more — never charge more than was shown.
      throw new ConvexError({ code: "DISCOUNT_NOT_APPLICABLE" });
    }

    // (A delivery's address was checked by the quote: the caller's own, in a served area.)
    if (args.fulfillmentMode !== "delivery" && q.spot === null) throw new ConvexError({ code: "SPOT_REQUIRED" });

    const handlerSpotId = args.handlerSpotId ?? (args.fulfillmentMode === "spot_pickup" ? args.spotId : undefined);
    const handlerSpot = handlerSpotId === undefined ? null : await getInTenant(ctx, user.tenantId, handlerSpotId);
    const returnSpot = args.returnSpotId === undefined ? null : await getInTenant(ctx, user.tenantId, args.returnSpotId);
    if (args.returnRegionId !== undefined) {
      const returnRegion = await getInTenant(ctx, user.tenantId, args.returnRegionId);
      if (!returnRegion.active) throw new ConvexError({ code: "NO_ACTIVE_REGION" });
    }
    if (args.deliveryDriverId !== undefined) {
      const driver = await ctx.db.get(args.deliveryDriverId);
      const available =
        driver !== null &&
        driver.tenantId === user.tenantId &&
        driver.roles.includes("driver") &&
        driver.providerProfile?.status === "active" &&
        driver.deletedAt === undefined &&
        driver.disabledAt === undefined;
      if (!available) notFound();
    }
    const notes = optionalText(args.notes, { field: "notes", max: 500, multiline: true });

    const qr = `RES-${randomCode(8)}`;
    // Route the charge + deposit hold through the tenant's ACTIVE provider. With
    // no live key these run in labelled test mode (keys never block the flow).
    const pctx = await providerContext(ctx, tenant);
    const provider = pctx.provider;
    const charge = runPaymentOp({ provider, op: "charge", live: pctx.live, idempotencyKey: qr });
    const hold = runPaymentOp({ provider, op: "hold_deposit", live: pctx.live, idempotencyKey: qr });

    // Stock allocation: guarded decrement of the spot's tier capacity (throws
    // NO_CAPACITY before anything is created if the tier is tracked + sold out).
    if (args.fulfillmentMode === "spot_pickup" && args.spotId !== undefined) {
      await decrementSpotCapacity(ctx, args.spotId, args.tierId, q.quantity);
    }

    // pending_payment → confirmed once the (test) charge succeeds.
    assertTransition("pending_payment", "confirmed");
    const reservationId = await ctx.db.insert("reservations", {
      tenantId: user.tenantId,
      userId: user._id,
      tierId: args.tierId,
      serviceRegionId: q.region._id,
      fulfillmentMode: args.fulfillmentMode,
      spotId: args.spotId,
      deliveryAddressId: args.fulfillmentMode === "delivery" ? args.deliveryAddressId : undefined,
      handlerSpotId,
      handlerUserId: handlerSpot?.ownerUserId,
      returnRegionId: args.returnRegionId,
      returnSpotId: args.returnSpotId,
      returnerUserId: returnSpot?.ownerUserId,
      deliveryDriverId: args.deliveryDriverId,
      startAt: q.startAt,
      endAt: q.endAt,
      variationSelections: [],
      notes,
      quantity: q.quantity,
      rentalMinor: quote.rentalMinor,
      depositMinor: quote.depositMinor,
      waiverMinor: quote.waiverMinor,
      deliveryFeeMinor: quote.deliveryFeeMinor,
      addOnIds: q.addOns.ids,
      addOnsMinor: quote.addOnsMinor,
      discountMinor: quote.discountMinor,
      creditAppliedMinor: quote.creditAppliedMinor,
      totalMinor: quote.totalMinor,
      currency,
      status: "confirmed",
      qrCode: qr,
      paymentIntentId: `pi_${provider}_${qr}`,
      timeline: [
        { status: "pending_payment", at: now },
        { status: "confirmed", at: now + 1, note: pctx.mode === "live" ? "Payment authorised" : "Payment authorised (test mode)" },
      ],
      clientRequestId,
      createdAt: now,
    });

    await ctx.db.insert("payments", { reservationId, type: "rental", provider, amountMinor: quote.totalMinor, currency, providerRef: charge.providerRef, status: "succeeded", createdAt: now });
    await ctx.db.insert("payments", { reservationId, type: "deposit_hold", provider, amountMinor: quote.depositMinor, currency, providerRef: hold.providerRef, status: "pending", createdAt: now });

    if (q.code !== null) await redeemClaim(ctx, user._id, q.code);
    if (quote.creditAppliedMinor > 0) {
      await ctx.db.patch(user._id, { walletCreditMinor: user.walletCreditMinor - quote.creditAppliedMinor });
    }

    await notify(ctx, {
      userId: user._id,
      type: "reservation_confirmed",
      title: "Reservation confirmed",
      body: `Your ${q.tier.name} kit is booked (${qr}).`,
      data: { reservationId },
    });

    return {
      reservationId,
      totalMinor: quote.totalMinor,
      depositMinor: quote.depositMinor,
      currency,
      provider,
      testMode: pctx.mode === "test",
      mode: pctx.mode,
      repeated: false,
    };
  },
});

/**
 * Cancel a reservation — its customer, or back-office staff with
 * reservations:write. Only legal from pre-dispense states (the state machine
 * decides). The customer keeps paying only for the days consumed up to now;
 * Kit Protection and the deposit hold are refunded/released, wallet credit on
 * the waived days is restored, and spot stock is freed. Money math lives in the
 * pure `computeCancellationSettlement` (lib/pricing.ts).
 */
export const cancel = userMutation({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, { reservationId }) => {
    const user = ctx.user;
    const { reservation: r, relation } = await requireReservation(ctx, user, reservationId, ["customer", "staff"]);
    if (relation === "staff" && !(await userCan(ctx, user, PERMISSIONS.RESERVATIONS_WRITE))) {
      throw new ConvexError({ code: "FORBIDDEN", required: PERMISSIONS.RESERVATIONS_WRITE });
    }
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
          byUserId: user._id,
          note:
            settlement.chargeableDays > 0
              ? `Cancelled — charged ${settlement.chargeableDays}/${settlement.fullDays} day(s); refunded ${settlement.cashRefundMinor} ${r.currency} minor`
              : "Cancelled — full refund",
        },
      ],
    });

    if (r.fulfillmentMode === "spot_pickup" && r.spotId !== undefined) {
      await restoreSpotCapacity(ctx, r.spotId, r.tierId, r.quantity);
    }

    // Money movement through the tenant's ACTIVE provider (labelled test mode with no live key).
    const tenant = (await ctx.db.get(r.tenantId))!;
    const pctx = await providerContext(ctx, tenant);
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
      const release = runPaymentOp({ provider, op: "release_deposit", live: pctx.live, idempotencyKey: key });
      await ctx.db.insert("payments", {
        reservationId,
        type: "deposit_release",
        provider,
        amountMinor: settlement.depositReleaseMinor,
        currency: r.currency,
        providerRef: release.providerRef,
        status: "released",
        createdAt: now,
      });
    }

    // Restore wallet credit applied to the now-waived days.
    if (settlement.creditRestoredMinor > 0) {
      const customer = await ctx.db.get(r.userId);
      if (customer !== null) {
        await ctx.db.patch(customer._id, { walletCreditMinor: customer.walletCreditMinor + settlement.creditRestoredMinor });
      }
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
    if (relation === "staff") {
      await writeAudit(ctx, user, "reservation.cancel", {
        entityType: "reservations",
        entityId: reservationId,
        metadata: { cashRefundMinor: settlement.cashRefundMinor, currency: r.currency },
      });
    }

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
 * The customer tips their delivery driver. Charged through the tenant's active
 * provider (test-mode safe), recorded in the payments ledger, and paid to the
 * driver as a `tip` payout.
 */
export const tipDriver = userMutation({
  args: { reservationId: v.id("reservations"), amountMinor: v.number() },
  handler: async (ctx, { reservationId, amountMinor }) => {
    const r = await requireOwnReservation(ctx, ctx.user, reservationId);
    const driverId = r.deliveryDriverId;
    if (driverId === undefined) throw new ConvexError({ code: "NO_DRIVER_TO_TIP" });
    // A tip thanks a driver for a delivery that has been made.
    const delivered = (await ctx.db.query("payouts").withIndex("by_reservation", (q) => q.eq("reservationId", reservationId)).collect()).some(
      (p) => p.payeeRole === "delivery" && p.payeeUserId === driverId,
    );
    if (!delivered) throw new ConvexError({ code: "NOT_DELIVERED_YET" });
    const amount = minorAmount(amountMinor, { field: "amountMinor", min: 1, max: MAX_TIP_MINOR });
    if ((r.tipMinor ?? 0) + amount > MAX_TIP_MINOR) throw new ConvexError({ code: "INVALID_INPUT", field: "amountMinor", reason: "TOO_LARGE", max: MAX_TIP_MINOR });

    const now = Date.now();
    const tenant = (await ctx.db.get(r.tenantId))!;
    const pctx = await providerContext(ctx, tenant);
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
      amountMinor: amount,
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
      amountMinor: amount,
      currency: r.currency,
      status: "paid",
      createdAt: now,
    });
    const tipMinor = (r.tipMinor ?? 0) + amount;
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

/**
 * Live tracking for the customer's Track screen (and the back office): status,
 * the mover's last location, the destination and the names of the parties.
 * Providers read their own work through the partner / driver / servicer modules.
 */
export const tracking = userQuery({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, { reservationId }) => {
    const { reservation: r } = await requireReservation(ctx, ctx.user, reservationId, ["customer", "staff"]);
    const tier = await ctx.db.get(r.tierId);
    const region = await ctx.db.get(r.serviceRegionId);
    const spot = r.spotId !== undefined ? await ctx.db.get(r.spotId) : null;
    const address = r.deliveryAddressId !== undefined ? await ctx.db.get(r.deliveryAddressId) : null;
    const moverId = r.deliveryDriverId ?? r.agentId;
    const mover = moverId !== undefined ? await ctx.db.get(moverId) : null;
    const location = await ctx.db
      .query("agentLocations")
      .withIndex("by_reservation", (q) => q.eq("reservationId", reservationId))
      .unique();
    const destination = r.fulfillmentMode === "delivery" ? (address?.geo ?? null) : (spot?.geo ?? null);

    // The whole journey: collect (handler) → deliver/return → service.
    const handlerSpot = r.handlerSpotId !== undefined ? await ctx.db.get(r.handlerSpotId) : spot;
    const returnSpot = r.returnSpotId !== undefined ? await ctx.db.get(r.returnSpotId) : null;
    const returnRegion = r.returnRegionId !== undefined ? await ctx.db.get(r.returnRegionId) : null;
    const driver = r.deliveryDriverId !== undefined ? await ctx.db.get(r.deliveryDriverId) : null;
    let servicerName: string | null = null;
    if (r.serviceJobId !== undefined) {
      const job = await ctx.db.get(r.serviceJobId);
      if (job?.servicerUserId !== undefined) servicerName = displayName(await ctx.db.get(job.servicerUserId), "Service partner");
    }

    // Deposit state from the payments ledger.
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
      qrCode: r.qrCode ?? null,
      tierName: tier?.name ?? "Rescue kit",
      regionName: region?.name ?? null,
      regionCenter: region?.centerGeo ?? null,
      spotName: spot?.name ?? null,
      addressFormatted: address?.formatted ?? null,
      destination,
      moverName: mover === null ? null : displayName(mover, "Your courier"),
      moverId: mover?._id ?? null,
      spotId: r.spotId ?? null,
      moverKind: r.deliveryDriverId !== undefined ? "driver" : r.agentId !== undefined ? "agent" : null,
      moverLocation: location === null ? null : { geo: location.geo, heading: location.heading ?? null, updatedAt: location.updatedAt },
      journey: {
        handoverName: handlerSpot?.name ?? null,
        deliveryDriverName: driver === null ? null : displayName(driver, "Your driver"),
        returnPointName: returnSpot?.name ?? null,
        returnRegionName: returnRegion?.name ?? null,
        servicerName,
        crossCity: returnRegion !== null && r.serviceRegionId !== r.returnRegionId,
      },
      deposit: { minor: r.depositMinor, currency: r.currency, state: depositState },
      tipMinor: r.tipMinor ?? 0,
      timeline: r.timeline.map((entry) => ({ status: entry.status, at: entry.at, note: entry.note ?? null })),
    };
  },
});

/** The caller's bookings, newest first (Bookings tab). */
export const listMine = userQuery({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const rows = await ctx.db
      .query("reservations")
      .withIndex("by_user", (q) => q.eq("userId", ctx.user._id))
      .order("desc")
      .take(pageSize(limit, 200, 100));
    const out = [];
    for (const r of rows) {
      const tier = await ctx.db.get(r.tierId);
      const region = await ctx.db.get(r.serviceRegionId);
      const spot = r.spotId !== undefined ? await ctx.db.get(r.spotId) : null;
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
