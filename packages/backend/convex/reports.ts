/**
 * Reports & moderation.
 *
 * Anyone signed in can report something they can actually see: a message in a
 * chat they are part of, a public review of their tenant, or a person on a
 * booking they share. Staff holding reviews:moderate list the open reports and
 * resolve them — "hide" withholds the content from everyone but staff (and takes
 * a hidden review out of the ratings), "dismiss" closes the report. Every
 * resolution is recorded in the audit trail.
 */
import { ConvexError, v } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { displayName, getInTenant, isAssignedTo, notFound, requireReservation } from "./lib/access";
import { staffMutation, staffQuery, userMutation } from "./lib/functions";
import { enforceRateLimit } from "./lib/rateLimits";
import { PERMISSIONS } from "./lib/rbac";
import { boundedText, optionalText } from "./lib/validators";
import { setReviewHidden } from "./reviews";

const subjectType = v.union(v.literal("chat_message"), v.literal("review"), v.literal("user"));

/** The reservation a chat message belongs to, or null. */
async function reservationOfMessage(ctx: QueryCtx, messageId: Id<"chatMessages">): Promise<Doc<"reservations"> | null> {
  const message = await ctx.db.get(messageId);
  const thread = message === null ? null : await ctx.db.get(message.threadId);
  return thread?.reservationId === undefined ? null : await ctx.db.get(thread.reservationId);
}

export const report = userMutation({
  args: {
    subjectType,
    subjectId: v.string(),
    reason: v.string(),
    note: v.optional(v.string()),
    reservationId: v.optional(v.id("reservations")),
  },
  handler: async (ctx, args) => {
    const reporter = ctx.user;
    const reason = boundedText(args.reason, { field: "reason", min: 1, max: 80 });
    const note = optionalText(args.note, { field: "note", max: 1000, multiline: true });

    // The reporter must be able to see what they report.
    let reservationId: Id<"reservations"> | undefined;
    if (args.subjectType === "chat_message") {
      const messageId = ctx.db.normalizeId("chatMessages", args.subjectId);
      const reservation = messageId === null ? null : await reservationOfMessage(ctx, messageId);
      if (reservation === null) notFound();
      await requireReservation(ctx, reporter, reservation._id);
      reservationId = reservation._id;
    } else if (args.subjectType === "review") {
      const reviewId = ctx.db.normalizeId("reviews", args.subjectId);
      const review = reviewId === null ? null : await ctx.db.get(reviewId);
      if (review === null || review.tenantId !== reporter.tenantId || review.hidden) notFound();
      reservationId = review.reservationId;
    } else {
      // A person: only someone met on a shared booking.
      if (args.reservationId === undefined) throw new ConvexError({ code: "INVALID_INPUT", field: "reservationId", reason: "REQUIRED" });
      const { reservation } = await requireReservation(ctx, reporter, args.reservationId, ["customer", "assigned"]);
      const targetId = ctx.db.normalizeId("users", args.subjectId);
      const target = targetId === null ? null : await ctx.db.get(targetId);
      const isParty = target !== null && (reservation.userId === target._id || (await isAssignedTo(ctx, target, reservation)));
      if (!isParty || target._id === reporter._id) notFound();
      reservationId = reservation._id;
    }

    // One open report per reporter and subject.
    const mine = await ctx.db
      .query("reports")
      .withIndex("by_reporter", (q) => q.eq("reporterUserId", reporter._id))
      .collect();
    const duplicate = mine.find((r) => r.status === "open" && r.subjectType === args.subjectType && r.subjectId === args.subjectId);
    if (duplicate !== undefined) return { ok: true, reportId: duplicate._id };
    await enforceRateLimit(ctx, "report", { userId: reporter._id });

    const reportId = await ctx.db.insert("reports", {
      tenantId: reporter.tenantId,
      reporterUserId: reporter._id,
      subjectType: args.subjectType,
      subjectId: args.subjectId,
      reservationId,
      reason,
      note,
      status: "open",
      createdAt: Date.now(),
    });
    return { ok: true, reportId };
  },
});

/** Open reports of the tenant, with what was reported, for the moderation queue. */
export const listOpen = staffQuery({
  permission: PERMISSIONS.REVIEWS_MODERATE,
  args: {},
  handler: async (ctx) => {
    const reports = await ctx.db
      .query("reports")
      .withIndex("by_tenant_status", (q) => q.eq("tenantId", ctx.user.tenantId).eq("status", "open"))
      .order("desc")
      .take(200);
    const out = [];
    for (const r of reports) {
      let preview: string | null = null;
      if (r.subjectType === "chat_message") {
        const id = ctx.db.normalizeId("chatMessages", r.subjectId);
        preview = id === null ? null : ((await ctx.db.get(id))?.body ?? null);
      } else if (r.subjectType === "review") {
        const id = ctx.db.normalizeId("reviews", r.subjectId);
        preview = id === null ? null : ((await ctx.db.get(id))?.text ?? null);
      } else {
        const id = ctx.db.normalizeId("users", r.subjectId);
        preview = id === null ? null : displayName(await ctx.db.get(id), "User");
      }
      out.push({
        _id: r._id,
        subjectType: r.subjectType,
        subjectId: r.subjectId,
        reservationId: r.reservationId ?? null,
        reason: r.reason,
        note: r.note ?? null,
        preview,
        reporterName: displayName(await ctx.db.get(r.reporterUserId), "User"),
        createdAt: r.createdAt,
      });
    }
    return out;
  },
});

export const resolve = staffMutation({
  permission: PERMISSIONS.REVIEWS_MODERATE,
  audit: "report.resolve",
  args: { reportId: v.id("reports"), action: v.union(v.literal("hide"), v.literal("dismiss")) },
  handler: async (ctx, { reportId, action }) => {
    const report = await getInTenant(ctx, ctx.user.tenantId, reportId);
    if (report.status !== "open") throw new ConvexError({ code: "REPORT_ALREADY_HANDLED" });
    if (action === "hide") {
      if (report.subjectType === "chat_message") {
        const messageId = ctx.db.normalizeId("chatMessages", report.subjectId);
        const reservation = messageId === null ? null : await reservationOfMessage(ctx, messageId);
        // Only content of this tenant can be hidden, whatever id the report carries.
        if (messageId !== null && reservation !== null && reservation.tenantId === ctx.user.tenantId) {
          await ctx.db.patch(messageId, { hidden: true });
        }
      } else if (report.subjectType === "review") {
        const reviewId = ctx.db.normalizeId("reviews", report.subjectId);
        const review = reviewId === null ? null : await ctx.db.get(reviewId);
        if (review !== null && review.tenantId === ctx.user.tenantId) await setReviewHidden(ctx, review, true);
      }
    }
    await ctx.db.patch(reportId, {
      status: action === "hide" ? "actioned" : "dismissed",
      handledByUserId: ctx.user._id,
      handledAt: Date.now(),
    });
    await ctx.audit({
      action: action === "hide" ? "report.hide" : "report.dismiss",
      entityType: report.subjectType,
      entityId: report.subjectId,
      metadata: { reportId },
    });
    return { ok: true };
  },
});
