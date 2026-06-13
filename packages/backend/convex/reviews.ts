/**
 * Reviews read API. Reviews attach to a spot, agent, or the experience itself
 * via (subjectType, subjectId); the customer surfaces show recent reviews plus a
 * star summary on spot detail.
 */
import { v } from "convex/values";
import { query } from "./_generated/server";

const subjectType = v.union(
  v.literal("spot"),
  v.literal("agent"),
  v.literal("experience"),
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
