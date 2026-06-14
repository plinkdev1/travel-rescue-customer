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
    const docs = (
      await ctx.db
        .query("reviews")
        .withIndex("by_subject", (q) =>
          q.eq("subjectType", args.subjectType).eq("subjectId", args.subjectId),
        )
        .order("desc")
        .collect()
    )
      .filter((r) => !r.hidden) // moderation: hidden reviews never surface to customers
      .slice(0, args.limit ?? 20);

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

/**
 * The parties a customer can rate for a finished reservation (E12). Spots, the
 * delivery driver and the servicer are **separate** rateable subjects; each entry
 * carries the subject's current aggregate and whether this user already rated it,
 * so the rating screen can show one card per party and disable the done ones.
 */
export const rateableForReservation = query({
  args: { reservationId: v.id("reservations"), userId: v.optional(v.id("users")) },
  handler: async (ctx, { reservationId, userId }) => {
    const r = await ctx.db.get(reservationId);
    if (!r) throw new ConvexError({ code: "RESERVATION_NOT_FOUND" });

    const existing = await ctx.db
      .query("reviews")
      .withIndex("by_reservation", (q) => q.eq("reservationId", reservationId))
      .collect();
    const rated = new Set(
      existing
        .filter((e) => !userId || e.userId === userId)
        .map((e) => `${e.subjectType}:${e.subjectId}`),
    );

    const out: {
      subjectType: "spot" | "driver" | "servicer";
      subjectId: string;
      kind: string;
      name: string;
      ratingAvg: number;
      ratingCount: number;
      alreadyRated: boolean;
    }[] = [];
    const seen = new Set<string>();

    const add = async (
      subjectType: "spot" | "driver" | "servicer",
      subjectId: string | undefined | null,
      kind: string,
    ) => {
      if (!subjectId) return;
      const key = `${subjectType}:${subjectId}`;
      if (seen.has(key)) return;
      seen.add(key);
      let name = kind;
      let ratingAvg = 0;
      let ratingCount = 0;
      if (subjectType === "spot") {
        const s = await ctx.db.get(subjectId as unknown as Id<"spots">);
        if (!s) return;
        name = s.name;
        ratingAvg = s.ratingAvg;
        ratingCount = s.ratingCount;
      } else {
        const u = await ctx.db.get(subjectId as unknown as Id<"users">);
        if (!u) return;
        name = u.name ?? kind;
        ratingAvg = u.providerProfile?.ratingAvg ?? 0;
        ratingCount = u.providerProfile?.ratingCount ?? 0;
      }
      out.push({ subjectType, subjectId, kind, name, ratingAvg, ratingCount, alreadyRated: rated.has(key) });
    };

    await add("spot", r.handlerSpotId ?? r.spotId, "Pickup spot");
    await add("spot", r.returnSpotId, "Return point");
    await add("driver", r.deliveryDriverId, "Delivery driver");
    await add("driver", r.returnDriverId, "Return driver");
    if (r.serviceJobId) {
      const job = await ctx.db.get(r.serviceJobId);
      if (job?.servicerUserId) await add("servicer", job.servicerUserId, "Servicer");
    }
    return out;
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
