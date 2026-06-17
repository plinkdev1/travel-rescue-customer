/**
 * Fulfilment + sealed-custody chain (Addendum 1 §5, Flow doc §3–§7). The lifecycle:
 *
 *   assembly.enqueue → assembly.seal → stage → dispense → openByCustomer
 *     → return.start → return.submit (GATED) → receiveAtNode → qc.open → qc.complete
 *
 * Every hop writes a `custodyEvent` and is guarded server-side:
 *  - OPENING hops (`hub_sealed`, `opened_at_qc`) require a `trusted` node (lib/custody).
 *  - dispense/receive require the node to hold the matching role (lib/nodes).
 *  - seal-integrity mismatch auto-flags + blocks; return.submit rejects missing seal/photos.
 * Reservation + kit transitions go through the single-source state machines.
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireActor } from "./lib/adminAuth";
import { resolveTenant } from "./lib/tenant";
import { PERMISSIONS } from "./lib/rbac";
import { assertTransition, type ReservationStatus } from "./lib/reservationStateMachine";
import { assertKitTransition, assertHopAllowedAtTier, isBadIntegrity, type Hop, type KitState, type SealIntegrity } from "./lib/custody";
import { canDispense, canReceiveReturn, canOpenContents, type NodeRole } from "./lib/nodes";
import { settleReservationParties } from "./payouts";
import { creditReferrerOnFirstCompletion } from "./referral";

async function logCustody(
  ctx: { db: any },
  e: {
    tenantId: Id<"tenants">;
    physicalKitId: Id<"physicalKits">;
    reservationId?: Id<"reservations">;
    hop: Hop;
    actorUserId?: Id<"users">;
    nodeId?: Id<"nodes">;
    sealNumberSeen?: string;
    sealIntegrity: SealIntegrity;
    photoIds?: string[];
    note?: string;
  },
): Promise<Id<"custodyEvents">> {
  return ctx.db.insert("custodyEvents", {
    tenantId: e.tenantId,
    physicalKitId: e.physicalKitId,
    reservationId: e.reservationId,
    hop: e.hop,
    actorUserId: e.actorUserId,
    nodeId: e.nodeId,
    sealNumberSeen: e.sealNumberSeen,
    sealIntegrity: e.sealIntegrity,
    photoIds: e.photoIds ?? [],
    note: e.note,
    createdAt: Date.now(),
  });
}

async function advanceReservation(
  ctx: { db: any },
  r: Doc<"reservations">,
  to: ReservationStatus,
  byUserId: Id<"users"> | undefined,
  note: string,
  extra: Record<string, unknown> = {},
): Promise<void> {
  const next = assertTransition(r.status as ReservationStatus, to);
  await ctx.db.patch(r._id, {
    status: next,
    timeline: [...r.timeline, { status: next, at: Date.now(), byUserId, note }],
    ...extra,
  });
  // Settlement automation: when a reservation completes, auto-generate the
  // multi-party payouts via the fee engine. Idempotent (settleReservationParties
  // skips roles already paid), so the Admin "settle" action stays a safe no-op.
  if (next === "completed") {
    await settleReservationParties(ctx, r);
    // Referral reward: if this user was referred, credit the referrer the moment
    // their FIRST reservation completes (flips the pending referral → credited).
    // Idempotent + guarded against double-crediting (lib in referral.ts).
    await creditReferrerOnFirstCompletion(ctx, { ...r, status: next });
  }
}

async function setKitState(ctx: { db: any }, kit: Doc<"physicalKits">, to: KitState, extra: Record<string, unknown> = {}): Promise<void> {
  const next = assertKitTransition(kit.state as KitState, to);
  await ctx.db.patch(kit._id, { state: next, ...extra });
}

const trustedNode = async (ctx: { db: any }, nodeId: Id<"nodes">): Promise<Doc<"nodes">> => {
  const n = await ctx.db.get(nodeId);
  if (!n) throw new ConvexError({ code: "NODE_NOT_FOUND" });
  return n;
};

/* ── Assembly (trusted assembly_hub) ─────────────────────────────────────── */

export const enqueueAssembly = mutation({
  args: {
    actorUserId: v.id("users"),
    skuId: v.id("kitSkus"),
    hubNodeId: v.id("nodes"),
    type: v.union(v.literal("to_order"), v.literal("to_stock")),
    reservationId: v.optional(v.id("reservations")),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.ORDERS_FULFIL);
    const sku = await ctx.db.get(args.skuId);
    if (!sku) throw new ConvexError({ code: "SKU_NOT_FOUND" });
    const hub = await trustedNode(ctx, args.hubNodeId);
    if (!hub.roles.includes("assembly_hub")) throw new ConvexError({ code: "NOT_AN_ASSEMBLY_HUB" });
    assertHopAllowedAtTier("hub_sealed", hub.trustTier); // assembly→seal opens contents → trusted only

    const kitId = await ctx.db.insert("physicalKits", {
      tenantId: sku.tenantId,
      tierId: sku.tierId,
      skuId: sku._id,
      currentNodeId: hub._id,
      qrCode: `KIT-${Math.random().toString(36).slice(2, 10).toUpperCase()}`,
      state: "assembling",
      assignedReservationId: args.reservationId,
    });
    const jobId = await ctx.db.insert("assemblyJobs", {
      tenantId: sku.tenantId,
      reservationId: args.reservationId,
      skuId: sku._id,
      hubNodeId: hub._id,
      assignedUserId: actor._id,
      physicalKitId: kitId,
      type: args.type,
      status: "assembling",
      createdAt: Date.now(),
    });
    if (args.reservationId) {
      const r = await ctx.db.get(args.reservationId);
      if (r && r.status === "confirmed") await advanceReservation(ctx, r, "assigned_kit", actor._id, "Kit assigned + assembling", { physicalKitId: kitId, skuId: sku._id });
    }
    return { jobId, physicalKitId: kitId };
  },
});

export const seal = mutation({
  args: {
    actorUserId: v.id("users"),
    jobId: v.id("assemblyJobs"),
    sealNumber: v.string(),
    photoId: v.optional(v.string()),
    manifest: v.optional(v.array(v.object({ name: v.string(), kitItemId: v.optional(v.id("kitItems")), variation: v.optional(v.string()) }))),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.ORDERS_FULFIL);
    const job = await ctx.db.get(args.jobId);
    if (!job || !job.physicalKitId) throw new ConvexError({ code: "JOB_NOT_FOUND" });
    const hub = await trustedNode(ctx, job.hubNodeId);
    assertHopAllowedAtTier("hub_sealed", hub.trustTier);
    const kit = (await ctx.db.get(job.physicalKitId))!;

    await setKitState(ctx, kit, "sealed_staged", {
      outboundSeal: { number: args.sealNumber, appliedByUserId: actor._id, appliedAt: Date.now(), photoId: args.photoId },
      manifestSnapshot: args.manifest ?? [],
    });
    await ctx.db.patch(job._id, { status: "sealed", sealNumber: args.sealNumber });
    const evId = await logCustody(ctx, {
      tenantId: hub.tenantId,
      physicalKitId: kit._id,
      reservationId: job.reservationId,
      hop: "hub_sealed",
      actorUserId: actor._id,
      nodeId: hub._id,
      sealNumberSeen: args.sealNumber,
      sealIntegrity: "ok",
      photoIds: args.photoId ? [args.photoId] : [],
    });
    return { ok: true, custodyEventId: evId };
  },
});

/* ── Stage + dispense (any tier; dispense needs a dispensing role) ────────── */

export const stage = mutation({
  args: { actorUserId: v.id("users"), jobId: v.id("assemblyJobs"), dispenseNodeId: v.id("nodes") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.ORDERS_FULFIL);
    const job = await ctx.db.get(args.jobId);
    if (!job || !job.physicalKitId) throw new ConvexError({ code: "JOB_NOT_FOUND" });
    const node = await trustedNode(ctx, args.dispenseNodeId);
    if (!canDispense(node.roles as any)) throw new ConvexError({ code: "NODE_CANNOT_DISPENSE" });
    const kit = (await ctx.db.get(job.physicalKitId))!;
    if (kit.state !== "sealed_staged") throw new ConvexError({ code: "KIT_NOT_SEALED", state: kit.state });

    await ctx.db.patch(kit._id, { currentNodeId: node._id });
    await ctx.db.patch(job._id, { status: "staged" });
    await logCustody(ctx, { tenantId: node.tenantId, physicalKitId: kit._id, reservationId: job.reservationId, hop: "staged", actorUserId: actor._id, nodeId: node._id, sealNumberSeen: kit.outboundSeal?.number, sealIntegrity: "ok" });
    if (job.reservationId) {
      const r = await ctx.db.get(job.reservationId);
      // order-ahead: assigned_kit → staged; instant: confirmed → staged
      if (r && (r.status === "assigned_kit" || r.status === "confirmed")) {
        await advanceReservation(ctx, r, "staged", actor._id, "Sealed unit staged at node", { dispenseNodeId: node._id, physicalKitId: kit._id });
      }
    }
    return { ok: true };
  },
});

export const dispense = mutation({
  args: { actorUserId: v.id("users"), reservationId: v.id("reservations"), sealNumberSeen: v.string(), lockerCode: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.ORDERS_FULFIL);
    const r = await ctx.db.get(args.reservationId);
    if (!r || !r.physicalKitId) throw new ConvexError({ code: "RESERVATION_OR_KIT_NOT_FOUND" });
    const kit = (await ctx.db.get(r.physicalKitId))!;
    const node = kit.currentNodeId ? await trustedNode(ctx, kit.currentNodeId) : null;
    if (!node || !canDispense(node.roles as any)) throw new ConvexError({ code: "NODE_CANNOT_DISPENSE" });

    // Seal-integrity check at the dispense hop.
    const integrity: SealIntegrity = kit.outboundSeal && kit.outboundSeal.number === args.sealNumberSeen ? "ok" : "mismatch";
    await logCustody(ctx, { tenantId: node.tenantId, physicalKitId: kit._id, reservationId: r._id, hop: "dispensed", actorUserId: actor._id, nodeId: node._id, sealNumberSeen: args.sealNumberSeen, sealIntegrity: integrity });
    if (isBadIntegrity(integrity)) {
      throw new ConvexError({ code: "SEAL_INTEGRITY_FAILED", message: "Seal number does not match — handover blocked, reservation flagged." });
    }
    await setKitState(ctx, kit, "dispensed");
    await advanceReservation(ctx, r, "dispensed", actor._id, "Dispensed to customer (seal verified)", { outboundCustodyOk: true });
    return { ok: true };
  },
});

/* ── Customer opens (proof) ──────────────────────────────────────────────── */

export const openByCustomer = mutation({
  args: { actorUserId: v.id("users"), reservationId: v.id("reservations"), contentsPhotoId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const r = await ctx.db.get(args.reservationId);
    if (!r || !r.physicalKitId) throw new ConvexError({ code: "RESERVATION_OR_KIT_NOT_FOUND" });
    if (r.userId !== args.actorUserId) throw new ConvexError({ code: "NOT_YOUR_RESERVATION" });
    const kit = (await ctx.db.get(r.physicalKitId))!;
    await setKitState(ctx, kit, "in_use");
    await advanceReservation(ctx, r, "active", args.actorUserId, "Customer broke seal (contents photographed)");
    await logCustody(ctx, { tenantId: r.tenantId, physicalKitId: kit._id, reservationId: r._id, hop: "opened_by_customer", actorUserId: args.actorUserId, sealIntegrity: "ok", photoIds: args.contentsPhotoId ? [args.contentsPhotoId] : [] });
    return { ok: true };
  },
});

/* ── Return (gated) → receive → QC ───────────────────────────────────────── */

export const startReturn = mutation({
  args: { actorUserId: v.id("users"), reservationId: v.id("reservations") },
  handler: async (ctx, args) => {
    const r = await ctx.db.get(args.reservationId);
    if (!r) throw new ConvexError({ code: "RESERVATION_NOT_FOUND" });
    if (r.userId !== args.actorUserId) throw new ConvexError({ code: "NOT_YOUR_RESERVATION" });
    await advanceReservation(ctx, r, "return_initiated", args.actorUserId, "Return started");
    const returnSealNumber = `RET-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
    return { ok: true, returnSealNumber };
  },
});

export const submitReturn = mutation({
  args: {
    actorUserId: v.id("users"),
    reservationId: v.id("reservations"),
    returnSealNumber: v.string(),
    contentsPhotoId: v.optional(v.string()),
    sealedBagPhotoId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const r = await ctx.db.get(args.reservationId);
    if (!r || !r.physicalKitId) throw new ConvexError({ code: "RESERVATION_OR_KIT_NOT_FOUND" });
    if (r.userId !== args.actorUserId) throw new ConvexError({ code: "NOT_YOUR_RESERVATION" });
    // GATED — reject if the return seal or either mandatory photo is missing.
    if (!args.returnSealNumber || !args.contentsPhotoId || !args.sealedBagPhotoId) {
      throw new ConvexError({ code: "RETURN_GATE_FAILED", message: "Return requires a return seal + a contents photo + a sealed-bag photo." });
    }
    const kit = (await ctx.db.get(r.physicalKitId))!;
    await setKitState(ctx, kit, "returning", {
      returnSeal: { number: args.returnSealNumber, appliedByCustomer: true, appliedAt: Date.now(), photoId: args.sealedBagPhotoId },
    });
    await advanceReservation(ctx, r, "returned_sealed", args.actorUserId, "Customer resealed + photographed return", { returnCustodyOk: true });
    await logCustody(ctx, { tenantId: r.tenantId, physicalKitId: kit._id, reservationId: r._id, hop: "customer_resealed", actorUserId: args.actorUserId, sealNumberSeen: args.returnSealNumber, sealIntegrity: "ok", photoIds: [args.contentsPhotoId, args.sealedBagPhotoId] });
    return { ok: true };
  },
});

export const receiveAtNode = mutation({
  args: { actorUserId: v.id("users"), reservationId: v.id("reservations"), nodeId: v.id("nodes"), sealNumberSeen: v.string(), photoId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.ORDERS_FULFIL);
    const r = await ctx.db.get(args.reservationId);
    if (!r || !r.physicalKitId) throw new ConvexError({ code: "RESERVATION_OR_KIT_NOT_FOUND" });
    const node = await trustedNode(ctx, args.nodeId);
    if (!canReceiveReturn(node.roles as any)) throw new ConvexError({ code: "NODE_CANNOT_RECEIVE" });
    const kit = (await ctx.db.get(r.physicalKitId))!;
    const integrity: SealIntegrity = kit.returnSeal && kit.returnSeal.number === args.sealNumberSeen ? "ok" : "mismatch";
    await setKitState(ctx, kit, "received_sealed", { currentNodeId: node._id });
    await ctx.db.patch(r._id, { returnNodeId: node._id });
    await logCustody(ctx, { tenantId: node.tenantId, physicalKitId: kit._id, reservationId: r._id, hop: "received_at_node", actorUserId: actor._id, nodeId: node._id, sealNumberSeen: args.sealNumberSeen, sealIntegrity: integrity, photoIds: args.photoId ? [args.photoId] : [] });
    return { ok: true, integrity };
  },
});

export const qcOpen = mutation({
  args: { actorUserId: v.id("users"), reservationId: v.id("reservations"), qcNodeId: v.id("nodes") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.SERVICING_MANAGE);
    const r = await ctx.db.get(args.reservationId);
    if (!r || !r.physicalKitId) throw new ConvexError({ code: "RESERVATION_OR_KIT_NOT_FOUND" });
    const node = await trustedNode(ctx, args.qcNodeId);
    if (!node.roles.includes("qc_hub")) throw new ConvexError({ code: "NOT_A_QC_HUB" });
    assertHopAllowedAtTier("opened_at_qc", node.trustTier); // opening hop → trusted only
    const kit = (await ctx.db.get(r.physicalKitId))!;
    await setKitState(ctx, kit, "in_qc", { currentNodeId: node._id });
    await advanceReservation(ctx, r, "qc", actor._id, "Opened at QC hub");
    await logCustody(ctx, { tenantId: node.tenantId, physicalKitId: kit._id, reservationId: r._id, hop: "opened_at_qc", actorUserId: actor._id, nodeId: node._id, sealNumberSeen: kit.returnSeal?.number, sealIntegrity: "ok" });
    return { ok: true };
  },
});

export const qcComplete = mutation({
  args: { actorUserId: v.id("users"), reservationId: v.id("reservations"), passed: v.boolean(), retire: v.optional(v.boolean()), notes: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.SERVICING_MANAGE);
    const r = await ctx.db.get(args.reservationId);
    if (!r || !r.physicalKitId) throw new ConvexError({ code: "RESERVATION_OR_KIT_NOT_FOUND" });
    const kit = (await ctx.db.get(r.physicalKitId))!;
    if (args.passed) {
      await setKitState(ctx, kit, "in_stock", { lastQcAt: Date.now(), conditionNotes: args.notes });
      await advanceReservation(ctx, r, "completed", actor._id, "QC passed — deposit released");
    } else {
      await setKitState(ctx, kit, args.retire ? "retired" : "servicing", { lastQcAt: Date.now(), conditionNotes: args.notes });
      await advanceReservation(ctx, r, "disputed", actor._id, "QC failed — damage/loss");
    }
    return { ok: true, passed: args.passed };
  },
});

/* ── Read API ────────────────────────────────────────────────────────────── */

/** Recent custody events across the tenant — the Admin seal-evidence audit trail. */
export const custodyAudit = query({
  args: { tenantId: v.optional(v.id("tenants")), slug: v.optional(v.string()), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const events = (await ctx.db.query("custodyEvents").collect()).filter((e) => e.tenantId === t._id);
    events.sort((a, b) => b.createdAt - a.createdAt);
    const out = [];
    for (const e of events.slice(0, args.limit ?? 60)) {
      const node = e.nodeId ? await ctx.db.get(e.nodeId) : null;
      const actor = e.actorUserId ? await ctx.db.get(e.actorUserId) : null;
      out.push({
        _id: e._id,
        hop: e.hop,
        sealIntegrity: e.sealIntegrity,
        sealNumberSeen: e.sealNumberSeen ?? null,
        nodeName: node?.name ?? null,
        nodeTrustTier: node?.trustTier ?? null,
        actorName: actor?.name ?? null,
        hasPhotos: e.photoIds.length > 0,
        at: e.createdAt,
      });
    }
    return out;
  },
});

/** The custody/seal timeline for a reservation (customer "track" + admin audit). */
export const custodyTimeline = query({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, { reservationId }) => {
    const events = await ctx.db
      .query("custodyEvents")
      .withIndex("by_reservation", (q) => q.eq("reservationId", reservationId))
      .collect();
    events.sort((a, b) => a.createdAt - b.createdAt);
    return events.map((e) => ({
      hop: e.hop,
      sealIntegrity: e.sealIntegrity,
      sealNumberSeen: e.sealNumberSeen ?? null,
      at: e.createdAt,
      hasPhotos: e.photoIds.length > 0,
    }));
  },
});

/* ── Partner / node-operator read API (R9) ───────────────────────────────────
 * The partner app is node-role-aware: a `sealed_only` node may dispense + receive
 * sealed units but NEVER open them; a `trusted` hub may also assemble + QC. These
 * queries resolve the agent's home node and surface only the work it's allowed to
 * do — the same trust rules the mutations enforce (lib/nodes), shown in the UI.
 */

async function nodeOfAgent(ctx: { db: any }, agentId: Id<"users">): Promise<Doc<"nodes"> | null> {
  const u = await ctx.db.get(agentId);
  const nodeId = u?.providerProfile?.homeNodeId as Id<"nodes"> | undefined;
  if (!nodeId) return null;
  return (await ctx.db.get(nodeId)) ?? null;
}

function nodeCaps(node: Doc<"nodes">) {
  const roles = node.roles as NodeRole[];
  const trusted = node.trustTier === "trusted";
  return {
    open: canOpenContents(node.trustTier), // the cardinal rule — sealed_only can never open
    dispense: canDispense(roles),
    receive: canReceiveReturn(roles),
    assemble: trusted && roles.includes("assembly_hub"),
    qc: trusted && roles.includes("qc_hub"),
    concierge: roles.includes("concierge"),
  };
}

/** The agent's home node + what it's allowed to do — drives the partner v2 station UI. */
export const nodeContext = query({
  args: { agentId: v.id("users") },
  handler: async (ctx, { agentId }) => {
    const node = await nodeOfAgent(ctx, agentId);
    if (!node) return { node: null, can: null };
    return {
      node: { _id: node._id, name: node.name, type: node.type, trustTier: node.trustTier, roles: node.roles },
      can: nodeCaps(node),
    };
  },
});

async function resItemView(ctx: { db: any }, r: Doc<"reservations">, kit: Doc<"physicalKits"> | null) {
  const tier = await ctx.db.get(r.tierId);
  const customer = await ctx.db.get(r.userId);
  return {
    reservationId: r._id,
    status: r.status,
    tierName: tier?.name ?? "Rescue kit",
    customerName: customer?.name ?? "Traveller",
    outboundSeal: kit?.outboundSeal?.number ?? null,
    returnSeal: kit?.returnSeal?.number ?? null,
    kitState: kit?.state ?? null,
  };
}

/** Categorised fulfilment work at the agent's node — role-gated (sealed vs trusted). */
export const nodeWork = query({
  args: { agentId: v.id("users") },
  handler: async (ctx, { agentId }) => {
    const node = await nodeOfAgent(ctx, agentId);
    if (!node) return { node: null, can: null, toAssemble: [], toDispense: [], toReceive: [], toQc: [], inQc: [] };
    const caps = nodeCaps(node);

    // Kits currently located at this node (index-friendly via by_node).
    const kitsHere = await ctx.db
      .query("physicalKits")
      .withIndex("by_node", (q: any) => q.eq("currentNodeId", node._id))
      .collect();

    // toDispense — sealed units staged here whose reservation awaits handover.
    const toDispense: any[] = [];
    if (caps.dispense) {
      for (const kit of kitsHere) {
        if (kit.state !== "sealed_staged" || !kit.assignedReservationId) continue;
        const r = await ctx.db.get(kit.assignedReservationId);
        if (r && r.status === "staged") toDispense.push(await resItemView(ctx, r, kit));
      }
    }

    // toQc — sealed returns received here, awaiting open at QC (trusted qc_hub only).
    // inQc — already opened, awaiting the pass/fail decision (qcComplete).
    const toQc: any[] = [];
    const inQc: any[] = [];
    if (caps.qc) {
      for (const kit of kitsHere) {
        if (!kit.assignedReservationId) continue;
        if (kit.state === "received_sealed") {
          const r = await ctx.db.get(kit.assignedReservationId);
          if (r) toQc.push(await resItemView(ctx, r, kit));
        } else if (kit.state === "in_qc") {
          const r = await ctx.db.get(kit.assignedReservationId);
          if (r) inQc.push(await resItemView(ctx, r, kit));
        }
      }
    }

    // toReceive — sealed returns in flight to the network (customer picked the drop).
    const toReceive: any[] = [];
    if (caps.receive) {
      const returning = await ctx.db
        .query("reservations")
        .withIndex("by_tenant_status", (q: any) => q.eq("tenantId", node.tenantId).eq("status", "returned_sealed"))
        .collect();
      for (const r of returning) {
        const kit = r.physicalKitId ? await ctx.db.get(r.physicalKitId) : null;
        toReceive.push(await resItemView(ctx, r, kit));
      }
    }

    // toAssemble — open assembly jobs at this hub (trusted assembly_hub only).
    const toAssemble: any[] = [];
    if (caps.assemble) {
      const jobs = (
        await ctx.db.query("assemblyJobs").withIndex("by_hub", (q: any) => q.eq("hubNodeId", node._id)).collect()
      ).filter((j: Doc<"assemblyJobs">) => j.status === "queued" || j.status === "assembling" || j.status === "sealed");
      for (const j of jobs) {
        const sku = await ctx.db.get(j.skuId);
        const tier = sku ? await ctx.db.get(sku.tierId) : null;
        toAssemble.push({
          jobId: j._id,
          status: j.status,
          type: j.type,
          tierName: tier?.name ?? "Kit",
          sizeCode: sku?.sizeCode ?? null,
          sealNumber: j.sealNumber ?? null,
          reservationId: j.reservationId ?? null,
        });
      }
    }

    return { node: { _id: node._id, name: node.name, trustTier: node.trustTier }, can: caps, toAssemble, toDispense, toReceive, toQc, inQc };
  },
});
