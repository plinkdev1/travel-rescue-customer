/**
 * Partner (agent / spot staff) API — Phase 5. Agents see a job queue, accept
 * jobs, advance the reservation through the state machine (handover → active →
 * return), broadcast live location during delivery, and see earnings. Every
 * privileged action is RBAC-guarded server-side (lib/adminAuth + lib/rbac).
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { resolveTenant } from "./lib/tenant";
import { requireActor } from "./lib/adminAuth";
import { PERMISSIONS } from "./lib/rbac";
import { assertTransition, type ReservationStatus } from "./lib/reservationStateMachine";
import { settleReservationParties } from "./payouts";
import { creditReferrerOnFirstCompletion } from "./referral";
import { notify } from "./lib/notify";

const STATUS_NOTE: Record<string, { title: string; body: string }> = {
  dispatched: { title: "Kit dispatched", body: "Your agent is on the way — track them live." },
  active: { title: "Kit handed over", body: "Your rescue kit is now active. Enjoy your trip!" },
  return_initiated: { title: "Return started", body: "Your return is in progress." },
  returned: { title: "Return received", body: "Thanks — your kit is back. Your deposit will be released." },
  completed: { title: "Trip complete", body: "All done! Tap to rate the partners who helped." },
};

const geoArg = v.object({ lat: v.number(), lng: v.number() });
const QUEUE_STATES: ReservationStatus[] = ["confirmed", "dispatched", "picked_up", "active"];
const AGENT_TAKE_RATE = 0.2;

async function jobView(ctx: any, r: any) {
  const tier = await ctx.db.get(r.tierId);
  const region = await ctx.db.get(r.serviceRegionId);
  const customer = await ctx.db.get(r.userId);
  const spot = r.spotId ? await ctx.db.get(r.spotId) : null;
  const address = r.deliveryAddressId ? await ctx.db.get(r.deliveryAddressId) : null;
  const destination = r.fulfillmentMode === "delivery" ? address?.geo ?? null : spot?.geo ?? null;
  return {
    _id: r._id,
    status: r.status,
    fulfillmentMode: r.fulfillmentMode,
    startAt: r.startAt,
    endAt: r.endAt,
    currency: r.currency,
    totalMinor: r.totalMinor,
    earningsMinor: Math.round(r.rentalMinor * AGENT_TAKE_RATE),
    tierName: tier?.name ?? "Rescue kit",
    customerName: customer?.name ?? "Traveller",
    regionName: region?.name ?? null,
    spotName: spot?.name ?? null,
    addressFormatted: address?.formatted ?? null,
    destination,
    agentId: r.agentId ?? null,
    qrCode: r.qrCode ?? null,
  };
}

export const queue = query({
  args: { agentId: v.optional(v.id("users")), tenantId: v.optional(v.id("tenants")), slug: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const rows = (await ctx.db.query("reservations").collect()).filter(
      (r) => r.tenantId === t._id && QUEUE_STATES.includes(r.status as ReservationStatus),
    );
    rows.sort((a, b) => a.startAt - b.startAt);
    const out = [];
    for (const r of rows) {
      const view = await jobView(ctx, r);
      out.push({ ...view, assignedToMe: args.agentId ? r.agentId === args.agentId : false });
    }
    return out;
  },
});

export const getJob = query({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, { reservationId }) => {
    const r = await ctx.db.get(reservationId);
    if (!r) throw new ConvexError({ code: "JOB_NOT_FOUND" });
    const view = await jobView(ctx, r);
    const loc = await ctx.db
      .query("agentLocations")
      .withIndex("by_reservation", (q) => q.eq("reservationId", reservationId))
      .unique();
    return { ...view, timeline: r.timeline, agentLocation: loc ? { geo: loc.geo, heading: loc.heading ?? null, updatedAt: loc.updatedAt } : null };
  },
});

export const acceptJob = mutation({
  args: { actorAgentId: v.id("users"), reservationId: v.id("reservations") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorAgentId, PERMISSIONS.ORDERS_FULFIL);
    const r = await ctx.db.get(args.reservationId);
    if (!r) throw new ConvexError({ code: "JOB_NOT_FOUND" });
    const patch: Record<string, unknown> = { agentId: actor._id };
    // A confirmed delivery moves to dispatched on accept.
    if (r.status === "confirmed" && r.fulfillmentMode === "delivery") {
      patch.status = assertTransition(r.status as ReservationStatus, "dispatched");
      patch.timeline = [...r.timeline, { status: "dispatched", at: Date.now(), byUserId: actor._id, note: "Agent accepted" }];
    }
    await ctx.db.patch(r._id, patch);
    return { ok: true };
  },
});

export const advanceStatus = mutation({
  args: { actorAgentId: v.id("users"), reservationId: v.id("reservations"), to: v.string(), note: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorAgentId, PERMISSIONS.ORDERS_FULFIL);
    const r = await ctx.db.get(args.reservationId);
    if (!r) throw new ConvexError({ code: "JOB_NOT_FOUND" });
    const to = assertTransition(r.status as ReservationStatus, args.to as ReservationStatus);
    await ctx.db.patch(r._id, {
      status: to,
      timeline: [...r.timeline, { status: to, at: Date.now(), byUserId: actor._id, note: args.note }],
    });
    // Reflect on the physical kit when handed over / returned.
    if (r.physicalKitId) {
      const kitState = to === "picked_up" || to === "active" ? "out" : to === "returned" ? "returned_dirty" : undefined;
      if (kitState) await ctx.db.patch(r.physicalKitId, { state: kitState });
    }
    // Notify the customer of the status change (event-driven notification centre).
    const note = STATUS_NOTE[to];
    if (note) await notify(ctx, { userId: r.userId, type: `reservation_${to}`, title: note.title, body: note.body, data: { reservationId: r._id } });

    // On completion, settle the static parties (handler / returner / storage).
    // Idempotent — driver legs + servicer jobs already settled themselves (E11).
    if (to === "completed") {
      const fresh = await ctx.db.get(r._id);
      if (fresh) {
        await settleReservationParties(ctx, fresh);
        await creditReferrerOnFirstCompletion(ctx, fresh); // idempotent referral reward (legacy path parity)
      }
    }
    return { ok: true, status: to };
  },
});

export const broadcastLocation = mutation({
  args: { actorAgentId: v.id("users"), reservationId: v.id("reservations"), geo: geoArg, heading: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorAgentId, PERMISSIONS.TRACKING_BROADCAST);
    const existing = await ctx.db
      .query("agentLocations")
      .withIndex("by_reservation", (q) => q.eq("reservationId", args.reservationId))
      .unique();
    if (existing) await ctx.db.patch(existing._id, { geo: args.geo, heading: args.heading, updatedAt: Date.now() });
    else
      await ctx.db.insert("agentLocations", {
        agentId: actor._id,
        reservationId: args.reservationId,
        geo: args.geo,
        heading: args.heading,
        updatedAt: Date.now(),
      });
    return { ok: true };
  },
});

const capability = v.union(
  v.literal("handover"),
  v.literal("intake"),
  v.literal("delivery"),
  v.literal("pickup"),
  v.literal("storage"),
);

/** The signed-in provider's profile (type + capabilities + rating + status) — E10. */
export const myProfile = query({
  args: { agentId: v.id("users") },
  handler: async (ctx, { agentId }) => {
    const u = await ctx.db.get(agentId);
    return { name: u?.name ?? "Provider", providerProfile: u?.providerProfile ?? null };
  },
});

/** Provider chooses fixed-spot vs flexible-agent + which capabilities (fees they earn). */
export const updateProfile = mutation({
  args: {
    actorAgentId: v.id("users"),
    type: v.optional(v.union(v.literal("spot"), v.literal("agent"))),
    capabilities: v.array(capability),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorAgentId, PERMISSIONS.ORDERS_FULFIL);
    const pp = actor.providerProfile;
    await ctx.db.patch(actor._id, {
      providerProfile: {
        type: args.type ?? pp?.type ?? "agent",
        capabilities: args.capabilities,
        serviceTypes: pp?.serviceTypes,
        vehicle: pp?.vehicle,
        payoutAccountId: pp?.payoutAccountId,
        ratingAvg: pp?.ratingAvg ?? 5,
        ratingCount: pp?.ratingCount ?? 0,
        status: pp?.status ?? "active",
      },
    });
    return { ok: true };
  },
});

export const earnings = query({
  args: { agentId: v.id("users") },
  handler: async (ctx, { agentId }) => {
    const rows = await ctx.db
      .query("reservations")
      .withIndex("by_agent", (q) => q.eq("agentId", agentId))
      .collect();
    const byCurrency: Record<string, number> = {};
    let completed = 0;
    for (const r of rows) {
      if (r.status === "returned" || r.status === "completed" || r.status === "active") {
        byCurrency[r.currency] = (byCurrency[r.currency] ?? 0) + Math.round(r.rentalMinor * AGENT_TAKE_RATE);
        if (r.status !== "active") completed += 1;
      }
    }
    return {
      jobsCompleted: completed,
      jobsTotal: rows.length,
      takeRatePct: AGENT_TAKE_RATE * 100,
      byCurrency: Object.entries(byCurrency).map(([currency, amountMinor]) => ({ currency, amountMinor })),
    };
  },
});
