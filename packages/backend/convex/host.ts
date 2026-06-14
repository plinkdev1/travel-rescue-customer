/**
 * Renting-spot hosts (Phase F) — the "lost phone too" play. A short-stay host
 * partner whose place is a rescue point can rent a kit **on the spot** to a
 * walk-in traveller who has lost everything (phone included). The host drives the
 * whole transaction from their own app: no customer account, no customer phone.
 *
 * The host acts as the **handler** (and, if the kit returns to them, the
 * returner), so they earn the existing handler/returner cut from the fee engine
 * (`lib/fees.ts`) — host economics need no new fee rule. Payment is collected by
 * the host (cash / their own terminal) and recorded as `cash`; the platform still
 * nets its commission via the payout ledger. A short pickup **code** stands in
 * for the QR a phone would normally show.
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireActor } from "./lib/adminAuth";
import { PERMISSIONS } from "./lib/rbac";
import { computeQuote } from "./lib/pricing";
import { assertTransition } from "./lib/reservationStateMachine";

/** The host's own rescue point + the bookable tiers (for the host's walk-in screen). */
export const myHostInfo = query({
  args: { hostId: v.id("users") },
  handler: async (ctx, { hostId }) => {
    const host = await ctx.db.get(hostId);
    const spot = host
      ? await ctx.db.query("spots").withIndex("by_owner", (q) => q.eq("ownerUserId", hostId)).first()
      : null;
    const region = spot ? await ctx.db.get(spot.serviceRegionId) : null;
    const tiers = host
      ? await ctx.db
          .query("tiers")
          .withIndex("by_tenant_active", (q) => q.eq("tenantId", host.tenantId).eq("active", true))
          .collect()
      : [];
    return {
      name: host?.name ?? "Host",
      spot: spot ? { _id: spot._id, name: spot.name, type: spot.type } : null,
      currency: region?.currency ?? "EUR",
      tiers: tiers
        .sort((a, b) => a.level - b.level)
        .map((t) => ({ _id: t._id, level: t.level, name: t.name, dailyPriceMinor: t.dailyPriceMinor, depositMinor: t.depositMinor })),
    };
  },
});

/**
 * Host rents a kit to a walk-in traveller (no app/phone required). Creates a
 * lightweight guest customer, a confirmed reservation with the host as handler,
 * records the host-collected payment, and returns a pickup code.
 */
export const createWalkInReservation = mutation({
  args: {
    actorHostId: v.id("users"),
    tierId: v.id("tiers"),
    startAt: v.number(),
    endAt: v.number(),
    quantity: v.optional(v.number()),
    guestName: v.optional(v.string()),
    guestPhone: v.optional(v.string()),
    waiver: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const host = await requireActor(ctx, args.actorHostId, PERMISSIONS.ORDERS_FULFIL);
    const spot = await ctx.db
      .query("spots")
      .withIndex("by_owner", (q) => q.eq("ownerUserId", host._id))
      .first();
    if (!spot) throw new ConvexError({ code: "NO_HOST_SPOT" });
    const tier = await ctx.db.get(args.tierId);
    if (!tier) throw new ConvexError({ code: "TIER_NOT_FOUND" });
    const region = await ctx.db.get(spot.serviceRegionId);
    const tenant = await ctx.db.get(host.tenantId);
    const currency = region?.currency ?? tenant?.defaultCurrency ?? "EUR";
    const quantity = Math.max(1, Math.floor(args.quantity ?? 1));
    const waiverPriceMinor = Number((tenant?.verticalConfig?.waiverPriceMinor as number | undefined) ?? 1000);

    const q = computeQuote({
      dailyPriceMinor: tier.dailyPriceMinor,
      depositMinor: tier.depositMinor,
      startAt: args.startAt,
      endAt: args.endAt,
      quantity,
      discountPct: spot.discountPct ?? undefined,
      waiver: args.waiver,
      waiverPriceMinor,
    });

    const now = Date.now();
    // A lightweight guest identity for the walk-in (no email/phone required).
    const guestId = await ctx.db.insert("users", {
      tenantId: host.tenantId,
      roles: ["customer"],
      name: args.guestName?.trim() || "Walk-in guest",
      phone: args.guestPhone?.trim() || undefined,
      emailVerified: false,
      phoneVerified: false,
      authProviders: [],
      locale: tenant?.defaultLocale ?? "en",
      marketingOptIn: false,
      referralCode: `TR-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      walletCreditMinor: 0,
      pushTokens: [],
      createdAt: now,
    });

    const code = `WALK-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    assertTransition("pending_payment", "confirmed");
    const reservationId = await ctx.db.insert("reservations", {
      tenantId: host.tenantId,
      userId: guestId,
      tierId: args.tierId,
      serviceRegionId: spot.serviceRegionId,
      fulfillmentMode: "spot_pickup",
      spotId: spot._id,
      handlerSpotId: spot._id,
      handlerUserId: host._id, // host is the handler → earns the handler cut
      startAt: args.startAt,
      endAt: args.endAt,
      variationSelections: [],
      quantity,
      rentalMinor: q.rentalMinor,
      depositMinor: q.depositMinor,
      waiverMinor: q.waiverMinor,
      discountMinor: q.discountMinor,
      creditAppliedMinor: 0,
      totalMinor: q.totalMinor,
      currency,
      status: "confirmed",
      qrCode: code,
      timeline: [
        { status: "pending_payment", at: now },
        { status: "confirmed", at: now + 1, note: "Rented by host (walk-in, paid at host)", byUserId: host._id },
      ],
      createdAt: now,
    });

    // Host-collected payment (cash / host terminal). Platform nets commission via payouts.
    await ctx.db.insert("payments", { reservationId, type: "rental", provider: "cash", amountMinor: q.totalMinor, currency, providerRef: `cash_${code}`, status: "succeeded", createdAt: now });
    await ctx.db.insert("payments", { reservationId, type: "deposit_hold", provider: "cash", amountMinor: q.depositMinor, currency, providerRef: `cashhold_${code}`, status: "pending", createdAt: now });

    return { reservationId, code, totalMinor: q.totalMinor, depositMinor: q.depositMinor, currency };
  },
});
