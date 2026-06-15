/**
 * Reports & moderation. Any user can `report` a chat message / review / user;
 * staff (reviews:moderate) `listOpen` and `resolve` them — "hide" withholds the
 * target's body from participants (kept for staff/audit), "dismiss" closes it.
 * Every resolution is recorded in the append-only audit log.
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireActor } from "./lib/adminAuth";
import { PERMISSIONS } from "./lib/rbac";

const subjectType = v.union(v.literal("chat_message"), v.literal("review"), v.literal("user"));

export const report = mutation({
  args: {
    reporterUserId: v.id("users"),
    subjectType,
    subjectId: v.string(),
    reason: v.string(),
    note: v.optional(v.string()),
    reservationId: v.optional(v.id("reservations")),
  },
  handler: async (ctx, args) => {
    const reporter = await ctx.db.get(args.reporterUserId);
    if (!reporter) throw new ConvexError({ code: "USER_NOT_FOUND" });
    const reportId = await ctx.db.insert("reports", {
      tenantId: reporter.tenantId,
      reporterUserId: args.reporterUserId,
      subjectType: args.subjectType,
      subjectId: args.subjectId,
      reservationId: args.reservationId,
      reason: args.reason,
      note: args.note,
      status: "open",
      createdAt: Date.now(),
    });
    return { ok: true, reportId };
  },
});

export const listOpen = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, { actorUserId }) => {
    const actor = await requireActor(ctx, actorUserId, PERMISSIONS.REVIEWS_MODERATE);
    return await ctx.db
      .query("reports")
      .withIndex("by_tenant_status", (q) => q.eq("tenantId", actor.tenantId).eq("status", "open"))
      .order("desc")
      .collect();
  },
});

export const resolve = mutation({
  args: {
    actorUserId: v.id("users"),
    reportId: v.id("reports"),
    action: v.union(v.literal("hide"), v.literal("dismiss")),
  },
  handler: async (ctx, { actorUserId, reportId, action }) => {
    const actor = await requireActor(ctx, actorUserId, PERMISSIONS.REVIEWS_MODERATE);
    const report = await ctx.db.get(reportId);
    if (!report) throw new ConvexError({ code: "REPORT_NOT_FOUND" });
    if (action === "hide") {
      if (report.subjectType === "chat_message") {
        await ctx.db.patch(report.subjectId as Id<"chatMessages">, { hidden: true });
      } else if (report.subjectType === "review") {
        await ctx.db.patch(report.subjectId as Id<"reviews">, { hidden: true });
      }
    }
    await ctx.db.patch(reportId, {
      status: action === "hide" ? "actioned" : "dismissed",
      handledByUserId: actorUserId,
      handledAt: Date.now(),
    });
    await ctx.db.insert("auditLogs", {
      tenantId: actor.tenantId,
      actorUserId,
      action: action === "hide" ? "report.hide" : "report.dismiss",
      entityType: report.subjectType,
      entityId: report.subjectId,
      metadata: { reportId },
      createdAt: Date.now(),
    });
    return { ok: true };
  },
});
