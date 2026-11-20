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
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import {
  firstName,
  getInTenant,
  homeNodeOf,
  isOperationsStaff,
  requireNodeAccess,
  requireOwnReservation,
  requireReservation,
} from "./lib/access";
import { assertHopAllowedAtTier, assertKitTransition, isBadIntegrity, type Hop, type KitState, type SealIntegrity } from "./lib/custody";
import { staffMutation, staffQuery, userMutation, userQuery } from "./lib/functions";
import { canDispense, canOpenContents, canReceiveReturn, type NodeRole } from "./lib/nodes";
import { randomCode } from "./lib/random";
import { PERMISSIONS } from "./lib/rbac";
import { assertTransition, type ReservationStatus } from "./lib/reservationStateMachine";
import { userCan } from "./lib/session";
import { boundedList, boundedText, optionalText, pageSize } from "./lib/validators";
import { settleReservationParties } from "./payouts";
import { creditReferrerOnFirstCompletion } from "./referral";

const MAX_SEAL_ATTEMPTS = 3;

/** A seal number as printed on the tamper seal. */
const sealNumber = (value: string, field = "sealNumber") => boundedText(value, { field, min: 3, max: 40 });
/** A photo reference (a storage id or URL), kept as evidence. */
const photoRef = (value: string | undefined, field: string) => optionalText(value, { field, max: 300 });

async function logCustody(
  ctx: MutationCtx,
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
  return await ctx.db.insert("custodyEvents", {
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
  ctx: MutationCtx,
  r: Doc<"reservations">,
  to: ReservationStatus,
  byUserId: Id<"users"> | undefined,
  note: string,
  extra: Partial<Doc<"reservations">> = {},
): Promise<void> {
  const next = assertTransition(r.status, to);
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
    await creditReferrerOnFirstCompletion(ctx, { ...r, status: next });
  }
}

async function setKitState(ctx: MutationCtx, kit: Doc<"physicalKits">, to: KitState, extra: Partial<Doc<"physicalKits">> = {}): Promise<void> {
  const next = assertKitTransition(kit.state as KitState, to);
  await ctx.db.patch(kit._id, { state: next, ...extra });
}

/** The kit of a reservation of the caller's tenant; RESERVATION_OR_KIT_NOT_FOUND if it has none yet. */
async function kitOf(ctx: QueryCtx, r: Doc<"reservations">): Promise<Doc<"physicalKits">> {
  const kit = r.physicalKitId !== undefined ? await ctx.db.get(r.physicalKitId) : null;
  if (kit === null || kit.tenantId !== r.tenantId) throw new ConvexError({ code: "RESERVATION_OR_KIT_NOT_FOUND" });
  return kit;
}

/** An assembly job of the caller's tenant, with its kit. */
async function jobWithKit(ctx: QueryCtx, tenantId: Id<"tenants">, jobId: Id<"assemblyJobs">) {
  const job = await getInTenant(ctx, tenantId, jobId);
  const kit = job.physicalKitId !== undefined ? await ctx.db.get(job.physicalKitId) : null;
  if (kit === null) throw new ConvexError({ code: "JOB_NOT_FOUND" });
  return { job, kit };
}

/* ── Assembly (trusted assembly_hub) ─────────────────────────────────────── */

export const enqueueAssembly = staffMutation({
  permission: PERMISSIONS.ORDERS_FULFIL,
  audit: "fulfilment.assembly_enqueue",
  args: {
    skuId: v.id("kitSkus"),
    hubNodeId: v.id("nodes"),
    type: v.union(v.literal("to_order"), v.literal("to_stock")),
    reservationId: v.optional(v.id("reservations")),
  },
  handler: async (ctx, args) => {
    const actor = ctx.user;
    const sku = await getInTenant(ctx, actor.tenantId, args.skuId);
    const hub = await requireNodeAccess(ctx, actor, args.hubNodeId);
    if (!hub.roles.includes("assembly_hub")) throw new ConvexError({ code: "NOT_AN_ASSEMBLY_HUB" });
    assertHopAllowedAtTier("hub_sealed", hub.trustTier); // assembly→seal opens contents → trusted only
    const reservation = args.reservationId !== undefined ? await getInTenant(ctx, actor.tenantId, args.reservationId) : null;

    const kitId = await ctx.db.insert("physicalKits", {
      tenantId: actor.tenantId,
      tierId: sku.tierId,
      skuId: sku._id,
      currentNodeId: hub._id,
      qrCode: `KIT-${randomCode(8)}`,
      state: "assembling",
      assignedReservationId: reservation?._id,
    });
    const jobId = await ctx.db.insert("assemblyJobs", {
      tenantId: actor.tenantId,
      reservationId: reservation?._id,
      skuId: sku._id,
      hubNodeId: hub._id,
      assignedUserId: actor._id,
      physicalKitId: kitId,
      type: args.type,
      status: "assembling",
      createdAt: Date.now(),
    });
    if (reservation !== null && reservation.status === "confirmed") {
      await advanceReservation(ctx, reservation, "assigned_kit", actor._id, "Kit assigned + assembling", { physicalKitId: kitId, skuId: sku._id });
    }
    await ctx.audit({ entityType: "assemblyJobs", entityId: jobId, metadata: { hubNodeId: hub._id, reservationId: reservation?._id ?? null } });
    return { jobId, physicalKitId: kitId };
  },
});

export const seal = staffMutation({
  permission: PERMISSIONS.ORDERS_FULFIL,
  audit: "fulfilment.seal",
  args: {
    jobId: v.id("assemblyJobs"),
    sealNumber: v.string(),
    photoId: v.optional(v.string()),
    manifest: v.optional(v.array(v.object({ name: v.string(), kitItemId: v.optional(v.id("kitItems")), variation: v.optional(v.string()) }))),
  },
  handler: async (ctx, args) => {
    const actor = ctx.user;
    const { job, kit } = await jobWithKit(ctx, actor.tenantId, args.jobId);
    const hub = await requireNodeAccess(ctx, actor, job.hubNodeId);
    assertHopAllowedAtTier("hub_sealed", hub.trustTier);
    const number = sealNumber(args.sealNumber);
    const photoId = photoRef(args.photoId, "photoId");
    const manifest = boundedList(args.manifest ?? [], { field: "manifest", max: 60 }).map((line) => ({
      name: boundedText(line.name, { field: "manifest.name", min: 1, max: 120 }),
      kitItemId: line.kitItemId,
      variation: optionalText(line.variation, { field: "manifest.variation", max: 60 }),
    }));

    await setKitState(ctx, kit, "sealed_staged", {
      outboundSeal: { number, appliedByUserId: actor._id, appliedAt: Date.now(), photoId },
      manifestSnapshot: manifest,
    });
    await ctx.db.patch(job._id, { status: "sealed", sealNumber: number });
    const custodyEventId = await logCustody(ctx, {
      tenantId: hub.tenantId,
      physicalKitId: kit._id,
      reservationId: job.reservationId,
      hop: "hub_sealed",
      actorUserId: actor._id,
      nodeId: hub._id,
      sealNumberSeen: number,
      sealIntegrity: "ok",
      photoIds: photoId !== undefined ? [photoId] : [],
    });
    await ctx.audit({ entityType: "physicalKits", entityId: kit._id, metadata: { sealNumber: number, hubNodeId: hub._id } });
    return { ok: true, custodyEventId };
  },
});

/* ── Stage + dispense (any tier; dispense needs a dispensing role) ────────── */

export const stage = staffMutation({
  permission: PERMISSIONS.ORDERS_FULFIL,
  audit: "fulfilment.stage",
  args: { jobId: v.id("assemblyJobs"), dispenseNodeId: v.id("nodes") },
  handler: async (ctx, args) => {
    const actor = ctx.user;
    const { job, kit } = await jobWithKit(ctx, actor.tenantId, args.jobId);
    // Whoever stages must work at the hub the kit leaves from; the destination
    // only has to be a node of the same tenant that can dispense.
    await requireNodeAccess(ctx, actor, job.hubNodeId);
    const node = await getInTenant(ctx, actor.tenantId, args.dispenseNodeId);
    if (!canDispense(node.roles as NodeRole[])) throw new ConvexError({ code: "NODE_CANNOT_DISPENSE" });
    if (kit.state !== "sealed_staged") throw new ConvexError({ code: "KIT_NOT_SEALED", state: kit.state });

    await ctx.db.patch(kit._id, { currentNodeId: node._id });
    await ctx.db.patch(job._id, { status: "staged" });
    await logCustody(ctx, { tenantId: node.tenantId, physicalKitId: kit._id, reservationId: job.reservationId, hop: "staged", actorUserId: actor._id, nodeId: node._id, sealNumberSeen: kit.outboundSeal?.number, sealIntegrity: "ok" });
    if (job.reservationId !== undefined) {
      const r = await ctx.db.get(job.reservationId);
      // order-ahead: assigned_kit → staged; instant: confirmed → staged
      if (r !== null && (r.status === "assigned_kit" || r.status === "confirmed")) {
        await advanceReservation(ctx, r, "staged", actor._id, "Sealed unit staged at node", { dispenseNodeId: node._id, physicalKitId: kit._id });
      }
    }
    await ctx.audit({ entityType: "physicalKits", entityId: kit._id, metadata: { dispenseNodeId: node._id } });
    return { ok: true };
  },
});

export const dispense = staffMutation({
  permission: PERMISSIONS.ORDERS_FULFIL,
  audit: "fulfilment.dispense",
  args: { reservationId: v.id("reservations"), sealNumberSeen: v.string(), lockerCode: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const actor = ctx.user;
    const r = await getInTenant(ctx, actor.tenantId, args.reservationId);
    const kit = await kitOf(ctx, r);
    if (kit.currentNodeId === undefined) throw new ConvexError({ code: "NODE_CANNOT_DISPENSE" });
    // Only someone who works where the kit is can hand it over.
    const node = await requireNodeAccess(ctx, actor, kit.currentNodeId);
    if (!canDispense(node.roles as NodeRole[])) throw new ConvexError({ code: "NODE_CANNOT_DISPENSE" });
    const seen = sealNumber(args.sealNumberSeen, "sealNumberSeen");

    // A seal number is read off the bag, not guessed: after a few wrong ones the
    // handover is locked until the back office looks at it.
    const earlier = await ctx.db.query("custodyEvents").withIndex("by_reservation", (q) => q.eq("reservationId", r._id)).collect();
    const failures = earlier.filter((e) => e.hop === "dispensed" && isBadIntegrity(e.sealIntegrity)).length;
    if (failures >= MAX_SEAL_ATTEMPTS && !(await isOperationsStaff(ctx, actor))) {
      await ctx.audit({ entityType: "reservations", entityId: r._id, metadata: { blocked: "SEAL_ATTEMPTS_EXCEEDED", nodeId: node._id } });
      return { ok: false as const, code: "SEAL_ATTEMPTS_EXCEEDED" as const };
    }

    // Seal-integrity check at the dispense hop.
    const integrity: SealIntegrity = kit.outboundSeal !== undefined && kit.outboundSeal.number === seen ? "ok" : "mismatch";
    if (isBadIntegrity(integrity)) {
      // Refusing the handover must not erase the evidence that it was attempted,
      // so the mismatch is reported in the result rather than thrown (a throw
      // would roll the custody event back with everything else).
      await logCustody(ctx, { tenantId: node.tenantId, physicalKitId: kit._id, reservationId: r._id, hop: "dispensed", actorUserId: actor._id, nodeId: node._id, sealNumberSeen: seen, sealIntegrity: integrity, note: "Handover blocked: seal number does not match" });
      await ctx.audit({ entityType: "reservations", entityId: r._id, metadata: { blocked: "SEAL_INTEGRITY_FAILED", nodeId: node._id } });
      return { ok: false as const, code: "SEAL_INTEGRITY_FAILED" as const };
    }
    await logCustody(ctx, { tenantId: node.tenantId, physicalKitId: kit._id, reservationId: r._id, hop: "dispensed", actorUserId: actor._id, nodeId: node._id, sealNumberSeen: seen, sealIntegrity: integrity });
    await setKitState(ctx, kit, "dispensed");
    await advanceReservation(ctx, r, "dispensed", actor._id, "Dispensed to customer (seal verified)", { outboundCustodyOk: true });
    await ctx.audit({ entityType: "reservations", entityId: r._id, metadata: { nodeId: node._id } });
    return { ok: true as const };
  },
});

/* ── Customer opens (proof) ──────────────────────────────────────────────── */

export const openByCustomer = userMutation({
  args: { reservationId: v.id("reservations"), contentsPhotoId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const r = await requireOwnReservation(ctx, ctx.user, args.reservationId);
    const kit = await kitOf(ctx, r);
    const photoId = photoRef(args.contentsPhotoId, "contentsPhotoId");
    await setKitState(ctx, kit, "in_use");
    await advanceReservation(ctx, r, "active", ctx.user._id, "Customer broke seal (contents photographed)");
    await logCustody(ctx, { tenantId: r.tenantId, physicalKitId: kit._id, reservationId: r._id, hop: "opened_by_customer", actorUserId: ctx.user._id, sealIntegrity: "ok", photoIds: photoId !== undefined ? [photoId] : [] });
    return { ok: true };
  },
});

/* ── Return (gated) → receive → QC ───────────────────────────────────────── */

export const startReturn = userMutation({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, args) => {
    const r = await requireOwnReservation(ctx, ctx.user, args.reservationId);
    await advanceReservation(ctx, r, "return_initiated", ctx.user._id, "Return started");
    return { ok: true, returnSealNumber: `RET-${randomCode(8)}` };
  },
});

export const submitReturn = userMutation({
  args: {
    reservationId: v.id("reservations"),
    returnSealNumber: v.string(),
    contentsPhotoId: v.optional(v.string()),
    sealedBagPhotoId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const r = await requireOwnReservation(ctx, ctx.user, args.reservationId);
    const kit = await kitOf(ctx, r);
    const contentsPhotoId = photoRef(args.contentsPhotoId, "contentsPhotoId");
    const sealedBagPhotoId = photoRef(args.sealedBagPhotoId, "sealedBagPhotoId");
    // GATED — reject if the return seal or either mandatory photo is missing.
    if (args.returnSealNumber.trim() === "" || contentsPhotoId === undefined || sealedBagPhotoId === undefined) {
      throw new ConvexError({ code: "RETURN_GATE_FAILED", message: "Return requires a return seal + a contents photo + a sealed-bag photo." });
    }
    const number = sealNumber(args.returnSealNumber, "returnSealNumber");
    await setKitState(ctx, kit, "returning", {
      returnSeal: { number, appliedByCustomer: true, appliedAt: Date.now(), photoId: sealedBagPhotoId },
    });
    await advanceReservation(ctx, r, "returned_sealed", ctx.user._id, "Customer resealed + photographed return", { returnCustodyOk: true });
    await logCustody(ctx, { tenantId: r.tenantId, physicalKitId: kit._id, reservationId: r._id, hop: "customer_resealed", actorUserId: ctx.user._id, sealNumberSeen: number, sealIntegrity: "ok", photoIds: [contentsPhotoId, sealedBagPhotoId] });
    return { ok: true };
  },
});

export const receiveAtNode = staffMutation({
  permission: PERMISSIONS.ORDERS_FULFIL,
  audit: "fulfilment.receive",
  args: { reservationId: v.id("reservations"), nodeId: v.id("nodes"), sealNumberSeen: v.string(), photoId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const actor = ctx.user;
    const r = await getInTenant(ctx, actor.tenantId, args.reservationId);
    const kit = await kitOf(ctx, r);
    const node = await requireNodeAccess(ctx, actor, args.nodeId);
    if (!canReceiveReturn(node.roles as NodeRole[])) throw new ConvexError({ code: "NODE_CANNOT_RECEIVE" });
    const seen = sealNumber(args.sealNumberSeen, "sealNumberSeen");
    const photoId = photoRef(args.photoId, "photoId");
    const integrity: SealIntegrity = kit.returnSeal !== undefined && kit.returnSeal.number === seen ? "ok" : "mismatch";
    await setKitState(ctx, kit, "received_sealed", { currentNodeId: node._id });
    // A seal that does not match is evidence the bag was opened on the way back:
    // the kit is taken in, but the booking can no longer simply complete.
    await ctx.db.patch(r._id, { returnNodeId: node._id, returnCustodyOk: isBadIntegrity(integrity) ? false : r.returnCustodyOk });
    await logCustody(ctx, { tenantId: node.tenantId, physicalKitId: kit._id, reservationId: r._id, hop: "received_at_node", actorUserId: actor._id, nodeId: node._id, sealNumberSeen: seen, sealIntegrity: integrity, photoIds: photoId !== undefined ? [photoId] : [] });
    await ctx.audit({ entityType: "reservations", entityId: r._id, metadata: { nodeId: node._id, integrity } });
    return { ok: true, integrity };
  },
});

export const qcOpen = staffMutation({
  permission: PERMISSIONS.SERVICING_MANAGE,
  audit: "fulfilment.qc_open",
  args: { reservationId: v.id("reservations"), qcNodeId: v.id("nodes") },
  handler: async (ctx, args) => {
    const actor = ctx.user;
    const r = await getInTenant(ctx, actor.tenantId, args.reservationId);
    const kit = await kitOf(ctx, r);
    const node = await requireNodeAccess(ctx, actor, args.qcNodeId);
    if (!node.roles.includes("qc_hub")) throw new ConvexError({ code: "NOT_A_QC_HUB" });
    assertHopAllowedAtTier("opened_at_qc", node.trustTier); // opening hop → trusted only
    await setKitState(ctx, kit, "in_qc", { currentNodeId: node._id });
    await advanceReservation(ctx, r, "qc", actor._id, "Opened at QC hub");
    await logCustody(ctx, { tenantId: node.tenantId, physicalKitId: kit._id, reservationId: r._id, hop: "opened_at_qc", actorUserId: actor._id, nodeId: node._id, sealNumberSeen: kit.returnSeal?.number, sealIntegrity: "ok" });
    await ctx.audit({ entityType: "reservations", entityId: r._id, metadata: { nodeId: node._id } });
    return { ok: true };
  },
});

export const qcComplete = staffMutation({
  permission: PERMISSIONS.SERVICING_MANAGE,
  audit: "fulfilment.qc_complete",
  args: { reservationId: v.id("reservations"), passed: v.boolean(), retire: v.optional(v.boolean()), notes: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const actor = ctx.user;
    const r = await getInTenant(ctx, actor.tenantId, args.reservationId);
    const kit = await kitOf(ctx, r);
    // The verdict is given where the kit was opened.
    if (kit.currentNodeId === undefined) throw new ConvexError({ code: "NOT_A_QC_HUB" });
    const node = await requireNodeAccess(ctx, actor, kit.currentNodeId);
    const notes = optionalText(args.notes, { field: "notes", max: 1000, multiline: true });
    // After a broken or mismatched return seal, "passed" releases the deposit and
    // pays everyone — that is a back-office decision, not the inspector's alone.
    if (args.passed && r.returnCustodyOk === false && !(await userCan(ctx, actor, PERMISSIONS.DEPOSIT_MANAGE))) {
      throw new ConvexError({ code: "CUSTODY_REVIEW_REQUIRED" });
    }
    if (args.passed) {
      await setKitState(ctx, kit, "in_stock", { lastQcAt: Date.now(), conditionNotes: notes });
      await advanceReservation(ctx, r, "completed", actor._id, "QC passed — deposit released");
    } else {
      await setKitState(ctx, kit, args.retire ? "retired" : "servicing", { lastQcAt: Date.now(), conditionNotes: notes });
      await advanceReservation(ctx, r, "disputed", actor._id, "QC failed — damage/loss");
    }
    await ctx.audit({ entityType: "reservations", entityId: r._id, metadata: { passed: args.passed, retire: args.retire ?? false, nodeId: node._id } });
    return { ok: true, passed: args.passed };
  },
});

/* ── Read API ────────────────────────────────────────────────────────────── */

/** Recent custody events across the tenant — the Admin seal-evidence audit trail. */
export const custodyAudit = staffQuery({
  permission: PERMISSIONS.AUDIT_READ,
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const events = await ctx.db
      .query("custodyEvents")
      .withIndex("by_tenant_created", (q) => q.eq("tenantId", ctx.user.tenantId))
      .order("desc")
      .take(pageSize(args.limit, 200, 60));
    const out = [];
    for (const e of events) {
      const node = e.nodeId !== undefined ? await ctx.db.get(e.nodeId) : null;
      const actor = e.actorUserId !== undefined ? await ctx.db.get(e.actorUserId) : null;
      out.push({
        _id: e._id,
        hop: e.hop,
        sealIntegrity: e.sealIntegrity,
        sealNumberSeen: e.sealNumberSeen ?? null,
        reservationId: e.reservationId ?? null,
        nodeName: node?.name ?? null,
        nodeTrustTier: node?.trustTier ?? null,
        actorName: actor?.name ?? null,
        hasPhotos: e.photoIds.length > 0,
        note: e.note ?? null,
        at: e.createdAt,
      });
    }
    return out;
  },
});

/** The custody/seal timeline of a reservation — for its customer, the providers on it, and the back office. */
export const custodyTimeline = userQuery({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, { reservationId }) => {
    const { relation } = await requireReservation(ctx, ctx.user, reservationId);
    // Seal numbers are for the customer — who checks the bag they are handed
    // against them — and for the back office. A provider with work on the
    // booking sees that each hop happened and whether the seal held, not the
    // number they are about to be asked for.
    const showSeals = relation !== "assigned" || (await userCan(ctx, ctx.user, PERMISSIONS.AUDIT_READ));
    const events = await ctx.db
      .query("custodyEvents")
      .withIndex("by_reservation", (q) => q.eq("reservationId", reservationId))
      .collect();
    events.sort((a, b) => a.createdAt - b.createdAt);
    return events.map((e) => ({
      hop: e.hop,
      sealIntegrity: e.sealIntegrity,
      sealNumberSeen: showSeals ? (e.sealNumberSeen ?? null) : null,
      at: e.createdAt,
      hasPhotos: e.photoIds.length > 0,
    }));
  },
});

/* ── Node staff read API ─────────────────────────────────────────────────────
 * The partner app is node-role-aware: a `sealed_only` node may dispense + receive
 * sealed units but NEVER open them; a `trusted` hub may also assemble + QC. These
 * queries show the caller the node they work at and only the work it is allowed
 * to do — the same trust rules the mutations enforce (lib/nodes).
 */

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

/** The node the caller works at + what it may do — drives the partner station UI. */
export const nodeContext = userQuery({
  args: {},
  handler: async (ctx) => {
    const node = await homeNodeOf(ctx, ctx.user);
    if (node === null) return { node: null, can: null };
    return {
      // Its region and position let the app offer the nearest hand-over points when a kit is sent on.
      node: {
        _id: node._id,
        name: node.name,
        type: node.type,
        trustTier: node.trustTier,
        roles: node.roles,
        serviceRegionId: node.serviceRegionId,
        geo: node.geo,
      },
      can: nodeCaps(node),
    };
  },
});

async function workItem(ctx: QueryCtx, viewer: Doc<"users">, r: Doc<"reservations">, kit: Doc<"physicalKits"> | null) {
  const tier = await ctx.db.get(r.tierId);
  // The number on a seal is what the person holding the bag reads off it and
  // types or scans. If the app showed them the number on file, "the seal
  // matches" would be a tap rather than a check — so it is never sent to the
  // people doing the checking. A demo account has no bag to read, so it gets the
  // number as a stand-in for one.
  const standIn = viewer.isDemo === true;
  return {
    reservationId: r._id,
    status: r.status,
    tierName: tier?.name ?? "Rescue kit",
    // Node staff see who to hand the kit to by first name only.
    customerName: firstName(await ctx.db.get(r.userId), "Traveller"),
    hasOutboundSeal: kit?.outboundSeal !== undefined,
    hasReturnSeal: kit?.returnSeal !== undefined,
    demoOutboundSeal: standIn ? (kit?.outboundSeal?.number ?? null) : null,
    demoReturnSeal: standIn ? (kit?.returnSeal?.number ?? null) : null,
    kitState: kit?.state ?? null,
  };
}

type WorkItem = Awaited<ReturnType<typeof workItem>>;

/** Categorised fulfilment work at the caller's node — role-gated (sealed vs trusted). */
export const nodeWork = userQuery({
  args: {},
  handler: async (ctx) => {
    const node = await homeNodeOf(ctx, ctx.user);
    if (node === null) return { node: null, can: null, toAssemble: [], toDispense: [], toReceive: [], toQc: [], inQc: [] };
    const caps = nodeCaps(node);

    // Kits currently located at this node.
    const kitsHere = await ctx.db
      .query("physicalKits")
      .withIndex("by_node", (q) => q.eq("currentNodeId", node._id))
      .collect();

    // toDispense — sealed units staged here whose reservation awaits handover.
    const toDispense: WorkItem[] = [];
    if (caps.dispense) {
      for (const kit of kitsHere) {
        if (kit.state !== "sealed_staged" || kit.assignedReservationId === undefined) continue;
        const r = await ctx.db.get(kit.assignedReservationId);
        if (r !== null && r.status === "staged") toDispense.push(await workItem(ctx, ctx.user, r, kit));
      }
    }

    // toQc — sealed returns received here, awaiting open at QC (trusted qc_hub only).
    // inQc — already opened, awaiting the pass/fail decision (qcComplete).
    const toQc: WorkItem[] = [];
    const inQc: WorkItem[] = [];
    if (caps.qc) {
      for (const kit of kitsHere) {
        if (kit.assignedReservationId === undefined) continue;
        if (kit.state !== "received_sealed" && kit.state !== "in_qc") continue;
        const r = await ctx.db.get(kit.assignedReservationId);
        if (r !== null) (kit.state === "received_sealed" ? toQc : inQc).push(await workItem(ctx, ctx.user, r, kit));
      }
    }

    // toReceive — sealed returns on their way to THIS node: the customer chose it
    // as the return point, or chose no point and it is in the return region.
    const toReceive: WorkItem[] = [];
    if (caps.receive) {
      const returning = await ctx.db
        .query("reservations")
        .withIndex("by_tenant_status", (q) => q.eq("tenantId", node.tenantId).eq("status", "returned_sealed"))
        .collect();
      for (const r of returning) {
        const chosenHere =
          r.returnNodeId === node._id || (r.returnSpotId !== undefined && r.returnSpotId === node.legacySpotId);
        const unchosenInRegion =
          r.returnNodeId === undefined && r.returnSpotId === undefined && (r.returnRegionId ?? r.serviceRegionId) === node.serviceRegionId;
        if (!chosenHere && !unchosenInRegion) continue;
        const kit = r.physicalKitId !== undefined ? await ctx.db.get(r.physicalKitId) : null;
        toReceive.push(await workItem(ctx, ctx.user, r, kit));
      }
    }

    // toAssemble — open assembly jobs at this hub (trusted assembly_hub only).
    const toAssemble = [];
    if (caps.assemble) {
      const jobs = (
        await ctx.db.query("assemblyJobs").withIndex("by_hub", (q) => q.eq("hubNodeId", node._id)).collect()
      ).filter((j) => j.status === "queued" || j.status === "assembling" || j.status === "sealed");
      for (const j of jobs) {
        const sku = await ctx.db.get(j.skuId);
        const tier = sku !== null ? await ctx.db.get(sku.tierId) : null;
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
