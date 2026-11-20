/**
 * Renting-spot hosts — the "lost phone too" play. A short-stay host whose place
 * is a rescue point can rent a kit **on the spot** to a walk-in traveller who has
 * lost everything, phone included. The host drives the whole transaction from
 * their own app: no customer account, no customer phone.
 *
 * The host is the signed-in caller and can only rent from a spot they own. They
 * act as the **handler** (and, if the kit comes back to them, the returner), so
 * they earn the existing handler/returner cut from the fee engine. Payment is
 * collected by the host (cash / their own terminal) and recorded as `cash`; the
 * platform still nets its commission via the payout ledger. A short pickup
 * **code** stands in for the QR a phone would normally show.
 */
import { ConvexError, v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { displayName, getInTenant } from "./lib/access";
import { staffMutation, userQuery } from "./lib/functions";
import { computeQuote } from "./lib/pricing";
import { enforceRateLimit } from "./lib/rateLimits";
import { randomCode } from "./lib/random";
import { PERMISSIONS } from "./lib/rbac";
import { assertTransition } from "./lib/reservationStateMachine";
import { count, optionalPhone, optionalText, timestamp } from "./lib/validators";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The spot this user rents from: the first active one they own. */
async function hostSpot(ctx: QueryCtx, user: Doc<"users">): Promise<Doc<"spots"> | null> {
  const spots = await ctx.db
    .query("spots")
    .withIndex("by_owner", (q) => q.eq("ownerUserId", user._id))
    .collect();
  return spots.find((s) => s.tenantId === user.tenantId && s.status === "active") ?? null;
}

/** The caller's own rescue point + the bookable tiers (the host's walk-in screen). */
export const myHostInfo = userQuery({
  args: {},
  handler: async (ctx) => {
    const host = ctx.user;
    const spot = await hostSpot(ctx, host);
    const region = spot !== null ? await ctx.db.get(spot.serviceRegionId) : null;
    const tiers =
      spot === null
        ? []
        : await ctx.db
            .query("tiers")
            .withIndex("by_tenant_active", (q) => q.eq("tenantId", host.tenantId).eq("active", true))
            .collect();
    return {
      name: displayName(host, "Host"),
      spot: spot !== null ? { _id: spot._id, name: spot.name, type: spot.type } : null,
      currency: region?.currency ?? "EUR",
      tiers: tiers
        .sort((a, b) => a.level - b.level)
        .map((t) => ({ _id: t._id, level: t.level, name: t.name, dailyPriceMinor: t.dailyPriceMinor, depositMinor: t.depositMinor })),
    };
  },
});

/**
 * The host rents a kit to a walk-in traveller (no app or phone required). Creates
 * a guest record that can never be signed in to, a confirmed reservation with
 * the host as handler, records the host-collected payment, and returns a pickup
 * code.
 */
export const createWalkInReservation = staffMutation({
  permission: PERMISSIONS.ORDERS_FULFIL,
  audit: "host.walk_in",
  args: {
    tierId: v.id("tiers"),
    startAt: v.number(),
    endAt: v.number(),
    quantity: v.optional(v.number()),
    guestName: v.optional(v.string()),
    guestPhone: v.optional(v.string()),
    waiver: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const host = ctx.user;
    const spot = await hostSpot(ctx, host);
    if (spot === null) throw new ConvexError({ code: "NO_HOST_SPOT" });
    await enforceRateLimit(ctx, "walkIn", { userId: host._id });
    const tier = await getInTenant(ctx, host.tenantId, args.tierId);
    if (!tier.active) throw new ConvexError({ code: "TIER_NOT_FOUND" });
    const region = await ctx.db.get(spot.serviceRegionId);
    const tenant = (await ctx.db.get(host.tenantId))!;
    const currency = region?.currency ?? tenant.defaultCurrency;
    const now = Date.now();
    const quantity = count(args.quantity ?? 1, { field: "quantity", min: 1, max: 10 });
    const startAt = timestamp(args.startAt, { field: "startAt", min: now - 2 * DAY_MS });
    const endAt = timestamp(args.endAt, { field: "endAt", min: startAt, max: startAt + 90 * DAY_MS });
    const waiverPriceMinor = Number((tenant.verticalConfig?.waiverPriceMinor as number | undefined) ?? 1000);

    const q = computeQuote({
      dailyPriceMinor: tier.dailyPriceMinor,
      depositMinor: tier.depositMinor,
      startAt,
      endAt,
      quantity,
      discountPct: spot.discountPct ?? undefined,
      waiver: args.waiver,
      waiverPriceMinor,
    });

    // A guest record for the walk-in: no e-mail, no credentials, no way to sign in.
    const guestId = await ctx.db.insert("users", {
      tenantId: host.tenantId,
      roles: ["customer"],
      name: optionalText(args.guestName, { field: "guestName", max: 80 }) ?? "Walk-in guest",
      phone: optionalPhone(args.guestPhone, "guestPhone"),
      emailVerified: false,
      phoneVerified: false,
      authProviders: [],
      locale: tenant.defaultLocale,
      marketingOptIn: false,
      referralCode: `WALKIN-${randomCode(10)}`,
      walletCreditMinor: 0,
      pushTokens: [],
      isWalkIn: true,
      createdAt: now,
    });

    const code = `WALK-${randomCode(6)}`;
    assertTransition("pending_payment", "confirmed");
    const reservationId = await ctx.db.insert("reservations", {
      tenantId: host.tenantId,
      userId: guestId,
      tierId: tier._id,
      serviceRegionId: spot.serviceRegionId,
      fulfillmentMode: "spot_pickup",
      spotId: spot._id,
      handlerSpotId: spot._id,
      handlerUserId: host._id, // host is the handler → earns the handler cut
      startAt,
      endAt,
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

    await ctx.audit({ entityType: "reservations", entityId: reservationId, metadata: { spotId: spot._id, totalMinor: q.totalMinor, currency } });
    return { reservationId, code, totalMinor: q.totalMinor, depositMinor: q.depositMinor, currency };
  },
});
