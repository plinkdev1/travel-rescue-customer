import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

export const ping = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("healthcheck").collect();
    return { ok: true, count: rows.length };
  },
});

export const record = mutation({
  args: { ok: v.boolean() },
  handler: async (ctx, args) => {
    return await ctx.db.insert("healthcheck", { ok: args.ok, at: Date.now() });
  },
});
