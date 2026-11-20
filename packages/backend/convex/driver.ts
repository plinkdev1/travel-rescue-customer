/**
 * Driver (courier) API. Drivers see delivery and return-pickup legs, accept one,
 * move it, and earn per leg.
 *
 * A driver reaches the legs they have accepted (or that a customer chose them
 * for) in full, and open legs nobody has taken — but for an open leg only the
 * area of the destination and no customer details, until they accept it. A leg
 * can be completed only by the driver it is assigned to, once. Back-office staff
 * (operations:all) see every leg of the tenant.
 */
import { ConvexError, v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { approximate, displayName, firstName, getInTenant, isOperationsStaff, notFound } from "./lib/access";
import { canTakeLeg, describeLeg } from "./lib/dispatch";
import { computeDeliveryPay } from "./lib/fees";
import { staffMutation, userQuery } from "./lib/functions";
import { distanceMeters } from "./lib/geo";
import { notify } from "./lib/notify";
import { PERMISSIONS } from "./lib/rbac";
import { assertTransition, type ReservationStatus } from "./lib/reservationStateMachine";
import { pageSize } from "./lib/validators";

const LEG_STATES: ReservationStatus[] = ["confirmed", "dispatched", "picked_up", "active", "return_initiated"];
type LegType = "delivery" | "pickup";

function legType(status: ReservationStatus): LegType {
  return status === "active" || status === "return_initiated" ? "pickup" : "delivery";
}

/** The driver assigned to the leg the reservation is currently on, if any. */
function legDriver(r: Doc<"reservations">): Id<"users"> | undefined {
  return legType(r.status) === "delivery" ? r.deliveryDriverId : r.returnDriverId;
}

/** Driver-leg distance (km): handler/spot origin → delivery address, with robust fallbacks. */
async function legDistanceKm(ctx: QueryCtx, r: Doc<"reservations">): Promise<number> {
  let origin: { lat: number; lng: number } | null = null;
  if (r.handlerSpotId !== undefined) origin = (await ctx.db.get(r.handlerSpotId))?.geo ?? null;
  if (origin === null && r.spotId !== undefined) origin = (await ctx.db.get(r.spotId))?.geo ?? null;
  if (origin === null) origin = (await ctx.db.get(r.serviceRegionId))?.centerGeo ?? null;
  const destination = r.deliveryAddressId !== undefined ? ((await ctx.db.get(r.deliveryAddressId))?.geo ?? null) : null;
  if (origin === null || destination === null) return r.deliveryDistanceKm ?? 0;
  return distanceMeters(origin, destination) / 1000;
}

async function legView(ctx: QueryCtx, r: Doc<"reservations">, view: "full" | "offer", me: Id<"users">) {
  const tier = await ctx.db.get(r.tierId);
  const address = r.deliveryAddressId !== undefined ? await ctx.db.get(r.deliveryAddressId) : null;
  const region = await ctx.db.get(r.serviceRegionId);
  const type = legType(r.status);
  const job = describeLeg(type);
  const tenant = await ctx.db.get(r.tenantId);
  const pay = computeDeliveryPay({ rentalMinor: r.rentalMinor, legType: type, distanceKm: await legDistanceKm(ctx, r), config: tenant?.feeConfig });
  return {
    _id: r._id,
    status: r.status,
    legType: type,
    category: job.category,
    categoryLabel: job.categoryLabel,
    tierName: tier?.name ?? "Rescue kit",
    // Before accepting: no name and no street address — only the area.
    customerName: view === "full" ? firstName(await ctx.db.get(r.userId), "Traveller") : null,
    addressFormatted: view === "full" ? (address?.formatted ?? region?.name ?? null) : (region?.name ?? null),
    destination: view === "full" ? (address?.geo ?? region?.centerGeo ?? null) : approximate(address?.geo ?? region?.centerGeo),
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
    tipMinor: view === "full" ? (r.tipMinor ?? 0) : 0,
    assignedToMe: legDriver(r) === me,
    offer: view === "offer",
    qrCode: view === "full" ? (r.qrCode ?? null) : null,
  };
}

/** How the caller may see a leg: in full (theirs / back office), as an open offer, or not at all. */
function visibility(user: Doc<"users">, ops: boolean, r: Doc<"reservations">): "full" | "offer" | null {
  if (r.tenantId !== user.tenantId || r.fulfillmentMode !== "delivery" || !LEG_STATES.includes(r.status)) return null;
  const assigned = legDriver(r);
  if (ops || assigned === user._id) return "full";
  const profile = user.providerProfile;
  const open = assigned === undefined && profile?.status === "active" && canTakeLeg(profile.capabilities, legType(r.status));
  return open ? "offer" : null;
}

export const legQueue = userQuery({
  args: {},
  handler: async (ctx) => {
    const user = ctx.user;
    const ops = await isOperationsStaff(ctx, user);
    const out = [];
    for (const status of LEG_STATES) {
      const rows = await ctx.db
        .query("reservations")
        .withIndex("by_tenant_status", (q) => q.eq("tenantId", user.tenantId).eq("status", status))
        .take(500);
      for (const r of rows) {
        const view = visibility(user, ops, r);
        if (view !== null) out.push({ startAt: r.startAt, leg: await legView(ctx, r, view, user._id) });
      }
    }
    out.sort((a, b) => a.startAt - b.startAt);
    return out.map((o) => o.leg);
  },
});

export const getLeg = userQuery({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, { reservationId }) => {
    const user = ctx.user;
    const r = await ctx.db.get(reservationId);
    const view = r === null ? null : visibility(user, await isOperationsStaff(ctx, user), r);
    if (r === null || view === null) notFound();
    const location =
      view === "full"
        ? await ctx.db
            .query("agentLocations")
            .withIndex("by_reservation", (q) => q.eq("reservationId", reservationId))
            .unique()
        : null;
    return {
      ...(await legView(ctx, r, view, user._id)),
      agentLocation: location === null ? null : { geo: location.geo, heading: location.heading ?? null },
    };
  },
});

export const acceptLeg = staffMutation({
  permission: PERMISSIONS.DELIVERY_FULFIL,
  audit: "driver.accept_leg",
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, args) => {
    const actor = ctx.user;
    const r = await getInTenant(ctx, actor.tenantId, args.reservationId);
    if (r.fulfillmentMode !== "delivery" || !LEG_STATES.includes(r.status)) throw new ConvexError({ code: "LEG_NOT_OPEN", status: r.status });
    const type = legType(r.status);
    const profile = actor.providerProfile;
    if (profile === undefined || profile.status !== "active" || !canTakeLeg(profile.capabilities, type)) {
      throw new ConvexError({ code: "CAPABILITY_REQUIRED", capability: type });
    }
    const assigned = legDriver(r);
    if (assigned !== undefined && assigned !== actor._id) throw new ConvexError({ code: "LEG_TAKEN" });

    const patch: Partial<Doc<"reservations">> = type === "delivery" ? { deliveryDriverId: actor._id } : { returnDriverId: actor._id };
    if (type === "delivery" && r.status === "confirmed") {
      patch.status = assertTransition(r.status, "dispatched");
      patch.timeline = [...r.timeline, { status: "dispatched", at: Date.now(), byUserId: actor._id, note: "Driver accepted delivery" }];
    }
    await ctx.db.patch(r._id, patch);
    await ctx.audit({ entityType: "reservations", entityId: r._id, metadata: { legType: type } });
    return { ok: true, legType: type };
  },
});

export const completeLeg = staffMutation({
  permission: PERMISSIONS.DELIVERY_FULFIL,
  audit: "driver.complete_leg",
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, args) => {
    const actor = ctx.user;
    const r = await getInTenant(ctx, actor.tenantId, args.reservationId);
    if (r.fulfillmentMode !== "delivery" || !LEG_STATES.includes(r.status)) throw new ConvexError({ code: "LEG_NOT_OPEN", status: r.status });
    const type = legType(r.status);
    // Only the driver who took this leg can finish it — and so be paid for it.
    if (legDriver(r) !== actor._id) notFound();
    // A leg is paid once: finishing it moves the reservation out of the leg's states.
    const paid = await ctx.db
      .query("payouts")
      .withIndex("by_reservation", (q) => q.eq("reservationId", r._id))
      .collect();
    if (paid.some((p) => p.payeeRole === type)) throw new ConvexError({ code: "LEG_ALREADY_COMPLETED" });

    const next = assertTransition(r.status, type === "delivery" ? "active" : "return_initiated");
    const distanceKm = await legDistanceKm(ctx, r);
    await ctx.db.patch(r._id, {
      status: next,
      timeline: [...r.timeline, { status: next, at: Date.now(), byUserId: actor._id, note: type === "delivery" ? "Delivered to customer" : "Return collected" }],
      // Persist the distance used, for transparency + any re-settlement.
      deliveryDistanceKm: Math.round(distanceKm * 100) / 100,
    });
    await notify(ctx, {
      userId: r.userId,
      type: type === "delivery" ? "kit_delivered" : "return_collected",
      title: type === "delivery" ? "Kit delivered" : "Return collected",
      body: type === "delivery" ? "Your rescue kit has arrived. Enjoy!" : "Your driver has collected the return.",
      data: { reservationId: r._id },
    });

    const tenant = await ctx.db.get(r.tenantId);
    const pay = computeDeliveryPay({ rentalMinor: r.rentalMinor, legType: type, distanceKm, config: tenant?.feeConfig });
    await ctx.db.insert("payouts", {
      tenantId: r.tenantId,
      reservationId: r._id,
      payeeUserId: actor._id,
      payeeRole: type, // "delivery" | "pickup"
      amountMinor: pay.totalMinor,
      currency: r.currency,
      status: "paid",
      createdAt: Date.now(),
    });
    await ctx.audit({ entityType: "reservations", entityId: r._id, metadata: { legType: type, earningsMinor: pay.totalMinor, currency: r.currency } });
    return { ok: true, status: next, legType: type, earningsMinor: pay.totalMinor };
  },
});

/**
 * Drivers a customer can choose for a delivery. Active, delivery-capable drivers
 * of the caller's tenant, available first, then by rating. Names are display
 * names; nothing else about the driver is shown.
 */
export const availableForHire = userQuery({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const tenantId = ctx.user.tenantId;
    const users = await ctx.db
      .query("users")
      .withIndex("by_tenant", (q) => q.eq("tenantId", tenantId))
      .collect();
    const drivers = users.filter(
      (u) =>
        u.roles.includes("driver") &&
        u.providerProfile?.status === "active" &&
        u.providerProfile.capabilities.includes("delivery") &&
        u.deletedAt === undefined &&
        u.disabledAt === undefined,
    );

    // In-flight delivery legs → which drivers are currently busy.
    const busy = new Set<Id<"users">>();
    for (const status of ["dispatched", "picked_up"] as const) {
      const inflight = await ctx.db
        .query("reservations")
        .withIndex("by_tenant_status", (q) => q.eq("tenantId", tenantId).eq("status", status))
        .collect();
      for (const r of inflight) if (r.deliveryDriverId !== undefined) busy.add(r.deliveryDriverId);
    }

    const out = drivers.map((u) => {
      const profile = u.providerProfile!;
      const isBusy = busy.has(u._id);
      return {
        _id: u._id,
        name: displayName(u, "Driver"),
        ratingAvg: profile.ratingAvg,
        ratingCount: profile.ratingCount,
        vehicle: profile.vehicle ?? null,
        busy: isBusy,
        // Lightweight ETA hint: free drivers ~5–12 min by rating, busy ones longer.
        etaMinutes: isBusy ? 18 + Math.round((5 - profile.ratingAvg) * 4) : 6 + Math.round((5 - profile.ratingAvg) * 3),
      };
    });
    out.sort((a, b) => Number(a.busy) - Number(b.busy) || b.ratingAvg - a.ratingAvg);
    return out.slice(0, pageSize(args.limit, 30, 10)).map((d, i) => ({ ...d, rank: i + 1 }));
  },
});

/** The caller's own earnings: paid legs and tips. */
export const earnings = userQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("payouts")
      .withIndex("by_payee", (q) => q.eq("payeeUserId", ctx.user._id))
      .take(5000);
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
