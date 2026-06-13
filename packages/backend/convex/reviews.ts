/**
 * Reviews read API. Reviews attach to a spot, agent, or the experience itself
 * via (subjectType, subjectId); the customer surfaces show recent reviews plus a
 * star summary on spot detail.
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { resolveTenant } from "./lib/tenant";

const subjectType = v.union(
  v.literal("spot"),
  v.literal("agent"),
  v.literal("experience"),
  v.literal("driver"),
  v.literal("servicer"),
);

export const listForSubject = query({
  args: { subjectType, subjectId: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const docs = await ctx.db
      .query("reviews")
      .withIndex("by_subject", (q) =>
        q.eq("subjectType", args.subjectType).eq("subjectId", args.subjectId),
      )
      .order("desc")
      .take(args.limit ?? 20);

    const reviews = [];
    let total = 0;
    for (const r of docs) {
      const author = await ctx.db.get(r.userId);
      total += r.stars;
      reviews.push({
        _id: r._id,
        stars: r.stars,
        text: r.text ?? null,
        photos: r.photos.length,
        agentResponse: r.agentResponse ?? null,
        authorName: author?.name ?? "Traveller",
        createdAt: r.createdAt,
      });
    }
    return {
      reviews,
      count: reviews.length,
      averageStars: reviews.length ? Math.round((total / reviews.length) * 10) / 10 : 0,
    };
  },
});

/** Create a review and roll it into the subject's aggregate rating (E12). Spots,
 *  drivers and servicers are rated on separate subjectTypes. */
export const create = mutation({
  args: {
    tenantId: v.optional(v.id("tenants")),
    slug: v.optional(v.string()),
    userId: v.id("users"),
    subjectType,
    subjectId: v.string(),
    stars: v.number(),
    text: v.optional(v.string()),
    reservationId: v.optional(v.id("reservations")),
  },
  handler: async (ctx, args) => {
    if (!Number.isFinite(args.stars)) throw new ConvexError({ code: "INVALID_STARS" });
    const t = await resolveTenant(ctx, args);
    const stars = Math.max(1, Math.min(5, Math.round(args.stars)));
    await ctx.db.insert("reviews", {
      tenantId: t._id,
      reservationId: args.reservationId,
      userId: args.userId,
      subjectType: args.subjectType,
      subjectId: args.subjectId,
      stars,
      text: args.text,
      photos: [],
      createdAt: Date.now(),
    });

    if (args.subjectType === "spot") {
      const spot = await ctx.db.get(args.subjectId as unknown as Id<"spots">);
      if (spot) {
        const count = spot.ratingCount + 1;
        const avg = (spot.ratingAvg * spot.ratingCount + stars) / count;
        await ctx.db.patch(spot._id, { ratingCount: count, ratingAvg: Math.round(avg * 10) / 10 });
      }
    } else if (["driver", "servicer", "agent"].includes(args.subjectType)) {
      const user = await ctx.db.get(args.subjectId as unknown as Id<"users">);
      if (user?.providerProfile) {
        const pp = user.providerProfile;
        const count = pp.ratingCount + 1;
        const avg = (pp.ratingAvg * pp.ratingCount + stars) / count;
        await ctx.db.patch(user._id, { providerProfile: { ...pp, ratingCount: count, ratingAvg: Math.round(avg * 10) / 10 } });
      }
    }
    return { ok: true };
  },
});
