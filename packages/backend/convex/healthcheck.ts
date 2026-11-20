/**
 * Liveness. `ping` is public so a load balancer or an uptime monitor can call it
 * without credentials; it reveals nothing. `record` writes a probe row and is
 * internal (command line / scheduled jobs only).
 */
import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { publicQuery } from "./lib/functions";

export const ping = publicQuery({
  args: {},
  handler: async (ctx) => {
    const latest = await ctx.db.query("healthcheck").order("desc").first();
    return { ok: true, lastProbeAt: latest?.at ?? null };
  },
});

export const record = internalMutation({
  args: { ok: v.boolean() },
  handler: async (ctx, args) => {
    return await ctx.db.insert("healthcheck", { ok: args.ok, at: Date.now() });
  },
});
