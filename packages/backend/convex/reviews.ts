/**
 * Reviews.
 *
 * A review can only be written by the customer of a finished booking, about a
 * party that actually took part in it (the pickup spot, the return point, a
 * driver, the servicer, the agent, or the experience as a whole), once per
 * booking and party. The author is the signed-in caller; the tenant is the
 * booking's. Nothing about who wrote it, or for which tenant, comes from the
 * client.
 *
 * A subject's average is derived from a stored sum and count (`ratingSum`,
 * `ratingCount`), so adding, hiding and deleting reviews keep it exact — it is
 * never recomputed from a rounded average.
 */
import { ConvexError, v } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { firstName, notFound, requireOwnReservation } from "./lib/access";
import { publicQuery, userMutation, userQuery } from "./lib/functions";
import { enforceRateLimit } from "./lib/rateLimits";
import type { ReservationStatus } from "./lib/reservationStateMachine";
import { optionalText, pageSize, rating } from "./lib/validators";
import { deleteOwnedFile } from "./storage";

const subjectType = v.union(
  v.literal("spot"),
  v.literal("agent"),
  v.literal("experience"),
  v.literal("driver"),
  v.literal("servicer"),
);
type SubjectType = Doc<"reviews">["subjectType"];

/** The customer's part is over: the kit is back (or the booking is closed). */
const REVIEWABLE: readonly ReservationStatus[] = ["returned_sealed", "qc", "returned", "completed"];

const round1 = (n: number) => Math.round(n * 10) / 10;

// --- aggregates ---------------------------------------------------------------

type Aggregate = { ratingAvg: number; ratingCount: number; ratingSum?: number };

function shift(current: Aggregate, sumDelta: number, countDelta: number): Required<Aggregate> {
  const sum = Math.max(0, (current.ratingSum ?? current.ratingAvg * current.ratingCount) + sumDelta);
  const count = Math.max(0, current.ratingCount + countDelta);
  return { ratingSum: count === 0 ? 0 : sum, ratingCount: count, ratingAvg: count === 0 ? 0 : round1(sum / count) };
}

/** Add (or, with negative deltas, remove) a rating from its subject's stored totals. */
async function applyRating(
  ctx: MutationCtx,
  type: SubjectType,
  subjectId: string,
  sumDelta: number,
  countDelta: number,
): Promise<void> {
  if (type === "spot") {
    const spotId = ctx.db.normalizeId("spots", subjectId);
    const spot = spotId === null ? null : await ctx.db.get(spotId);
    if (spot !== null) await ctx.db.patch(spot._id, shift(spot, sumDelta, countDelta));
  } else if (type === "driver" || type === "servicer" || type === "agent") {
    const userId = ctx.db.normalizeId("users", subjectId);
    const user = userId === null ? null : await ctx.db.get(userId);
    if (user?.providerProfile !== undefined) {
      await ctx.db.patch(user._id, { providerProfile: { ...user.providerProfile, ...shift(user.providerProfile, sumDelta, countDelta) } });
    }
  }
  // "experience" has no subject record to aggregate onto.
}

/** Delete a review and take it out of its subject's totals (account erasure, author's request). */
export async function removeReview(ctx: MutationCtx, review: Doc<"reviews">): Promise<void> {
  if (!review.hidden) await applyRating(ctx, review.subjectType, review.subjectId, -review.stars, -1);
  for (const photo of review.photos) await deleteOwnedFile(ctx, photo);
  await ctx.db.delete(review._id);
}

/** Hide or restore a review (moderation), keeping the subject's totals in step. */
export async function setReviewHidden(ctx: MutationCtx, review: Doc<"reviews">, hidden: boolean): Promise<void> {
  if ((review.hidden ?? false) === hidden) return;
  await applyRating(ctx, review.subjectType, review.subjectId, hidden ? -review.stars : review.stars, hidden ? -1 : 1);
  await ctx.db.patch(review._id, { hidden });
}

// --- who can be rated ---------------------------------------------------------

type Rateable = {
  subjectType: SubjectType;
  subjectId: string;
  kind: string;
  name: string;
  ratingAvg: number;
  ratingCount: number;
};

/** The parties that took part in a reservation — the only things its customer may rate. */
async function rateableSubjects(ctx: QueryCtx, r: Doc<"reservations">): Promise<Rateable[]> {
  const out: Rateable[] = [];
  const seen = new Set<string>();
  const addSpot = async (spotId: Id<"spots"> | undefined, kind: string) => {
    if (spotId === undefined || seen.has(`spot:${spotId}`)) return;
    const spot = await ctx.db.get(spotId);
    if (spot === null) return;
    seen.add(`spot:${spotId}`);
    out.push({ subjectType: "spot", subjectId: spotId, kind, name: spot.name, ratingAvg: spot.ratingAvg, ratingCount: spot.ratingCount });
  };
  const addPerson = async (type: "driver" | "servicer" | "agent", userId: Id<"users"> | undefined, kind: string) => {
    if (userId === undefined || seen.has(`${type}:${userId}`)) return;
    const user = await ctx.db.get(userId);
    if (user === null || user.providerProfile === undefined) return;
    seen.add(`${type}:${userId}`);
    out.push({
      subjectType: type,
      subjectId: userId,
      kind,
      name: user.name ?? kind,
      ratingAvg: user.providerProfile.ratingAvg,
      ratingCount: user.providerProfile.ratingCount,
    });
  };
  await addSpot(r.handlerSpotId ?? r.spotId, "Pickup spot");
  await addSpot(r.returnSpotId, "Return point");
  await addPerson("driver", r.deliveryDriverId, "Delivery driver");
  await addPerson("driver", r.returnDriverId, "Return driver");
  await addPerson("agent", r.agentId ?? r.handlerUserId, "Agent");
  if (r.serviceJobId !== undefined) {
    const job = await ctx.db.get(r.serviceJobId);
    await addPerson("servicer", job?.servicerUserId, "Servicer");
  }
  out.push({ subjectType: "experience", subjectId: r._id, kind: "Overall experience", name: "Overall experience", ratingAvg: 0, ratingCount: 0 });
  return out;
}

// --- public read --------------------------------------------------------------

export const listForSubject = publicQuery({
  args: { subjectType, subjectId: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const limit = pageSize(args.limit, 50, 20);
    const docs = (
      await ctx.db
        .query("reviews")
        .withIndex("by_subject", (q) => q.eq("subjectType", args.subjectType).eq("subjectId", args.subjectId))
        .order("desc")
        .take(limit * 3)
    )
      .filter((r) => !r.hidden) // moderation: hidden reviews never surface
      .slice(0, limit);

    const reviews = [];
    for (const r of docs) {
      reviews.push({
        _id: r._id,
        stars: r.stars,
        text: r.text ?? null,
        photos: r.photos.length,
        agentResponse: r.agentResponse ?? null,
        // Reviews are public: show a first name, never a full name or an id.
        authorName: firstName(await ctx.db.get(r.userId), "Traveller"),
        createdAt: r.createdAt,
      });
    }

    // The headline figures come from the subject's stored totals, not from this page.
    let count = reviews.length;
    let averageStars = count > 0 ? round1(reviews.reduce((a, r) => a + r.stars, 0) / count) : 0;
    if (args.subjectType === "spot") {
      const spotId = ctx.db.normalizeId("spots", args.subjectId);
      const spot = spotId === null ? null : await ctx.db.get(spotId);
      if (spot !== null) ({ ratingCount: count, ratingAvg: averageStars } = spot);
    } else if (args.subjectType !== "experience") {
      const userId = ctx.db.normalizeId("users", args.subjectId);
      const profile = userId === null ? undefined : (await ctx.db.get(userId))?.providerProfile;
      if (profile !== undefined) ({ ratingCount: count, ratingAvg: averageStars } = profile);
    }
    return { reviews, count, averageStars };
  },
});

// --- the customer --------------------------------------------------------------

/** One card per party the caller can rate for their finished booking. */
export const rateableForReservation = userQuery({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, { reservationId }) => {
    const reservation = await requireOwnReservation(ctx, ctx.user, reservationId);
    const mine = await ctx.db
      .query("reviews")
      .withIndex("by_reservation", (q) => q.eq("reservationId", reservationId))
      .collect();
    const rated = new Set(mine.filter((e) => e.userId === ctx.user._id).map((e) => `${e.subjectType}:${e.subjectId}`));
    const open = REVIEWABLE.includes(reservation.status);
    return (await rateableSubjects(ctx, reservation)).map((s) => ({
      ...s,
      alreadyRated: rated.has(`${s.subjectType}:${s.subjectId}`),
      canRate: open && !rated.has(`${s.subjectType}:${s.subjectId}`),
    }));
  },
});

export const create = userMutation({
  args: {
    reservationId: v.id("reservations"),
    subjectType,
    subjectId: v.string(),
    stars: v.number(),
    text: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const reservation = await requireOwnReservation(ctx, ctx.user, args.reservationId);
    if (!REVIEWABLE.includes(reservation.status)) throw new ConvexError({ code: "REVIEW_NOT_OPEN_YET" });
    const subject = (await rateableSubjects(ctx, reservation)).find(
      (s) => s.subjectType === args.subjectType && s.subjectId === args.subjectId,
    );
    if (subject === undefined) throw new ConvexError({ code: "NOT_A_PARTY_TO_THIS_BOOKING" });
    const stars = rating(args.stars, "stars");
    const text = optionalText(args.text, { field: "text", max: 1000, multiline: true });

    const existing = await ctx.db
      .query("reviews")
      .withIndex("by_reservation", (q) => q.eq("reservationId", args.reservationId))
      .collect();
    if (existing.some((e) => e.subjectType === args.subjectType && e.subjectId === args.subjectId)) {
      throw new ConvexError({ code: "ALREADY_REVIEWED" });
    }
    await enforceRateLimit(ctx, "review", { userId: ctx.user._id });

    const reviewId = await ctx.db.insert("reviews", {
      tenantId: reservation.tenantId,
      reservationId: args.reservationId,
      userId: ctx.user._id,
      subjectType: args.subjectType,
      subjectId: args.subjectId,
      stars,
      text,
      photos: [],
      createdAt: Date.now(),
    });
    await applyRating(ctx, args.subjectType, args.subjectId, stars, 1);
    return { ok: true, reviewId };
  },
});

/** Withdraw one's own review. */
export const remove = userMutation({
  args: { reviewId: v.id("reviews") },
  handler: async (ctx, { reviewId }) => {
    const review = await ctx.db.get(reviewId);
    if (review === null || review.userId !== ctx.user._id) notFound();
    await removeReview(ctx, review);
    return { ok: true };
  },
});
