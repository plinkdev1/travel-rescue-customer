/**
 * Servicer (maintenance) API — Phase 10. A servicer works a queue of returned
 * kits, inspects each, sets the quality outcome (launder→circulation / recycle /
 * dispose / return-to-brand), and earns the servicer fee per completed job.
 * RBAC-guarded (SERVICING_MANAGE).
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { resolveTenant } from "./lib/tenant";
import { requireActor } from "./lib/adminAuth";
import { PERMISSIONS } from "./lib/rbac";
import { computePayouts } from "./lib/fees";

const selector = { tenantId: v.optional(v.id("tenants")), slug: v.optional(v.string()) };
const outcomeArg = v.union(
  v.literal("laundered_returned"),
  v.literal("recycled"),
  v.literal("disposed"),
  v.literal("returned_to_brand"),
);

async function jobView(ctx: any, j: any) {
  const kit = await ctx.db.get(j.physicalKitId);
  const tier = kit ? await ctx.db.get(kit.tierId) : null;
  const reservation = j.reservationId ? await ctx.db.get(j.reservationId) : null;
  return {
    _id: j._id,
    type: j.type,
    status: j.status,
    qualityPassed: j.qualityPassed ?? null,
    outcome: j.outcome ?? null,
    inspectionNotes: j.inspectionNotes ?? null,
    qrCode: kit?.qrCode ?? null,
    kitState: kit?.state ?? null,
    tierName: tier?.name ?? "Rescue kit",
    currency: reservation?.currency ?? "EUR",
    rentalMinor: reservation?.rentalMinor ?? 0,
    createdAt: j.createdAt,
  };
}

export const queue = query({
  args: { servicerId: v.optional(v.id("users")), ...selector },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const requested = await ctx.db.query("serviceJobs").withIndex("by_status", (q) => q.eq("status", "requested")).collect();
    const inProgress = await ctx.db.query("serviceJobs").withIndex("by_status", (q) => q.eq("status", "in_progress")).collect();
    const out = [];
    for (const j of [...requested, ...inProgress]) {
      const kit = await ctx.db.get(j.physicalKitId);
      if (!kit || kit.tenantId !== t._id) continue;
      out.push({ ...(await jobView(ctx, j)), assignedToMe: args.servicerId ? j.servicerUserId === args.servicerId : false });
    }
    return out;
  },
});

export const getJob = query({
  args: { jobId: v.id("serviceJobs") },
  handler: async (ctx, { jobId }) => {
    const j = await ctx.db.get(jobId);
    if (!j) throw new ConvexError({ code: "JOB_NOT_FOUND" });
    return jobView(ctx, j);
  },
});

export const startJob = mutation({
  args: { actorServicerId: v.id("users"), jobId: v.id("serviceJobs") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorServicerId, PERMISSIONS.SERVICING_MANAGE);
    const j = await ctx.db.get(args.jobId);
    if (!j) throw new ConvexError({ code: "JOB_NOT_FOUND" });
    await ctx.db.patch(j._id, { status: "in_progress", servicerUserId: actor._id });
    await ctx.db.patch(j.physicalKitId, { state: "servicing" });
    return { ok: true };
  },
});

export const completeJob = mutation({
  args: {
    actorServicerId: v.id("users"),
    jobId: v.id("serviceJobs"),
    qualityPassed: v.boolean(),
    outcome: outcomeArg,
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorServicerId, PERMISSIONS.SERVICING_MANAGE);
    const j = await ctx.db.get(args.jobId);
    if (!j) throw new ConvexError({ code: "JOB_NOT_FOUND" });
    await ctx.db.patch(j._id, {
      status: "completed",
      qualityPassed: args.qualityPassed,
      outcome: args.outcome,
      inspectionNotes: args.notes,
      servicerUserId: actor._id,
      completedAt: Date.now(),
    });
    // Kit returns to circulation only if laundered & passed; otherwise retired.
    const kitState = args.outcome === "laundered_returned" && args.qualityPassed ? "available" : "retired";
    await ctx.db.patch(j.physicalKitId, { state: kitState, lastServicedAt: Date.now() });

    // Servicer payout (fee of the origin reservation's rental).
    const reservation = j.reservationId ? await ctx.db.get(j.reservationId) : null;
    if (reservation) {
      const tenant = await ctx.db.get(reservation.tenantId);
      const bd = computePayouts({
        rentalMinor: reservation.rentalMinor,
        currency: reservation.currency,
        config: tenant?.feeConfig,
        parties: { servicer: true },
      });
      const line = bd.lines.find((l) => l.role === "servicer");
      if (line) {
        await ctx.db.insert("payouts", {
          tenantId: reservation.tenantId,
          reservationId: reservation._id,
          payeeUserId: actor._id,
          payeeRole: "servicer",
          amountMinor: line.amountMinor,
          currency: reservation.currency,
          status: "paid",
          createdAt: Date.now(),
        });
      }
    }
    return { ok: true, outcome: args.outcome };
  },
});

export const earnings = query({
  args: { servicerId: v.id("users") },
  handler: async (ctx, { servicerId }) => {
    const rows = await ctx.db.query("payouts").withIndex("by_payee", (q) => q.eq("payeeUserId", servicerId)).collect();
    const byCurrency: Record<string, number> = {};
    let jobsPaid = 0;
    for (const p of rows) {
      if (p.payeeRole !== "servicer") continue;
      byCurrency[p.currency] = (byCurrency[p.currency] ?? 0) + p.amountMinor;
      jobsPaid += 1;
    }
    return { jobsPaid, byCurrency: Object.entries(byCurrency).map(([currency, amountMinor]) => ({ currency, amountMinor })) };
  },
});
