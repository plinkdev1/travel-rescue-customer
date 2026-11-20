/**
 * Partner (agent / spot staff) API. An agent works a job queue, accepts jobs,
 * advances the reservation through the state machine (handover → active →
 * return), broadcasts their location during a delivery, and sees their earnings.
 *
 * What an agent can reach is their own work: reservations they are assigned to
 * (or that belong to the spot or node they work at), plus delivery jobs nobody
 * has taken yet in the regions where they work — shown without the customer's
 * address until accepted. Back-office staff (operations:all) see the tenant's
 * whole queue.
 */
import { ConvexError, v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import {
  approximate,
  displayName,
  firstName,
  getInTenant,
  isAssignedTo,
  isOperationsStaff,
  notFound,
  workRegionsOf,
} from "./lib/access";
import { staffMutation, userMutation, userQuery } from "./lib/functions";
import { notify } from "./lib/notify";
import { PERMISSIONS } from "./lib/rbac";
import { assertTransition, type ReservationStatus } from "./lib/reservationStateMachine";
import { requireNotDemo } from "./lib/session";
import { boundedNumber, latLng, optionalText } from "./lib/validators";
import { settleReservationParties } from "./payouts";
import { creditReferrerOnFirstCompletion } from "./referral";
import { reservationStatusValidator } from "./schema";

const STATUS_NOTE: Partial<Record<ReservationStatus, { title: string; body: string }>> = {
  dispatched: { title: "Kit dispatched", body: "Your agent is on the way — track them live." },
  active: { title: "Kit handed over", body: "Your rescue kit is now active. Enjoy your trip!" },
  return_initiated: { title: "Return started", body: "Your return is in progress." },
  returned: { title: "Return received", body: "Thanks — your kit is back. Your deposit will be released." },
  completed: { title: "Trip complete", body: "All done! Tap to rate the partners who helped." },
};

const geoArg = v.object({ lat: v.number(), lng: v.number() });
const QUEUE_STATES: ReservationStatus[] = ["confirmed", "dispatched", "picked_up", "active", "return_initiated", "returned"];
/**
 * The steps an agent may take a reservation through (the state machine decides
 * the order). An agent's last step is `returned`: closing a booking settles
 * everyone's pay and frees the deposit, so `completed` is for the back office
 * (or the QC flow) — never for someone who is paid by it.
 */
const AGENT_TARGETS: ReservationStatus[] = ["dispatched", "picked_up", "active", "return_initiated", "returned"];
const BACK_OFFICE_TARGETS: ReservationStatus[] = [...AGENT_TARGETS, "completed"];
const AGENT_TAKE_RATE = 0.2;

type Scope = { ops: boolean; regions: Set<Id<"serviceRegions">>; canDeliver: boolean };

async function scopeOf(ctx: QueryCtx, user: Doc<"users">): Promise<Scope> {
  const ops = await isOperationsStaff(ctx, user);
  const capabilities: readonly string[] = user.providerProfile?.capabilities ?? [];
  return {
    ops,
    regions: ops ? new Set() : await workRegionsOf(ctx, user),
    canDeliver: user.providerProfile?.status === "active" && (capabilities.includes("delivery") || capabilities.includes("courier")),
  };
}

/** A delivery nobody has taken yet, in a region where this agent works. */
function isOpenFor(scope: Scope, r: Doc<"reservations">): boolean {
  return (
    r.status === "confirmed" &&
    r.fulfillmentMode === "delivery" &&
    r.agentId === undefined &&
    r.deliveryDriverId === undefined &&
    scope.canDeliver &&
    scope.regions.has(r.serviceRegionId)
  );
}

/** How the caller may see a job: in full (their work / back office), as an open offer, or not at all. */
async function visibility(ctx: QueryCtx, user: Doc<"users">, scope: Scope, r: Doc<"reservations">): Promise<"full" | "offer" | null> {
  if (r.tenantId !== user.tenantId) return null;
  if (scope.ops || (await isAssignedTo(ctx, user, r))) return "full";
  return isOpenFor(scope, r) ? "offer" : null;
}

async function jobView(ctx: QueryCtx, r: Doc<"reservations">, view: "full" | "offer", me: Id<"users">) {
  const tier = await ctx.db.get(r.tierId);
  const region = await ctx.db.get(r.serviceRegionId);
  const spot = r.spotId !== undefined ? await ctx.db.get(r.spotId) : null;
  const address = r.deliveryAddressId !== undefined ? await ctx.db.get(r.deliveryAddressId) : null;
  const exact = r.fulfillmentMode === "delivery" ? (address?.geo ?? null) : (spot?.geo ?? null);
  return {
    _id: r._id,
    status: r.status,
    fulfillmentMode: r.fulfillmentMode,
    startAt: r.startAt,
    endAt: r.endAt,
    currency: r.currency,
    earningsMinor: Math.round(r.rentalMinor * AGENT_TAKE_RATE),
    tierName: tier?.name ?? "Rescue kit",
    // The agent meets the customer in person: a first name, never more.
    customerName: view === "full" ? firstName(await ctx.db.get(r.userId), "Traveller") : null,
    regionName: region?.name ?? null,
    spotName: spot?.name ?? null,
    // Until the job is accepted, only the area of a delivery is shown.
    addressFormatted: view === "full" ? (address?.formatted ?? null) : null,
    destination: view === "full" || r.fulfillmentMode !== "delivery" ? exact : approximate(exact),
    agentId: r.agentId ?? null,
    assignedToMe: r.agentId === me,
    offer: view === "offer",
    qrCode: view === "full" ? (r.qrCode ?? null) : null,
  };
}

export const queue = userQuery({
  args: {},
  handler: async (ctx) => {
    const user = ctx.user;
    const scope = await scopeOf(ctx, user);
    const out = [];
    for (const status of QUEUE_STATES) {
      const rows = await ctx.db
        .query("reservations")
        .withIndex("by_tenant_status", (q) => q.eq("tenantId", user.tenantId).eq("status", status))
        .take(500);
      for (const r of rows) {
        const view = await visibility(ctx, user, scope, r);
        if (view !== null) out.push(await jobView(ctx, r, view, user._id));
      }
    }
    out.sort((a, b) => a.startAt - b.startAt);
    return out;
  },
});

export const getJob = userQuery({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, { reservationId }) => {
    const user = ctx.user;
    const r = await ctx.db.get(reservationId);
    const view = r === null ? null : await visibility(ctx, user, await scopeOf(ctx, user), r);
    if (r === null || view === null) notFound();
    const location =
      view === "full"
        ? await ctx.db
            .query("agentLocations")
            .withIndex("by_reservation", (q) => q.eq("reservationId", reservationId))
            .unique()
        : null;
    return {
      ...(await jobView(ctx, r, view, user._id)),
      timeline: view === "full" ? r.timeline.map((e) => ({ status: e.status, at: e.at, note: e.note ?? null })) : [],
      agentLocation: location === null ? null : { geo: location.geo, heading: location.heading ?? null, updatedAt: location.updatedAt },
    };
  },
});

export const acceptJob = staffMutation({
  permission: PERMISSIONS.ORDERS_FULFIL,
  audit: "partner.accept_job",
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, args) => {
    const actor = ctx.user;
    const r = await getInTenant(ctx, actor.tenantId, args.reservationId);
    if ((await visibility(ctx, actor, await scopeOf(ctx, actor), r)) === null) notFound();
    if (r.agentId !== undefined && r.agentId !== actor._id) throw new ConvexError({ code: "JOB_TAKEN" });
    if (!QUEUE_STATES.includes(r.status)) throw new ConvexError({ code: "JOB_NOT_OPEN", status: r.status });

    const patch: Partial<Doc<"reservations">> = { agentId: actor._id };
    // A confirmed delivery moves to dispatched on accept.
    if (r.status === "confirmed" && r.fulfillmentMode === "delivery") {
      patch.status = assertTransition(r.status, "dispatched");
      patch.timeline = [...r.timeline, { status: "dispatched", at: Date.now(), byUserId: actor._id, note: "Agent accepted" }];
    }
    await ctx.db.patch(r._id, patch);
    await ctx.audit({ entityType: "reservations", entityId: r._id });
    return { ok: true };
  },
});

export const advanceStatus = staffMutation({
  permission: PERMISSIONS.ORDERS_FULFIL,
  audit: "partner.advance_status",
  args: { reservationId: v.id("reservations"), to: reservationStatusValidator, note: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const actor = ctx.user;
    const r = await getInTenant(ctx, actor.tenantId, args.reservationId);
    // Only someone working this job (or the back office) may move it.
    const backOffice = await isOperationsStaff(ctx, actor);
    if (!backOffice && !(await isAssignedTo(ctx, actor, r))) notFound();
    if (!(backOffice ? BACK_OFFICE_TARGETS : AGENT_TARGETS).includes(args.to)) {
      throw new ConvexError({ code: "STATUS_NOT_ALLOWED_HERE", to: args.to });
    }
    const to = assertTransition(r.status, args.to);
    const note = optionalText(args.note, { field: "note", max: 300 });
    await ctx.db.patch(r._id, {
      status: to,
      timeline: [...r.timeline, { status: to, at: Date.now(), byUserId: actor._id, note }],
    });
    // Reflect on the physical kit when handed over / returned.
    if (r.physicalKitId !== undefined) {
      const kitState = to === "picked_up" || to === "active" ? "out" : to === "returned" ? "returned_dirty" : undefined;
      if (kitState !== undefined) await ctx.db.patch(r.physicalKitId, { state: kitState });
    }
    // Tell the customer.
    const message = STATUS_NOTE[to];
    if (message !== undefined) {
      await notify(ctx, { userId: r.userId, type: `reservation_${to}`, title: message.title, body: message.body, data: { reservationId: r._id } });
    }

    // On completion, settle the static parties (handler / returner / storage).
    // Idempotent — driver legs + servicer jobs already settled themselves.
    if (to === "completed") {
      const fresh = await ctx.db.get(r._id);
      if (fresh !== null) {
        await settleReservationParties(ctx, fresh);
        await creditReferrerOnFirstCompletion(ctx, fresh);
      }
    }
    await ctx.audit({ entityType: "reservations", entityId: r._id, metadata: { from: r.status, to } });
    return { ok: true, status: to };
  },
});

/**
 * A courier's position while they are moving a kit. Only the agent or driver
 * carrying this reservation may report it. Not audited: it is telemetry.
 */
export const broadcastLocation = staffMutation({
  permission: PERMISSIONS.TRACKING_BROADCAST,
  audit: null,
  args: { reservationId: v.id("reservations"), geo: geoArg, heading: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const actor = ctx.user;
    const r = await getInTenant(ctx, actor.tenantId, args.reservationId);
    const isMover = r.agentId === actor._id || r.deliveryDriverId === actor._id || r.returnDriverId === actor._id;
    if (!isMover) notFound();
    if (r.status === "completed" || r.status === "cancelled") throw new ConvexError({ code: "JOB_NOT_OPEN", status: r.status });
    const geo = latLng(args.geo, "geo");
    const heading = args.heading === undefined ? undefined : boundedNumber(args.heading, { field: "heading", min: 0, max: 360 });
    const existing = await ctx.db
      .query("agentLocations")
      .withIndex("by_reservation", (q) => q.eq("reservationId", args.reservationId))
      .unique();
    if (existing !== null) await ctx.db.patch(existing._id, { agentId: actor._id, geo, heading, updatedAt: Date.now() });
    else await ctx.db.insert("agentLocations", { agentId: actor._id, reservationId: args.reservationId, geo, heading, updatedAt: Date.now() });
    return { ok: true };
  },
});

/** The capabilities a provider can switch on and off themselves (the rest are set by the operator). */
const SELF_SERVICE = ["handover", "intake", "delivery", "pickup", "storage"] as const;
type SelfService = (typeof SELF_SERVICE)[number];
const capability = v.union(
  v.literal("handover"),
  v.literal("intake"),
  v.literal("delivery"),
  v.literal("pickup"),
  v.literal("storage"),
);

/** The caller's provider profile: type, capabilities (and which they may switch), rating, status. */
export const myProfile = userQuery({
  args: {},
  handler: async (ctx) => {
    const profile = ctx.user.providerProfile ?? null;
    const approved: readonly string[] = profile?.approvedCapabilities ?? profile?.capabilities ?? [];
    return {
      name: displayName(ctx.user, "Provider"),
      providerProfile: profile,
      selectableCapabilities: SELF_SERVICE.filter((c) => approved.includes(c)),
    };
  },
});

/**
 * A provider switches the services they offer on or off, pauses or resumes, and
 * updates their vehicle. They can only choose among what the operator approved
 * for them: nobody can give themselves a way to earn a new kind of fee.
 */
export const updateProfile = userMutation({
  args: {
    capabilities: v.optional(v.array(capability)),
    vehicle: v.optional(v.string()),
    paused: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    // The demo providers are shared by every visitor: one visitor pausing the
    // demo agent, or switching its services off, would empty the next one's queue.
    requireNotDemo(ctx.user);
    const profile = ctx.user.providerProfile;
    if (profile === undefined) throw new ConvexError({ code: "NOT_A_PROVIDER" });
    const approved: readonly string[] = profile.approvedCapabilities ?? profile.capabilities;
    let capabilities = profile.capabilities;
    if (args.capabilities !== undefined) {
      const wanted = [...new Set(args.capabilities)];
      const refused = wanted.filter((c) => !approved.includes(c));
      if (refused.length > 0) throw new ConvexError({ code: "CAPABILITY_NOT_APPROVED", capabilities: refused });
      // Keep the operator-managed capabilities (assembler, qc_inspector, …) as they are.
      const managed = profile.capabilities.filter((c) => !(SELF_SERVICE as readonly string[]).includes(c));
      capabilities = [...managed, ...(wanted as SelfService[])];
    }
    let status = profile.status;
    if (args.paused !== undefined && profile.status !== "pending") {
      // Going off duty and back on is the provider's own switch — unless the
      // operator paused them, which only the operator undoes.
      if (!args.paused && profile.pausedByOperator === true) throw new ConvexError({ code: "PAUSED_BY_OPERATOR" });
      status = args.paused ? "paused" : "active";
    }
    await ctx.db.patch(ctx.user._id, {
      providerProfile: {
        ...profile,
        // Remember what was approved before the provider narrows it.
        approvedCapabilities: profile.approvedCapabilities ?? [...profile.capabilities],
        capabilities,
        vehicle: args.vehicle === undefined ? profile.vehicle : optionalText(args.vehicle, { field: "vehicle", max: 60 }),
        status,
      },
    });
    return { ok: true };
  },
});

export const earnings = userQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("reservations")
      .withIndex("by_agent", (q) => q.eq("agentId", ctx.user._id))
      .take(2000);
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
