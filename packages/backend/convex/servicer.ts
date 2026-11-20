/**
 * Servicer (maintenance) API. A servicer works a queue of returned kits,
 * inspects each, records the outcome (laundered → back in circulation / recycled
 * / disposed / returned to the brand) and earns the servicer fee per job.
 *
 * A servicer sees the jobs they have taken, and jobs of their tenant nobody has
 * taken yet. A job is started by one servicer and completed — and paid — once,
 * by that servicer. Back-office staff (operations:all) see every job.
 */
import { ConvexError, v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { isOperationsStaff, notFound } from "./lib/access";
import { computePayouts } from "./lib/fees";
import { staffMutation, userQuery } from "./lib/functions";
import { PERMISSIONS } from "./lib/rbac";
import { userCan } from "./lib/session";
import { optionalText } from "./lib/validators";

const outcomeArg = v.union(
  v.literal("laundered_returned"),
  v.literal("recycled"),
  v.literal("disposed"),
  v.literal("returned_to_brand"),
);

/** A service job with its kit, if the kit belongs to `tenantId`; otherwise null. */
async function jobInTenant(ctx: QueryCtx, tenantId: Id<"tenants">, jobId: Id<"serviceJobs">) {
  const job = await ctx.db.get(jobId);
  if (job === null) return null;
  const kit = await ctx.db.get(job.physicalKitId);
  return kit !== null && kit.tenantId === tenantId ? { job, kit } : null;
}

async function jobView(ctx: QueryCtx, job: Doc<"serviceJobs">, kit: Doc<"physicalKits">, me: Id<"users">) {
  const tier = await ctx.db.get(kit.tierId);
  const reservation = job.reservationId !== undefined ? await ctx.db.get(job.reservationId) : null;
  return {
    _id: job._id,
    type: job.type,
    status: job.status,
    qualityPassed: job.qualityPassed ?? null,
    outcome: job.outcome ?? null,
    inspectionNotes: job.inspectionNotes ?? null,
    qrCode: kit.qrCode ?? null,
    kitState: kit.state,
    tierName: tier?.name ?? "Rescue kit",
    currency: reservation?.currency ?? "EUR",
    rentalMinor: reservation?.rentalMinor ?? 0,
    assignedToMe: job.servicerUserId === me,
    createdAt: job.createdAt,
  };
}

/** May this user see the job: it is theirs, it is open, or they are back office. */
function canSee(user: Doc<"users">, ops: boolean, job: Doc<"serviceJobs">): boolean {
  return ops || job.servicerUserId === user._id || (job.servicerUserId === undefined && job.status === "requested");
}

export const queue = userQuery({
  args: {},
  handler: async (ctx) => {
    const user = ctx.user;
    if (!(await userCan(ctx, user, PERMISSIONS.SERVICING_MANAGE))) return [];
    const ops = await isOperationsStaff(ctx, user);
    const out = [];
    for (const status of ["requested", "in_progress"] as const) {
      const jobs = await ctx.db.query("serviceJobs").withIndex("by_status", (q) => q.eq("status", status)).take(1000);
      for (const job of jobs) {
        if (!canSee(user, ops, job)) continue;
        const kit = await ctx.db.get(job.physicalKitId);
        if (kit === null || kit.tenantId !== user.tenantId) continue;
        out.push(await jobView(ctx, job, kit, user._id));
      }
    }
    return out;
  },
});

export const getJob = userQuery({
  args: { jobId: v.id("serviceJobs") },
  handler: async (ctx, { jobId }) => {
    const user = ctx.user;
    const found = await jobInTenant(ctx, user.tenantId, jobId);
    if (found === null || !(await userCan(ctx, user, PERMISSIONS.SERVICING_MANAGE))) notFound();
    if (!canSee(user, await isOperationsStaff(ctx, user), found.job)) notFound();
    return await jobView(ctx, found.job, found.kit, user._id);
  },
});

export const startJob = staffMutation({
  permission: PERMISSIONS.SERVICING_MANAGE,
  audit: "servicer.start_job",
  args: { jobId: v.id("serviceJobs") },
  handler: async (ctx, args) => {
    const actor = ctx.user;
    const found = await jobInTenant(ctx, actor.tenantId, args.jobId);
    if (found === null) notFound();
    const { job } = found;
    if (job.status === "completed") throw new ConvexError({ code: "JOB_ALREADY_COMPLETED" });
    if (job.servicerUserId !== undefined && job.servicerUserId !== actor._id) throw new ConvexError({ code: "JOB_TAKEN" });
    await ctx.db.patch(job._id, { status: "in_progress", servicerUserId: actor._id });
    await ctx.db.patch(job.physicalKitId, { state: "servicing" });
    await ctx.audit({ entityType: "serviceJobs", entityId: job._id });
    return { ok: true };
  },
});

export const completeJob = staffMutation({
  permission: PERMISSIONS.SERVICING_MANAGE,
  audit: "servicer.complete_job",
  args: {
    jobId: v.id("serviceJobs"),
    qualityPassed: v.boolean(),
    outcome: outcomeArg,
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = ctx.user;
    const found = await jobInTenant(ctx, actor.tenantId, args.jobId);
    if (found === null) notFound();
    const { job } = found;
    // Completed once, by the servicer who took it — so it is paid once, to them.
    if (job.status === "completed") throw new ConvexError({ code: "JOB_ALREADY_COMPLETED" });
    if (job.servicerUserId !== undefined && job.servicerUserId !== actor._id) throw new ConvexError({ code: "JOB_TAKEN" });

    await ctx.db.patch(job._id, {
      status: "completed",
      qualityPassed: args.qualityPassed,
      outcome: args.outcome,
      inspectionNotes: optionalText(args.notes, { field: "notes", max: 1000, multiline: true }),
      servicerUserId: actor._id,
      completedAt: Date.now(),
    });
    // The kit returns to circulation only if laundered & passed; otherwise it is retired.
    const kitState = args.outcome === "laundered_returned" && args.qualityPassed ? "available" : "retired";
    await ctx.db.patch(job.physicalKitId, { state: kitState, lastServicedAt: Date.now() });

    // Servicer payout (a fee on the origin reservation's rental).
    let earningsMinor = 0;
    const reservation = job.reservationId !== undefined ? await ctx.db.get(job.reservationId) : null;
    if (reservation !== null && reservation.tenantId === actor.tenantId) {
      const already = (
        await ctx.db.query("payouts").withIndex("by_reservation", (q) => q.eq("reservationId", reservation._id)).collect()
      ).some((p) => p.payeeRole === "servicer");
      const tenant = await ctx.db.get(reservation.tenantId);
      const line = computePayouts({
        rentalMinor: reservation.rentalMinor,
        currency: reservation.currency,
        config: tenant?.feeConfig,
        parties: { servicer: true },
      }).lines.find((l) => l.role === "servicer");
      if (line !== undefined && !already) {
        earningsMinor = line.amountMinor;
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
    await ctx.audit({ entityType: "serviceJobs", entityId: job._id, metadata: { outcome: args.outcome, qualityPassed: args.qualityPassed, earningsMinor } });
    return { ok: true, outcome: args.outcome };
  },
});

/** The caller's own servicing earnings. */
export const earnings = userQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("payouts")
      .withIndex("by_payee", (q) => q.eq("payeeUserId", ctx.user._id))
      .take(5000);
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
