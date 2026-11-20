/**
 * Spot stock allocation. Capacity is `spots.capacity: [{ tierId, available }]`.
 * Allocation decrements at booking and restores on cancel, with a write-time
 * over-allocation guard. Concurrency-safe: re-reads + patches inside the caller's
 * mutation transaction (Convex serialises conflicting writes). A tier with no
 * capacity entry is treated as **untracked** (allowed) for back-compat.
 */
import { ConvexError } from "convex/values";
import type { MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";

/** Available units for a tier, or null when capacity isn't tracked for it. */
export function availableForTier(spot: Doc<"spots"> | null, tierId: Id<"tiers">): number | null {
  const entry = (spot?.capacity ?? []).find((c) => c.tierId === tierId);
  return entry ? entry.available : null;
}

export async function decrementSpotCapacity(
  ctx: MutationCtx,
  spotId: Id<"spots">,
  tierId: Id<"tiers">,
  qty: number,
): Promise<void> {
  const spot = await ctx.db.get(spotId);
  if (!spot) return;
  const capacity = spot.capacity ?? [];
  const idx = capacity.findIndex((c) => c.tierId === tierId);
  if (idx < 0) return; // untracked → allow
  if (capacity[idx].available < qty) {
    throw new ConvexError({ code: "NO_CAPACITY", tierId, available: capacity[idx].available, requested: qty });
  }
  const next = capacity.map((c, i) => (i === idx ? { ...c, available: c.available - qty } : c));
  await ctx.db.patch(spotId, { capacity: next });
}

export async function restoreSpotCapacity(
  ctx: MutationCtx,
  spotId: Id<"spots">,
  tierId: Id<"tiers">,
  qty: number,
): Promise<void> {
  const spot = await ctx.db.get(spotId);
  if (!spot) return;
  const capacity = spot.capacity ?? [];
  const idx = capacity.findIndex((c) => c.tierId === tierId);
  if (idx < 0) return;
  const next = capacity.map((c, i) => (i === idx ? { ...c, available: c.available + qty } : c));
  await ctx.db.patch(spotId, { capacity: next });
}
