import type { QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

/**
 * True if either user has blocked the other — no new chat/contact may pass.
 * The single block-guard used at every user↔user surface (chat.send today).
 */
export async function isBlockedBetween(ctx: QueryCtx, a: Id<"users">, b: Id<"users">): Promise<boolean> {
  if (a === b) return false;
  const aToB = await ctx.db
    .query("blocks")
    .withIndex("by_pair", (q) => q.eq("blockerId", a).eq("blockedId", b))
    .unique();
  if (aToB !== null) return true;
  const bToA = await ctx.db
    .query("blocks")
    .withIndex("by_pair", (q) => q.eq("blockerId", b).eq("blockedId", a))
    .unique();
  return bToA !== null;
}
