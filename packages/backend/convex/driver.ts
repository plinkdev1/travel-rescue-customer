/**
 * Driver (ride-hailing-style deliverer) API — Phase 11. Drivers see available
 * delivery / return-pickup legs, accept one, advance the reservation through the
 * state machine, broadcast live location, and earn per leg. RBAC-guarded
 * (DELIVERY_FULFIL). Location broadcast + chat reuse partner/chat modules.
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { resolveTenant } from "./lib/tenant";
import { requireActor } from "./lib/adminAuth";
import { PERMISSIONS } from "./lib/rbac";
import { assertTransition, type ReservationStatus } from "./lib/reservationStateMachine";
import { computeDeliveryPay, DEFAULT_FEE_CONFIG } from "./lib/fees";
import { distanceMeters } from "./lib/geo";
import { describeLeg, canTakeLeg } from "./lib/dispatch";
import { notify } from "./lib/notify";

const selector = { tenantId: v.optional(v.id("tenants")), slug: v.optional(v.string()) };
const LEG_STATES: ReservationStatus[] = ["confirmed", "dispatched", "picked_up", "active", "return_initiated"];

function legType(status: string): "delivery" | "pickup" {
  return status === "active" || status === "return_initiated" ? "pickup" : "delivery";
}

/** Driver-leg distance (km): handler/spot origin → delivery address, with robust fallbacks. */
async function legDistanceKm(ctx: any, r: any, region?: any): Promise<number> {
  let origin: { lat: number; lng: number } | null = null;
  if (r.handlerSpotId) origin = (await ctx.db.get(r.handlerSpotId))?.geo ?? null;
  if (!origin && r.spotId) origin = (await ctx.db.get(r.spotId))?.geo ?? null;
  if (!origin) origin = (region ?? (await ctx.db.get(r.serviceRegionId)))?.centerGeo ?? null;
  const dest = r.deliveryAddressId ? (await ctx.db.get(r.deliveryAddressId))?.geo ?? null : null;
  if (!origin || !dest) return r.deliveryDistanceKm ?? 0;
  return distanceMeters(origin, dest) / 1000;
}

async function legView(ctx: any, r: any, driverId?: Id<"users">) {
  const tier = await ctx.db.get(r.tierId);
  const customer = await ctx.db.get(r.userId);
  const address = r.deliveryAddressId ? await ctx.db.get(r.deliveryAddressId) : null;
  const region = await ctx.db.get(r.serviceRegionId);
  const lt = legType(r.status);
  const job = describeLeg(lt);
  const tenant = await ctx.db.get(r.tenantId);

  const distanceKm = await legDistanceKm(ctx, r, region);
  const pay = computeDeliveryPay({ rentalMinor: r.rentalMinor, legType: lt, distanceKm, config: tenant?.feeConfig });
  return {
    _id: r._id,
    status: r.status,
    legType: lt,
    category: job.category,
    categoryLabel: job.categoryLabel,
    tierName: tier?.name ?? "Rescue kit",
    customerName: customer?.name ?? "Traveller",
    addressFormatted: address?.formatted ?? region?.name ?? null,
    destination: address?.geo ?? region?.centerGeo ?? null,
    currency: r.currency,
    earningsMinor: pay.totalMinor,
    // Transparent breakdown so the driver sees WHY a job pays what it does.
    earningsBreakdown: {
      baseMinor: pay.baseMinor,
      distanceMinor: pay.distanceMinor,
      surgeMinor: pay.surgeMinor,
      minTopUpMinor: pay.minTopUpMinor,
      distanceKm: Math.round(pay.distanceKm * 10) / 10,
    },
    tipMinor: r.tipMinor ?? 0,
    assignedToMe: driverId ? (lt === "delivery" ? r.deliveryDriverId : r.returnDriverId) === driverId : false,
  };
}

export const legQueue = query({
  args: { driverId: v.optional(v.id("users")), ...selector },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    // Capability-gate: when a specific driver asks, only show legs they can take
    // (delivery vs return pickup). Generic/admin callers (no driverId) see all.
    let caps: readonly string[] | null = null;
    if (args.driverId) {
      const driver = await ctx.db.get(args.driverId);
      caps = driver?.providerProfile?.capabilities ?? [];
    }
    const rows = (await ctx.db.query("reservations").collect()).filter(
      (r) =>
        r.tenantId === t._id &&
        r.fulfillmentMode === "delivery" &&
        LEG_STATES.includes(r.status as ReservationStatus) &&
        (caps === null || canTakeLeg(caps, legType(r.status))),
    );
    rows.sort((a, b) => a.startAt - b.startAt);
    return Promise.all(rows.map((r) => legView(ctx, r, args.driverId)));
  },
});

export const getLeg = query({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, { reservationId }) => {
    const r = await ctx.db.get(reservationId);
    if (!r) throw new ConvexError({ code: "LEG_NOT_FOUND" });
    const view = await legView(ctx, r);
    const loc = await ctx.db
      .query("agentLocations")
      .withIndex("by_reservation", (q) => q.eq("reservationId", reservationId))
      .unique();
    return { ...view, agentLocation: loc ? { geo: loc.geo, heading: loc.heading ?? null } : null, qrCode: r.qrCode ?? null };
  },
});

export const acceptLeg = mutation({
  args: { actorDriverId: v.id("users"), reservationId: v.id("reservations") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorDriverId, PERMISSIONS.DELIVERY_FULFIL);
    const r = await ctx.db.get(args.reservationId);
    if (!r) throw new ConvexError({ code: "LEG_NOT_FOUND" });
    const lt = legType(r.status);
    const patch: Record<string, unknown> = lt === "delivery" ? { deliveryDriverId: actor._id } : { returnDriverId: actor._id };
    if (lt === "delivery" && r.status === "confirmed") {
      patch.status = assertTransition(r.status as ReservationStatus, "dispatched");
      patch.timeline = [...r.timeline, { status: "dispatched", at: Date.now(), byUserId: actor._id, note: "Driver accepted delivery" }];
    }
    await ctx.db.patch(r._id, patch);
    return { ok: true, legType: lt };
  },
});

export const completeLeg = mutation({
  args: { actorDriverId: v.id("users"), reservationId: v.id("reservations") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorDriverId, PERMISSIONS.DELIVERY_FULFIL);
    const r = await ctx.db.get(args.reservationId);
    if (!r) throw new ConvexError({ code: "LEG_NOT_FOUND" });
    const lt = legType(r.status);
    const to = lt === "delivery" ? "active" : "return_initiated";
    const next = assertTransition(r.status as ReservationStatus, to);
    await ctx.db.patch(r._id, {
      status: next,
      timeline: [...r.timeline, { status: next, at: Date.now(), byUserId: actor._id, note: lt === "delivery" ? "Delivered to customer" : "Return collected" }],
    });
    await notify(ctx, {
      userId: r.userId,
      type: lt === "delivery" ? "kit_delivered" : "return_collected",
      title: lt === "delivery" ? "Kit delivered" : "Return collected",
      body: lt === "delivery" ? "Your rescue kit has arrived. Enjoy!" : "Your driver has collected the return.",
      data: { reservationId: r._id },
    });

    const tenant = await ctx.db.get(r.tenantId);
    const distanceKm = await legDistanceKm(ctx, r);
    const pay = computeDeliveryPay({ rentalMinor: r.rentalMinor, legType: lt, distanceKm, config: tenant?.feeConfig });
    await ctx.db.insert("payouts", {
      tenantId: r.tenantId,
      reservationId: r._id,
      payeeUserId: actor._id,
      payeeRole: lt, // "delivery" | "pickup"
      amountMinor: pay.totalMinor,
      currency: r.currency,
      status: "paid",
      createdAt: Date.now(),
    });
    // Persist the distance used, for transparency + any re-settlement.
    await ctx.db.patch(r._id, { deliveryDistanceKm: Math.round(distanceKm * 100) / 100 });
    return { ok: true, status: next, legType: lt, earningsMinor: pay.totalMinor };
  },
});

/**
 * Drivers a customer can pick for a delivery (E12). Active delivery-capable
 * providers, ranked: available first, then by rating. `busy` is derived from any
 * in-flight delivery leg they're currently assigned to.
 */
export const availableForHire = query({
  args: { ...selector, limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const users = await ctx.db
      .query("users")
      .withIndex("by_tenant", (q) => q.eq("tenantId", t._id))
      .collect();
    const drivers = users.filter(
      (u) =>
        u.providerProfile?.type === "driver" &&
        u.providerProfile.status === "active" &&
        u.providerProfile.capabilities.includes("delivery"),
    );

    // In-flight delivery legs → which drivers are currently busy.
    const inflight = (await ctx.db.query("reservations").collect()).filter(
      (r) =>
        r.tenantId === t._id &&
        r.deliveryDriverId &&
        ["dispatched", "picked_up"].includes(r.status),
    );
    const busyIds = new Set(inflight.map((r) => String(r.deliveryDriverId)));

    const out = drivers.map((u) => {
      const pp = u.providerProfile!;
      const busy = busyIds.has(String(u._id));
      return {
        _id: u._id,
        name: u.name ?? "Driver",
        ratingAvg: pp.ratingAvg,
        ratingCount: pp.ratingCount,
        vehicle: pp.vehicle ?? null,
        busy,
        // Lightweight ETA hint: free drivers ~5–12 min by rating, busy ones longer.
        etaMinutes: busy ? 18 + Math.round((5 - pp.ratingAvg) * 4) : 6 + Math.round((5 - pp.ratingAvg) * 3),
      };
    });
    out.sort((a, b) => Number(a.busy) - Number(b.busy) || b.ratingAvg - a.ratingAvg);
    return out.slice(0, args.limit ?? 10).map((d, i) => ({ ...d, rank: i + 1 }));
  },
});

export const earnings = query({
  args: { driverId: v.id("users") },
  handler: async (ctx, { driverId }) => {
    const rows = await ctx.db.query("payouts").withIndex("by_payee", (q) => q.eq("payeeUserId", driverId)).collect();
    const byCurrency: Record<string, number> = {};
    let legs = 0;
    let tipsMinor = 0;
    for (const p of rows) {
      if (p.payeeRole !== "delivery" && p.payeeRole !== "pickup" && p.payeeRole !== "tip") continue;
      byCurrency[p.currency] = (byCurrency[p.currency] ?? 0) + p.amountMinor;
      if (p.payeeRole === "tip") tipsMinor += p.amountMinor;
      else legs += 1;
    }
    return { legsPaid: legs, tipsMinor, byCurrency: Object.entries(byCurrency).map(([currency, amountMinor]) => ({ currency, amountMinor })) };
  },
});
