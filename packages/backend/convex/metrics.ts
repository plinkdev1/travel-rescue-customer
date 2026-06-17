/**
 * Ops-snapshot metrics for the internal-ops console (Ops Insights + Tenant Health).
 * Returns the exact `Snapshot` shape that repo consumes, computed from live data —
 * per tenant: GMV (30d), take rate, active/30d reservations, an SLA proxy, rating,
 * disputes, supply counts, market + provider.
 *
 * Aggregate metrics only (no PII). **Gate before public exposure:** set the deployment env
 * `OPS_METRICS_TOKEN` and this query then requires a matching `token` (internal-ops sends
 * `VITE_OPS_TOKEN`). Unset → open, for local/PoC. At scale, move to a staff session +
 * `requireActor(…, ANALYTICS_READ)`. See docs/SETUP.md §7/§9 and the internal-ops README "Live data".
 */
import { ConvexError, v } from "convex/values";
import { query } from "./_generated/server";

const DAY = 24 * 60 * 60 * 1000;
const ACTIVE = ["confirmed", "active", "assigned_kit", "staged", "dispensed", "dispatched", "picked_up"];
const TERMINAL = ["completed", "returned", "cancelled", "disputed"];
const COMPLETED = ["completed", "returned"];

export const opsSnapshot = query({
  args: { token: v.optional(v.string()) },
  handler: async (ctx, args) => {
    // Shared-token gate: enforced only when the deployment sets OPS_METRICS_TOKEN
    // (production). Unset → open (PoC/local). internal-ops sends VITE_OPS_TOKEN.
    const required = process.env.OPS_METRICS_TOKEN;
    if (required && args.token !== required) throw new ConvexError({ code: "UNAUTHORIZED" });
    const now = Date.now();
    const cutoff = now - 30 * DAY;
    const tenants = await ctx.db.query("tenants").collect();
    const out = [];
    for (const t of tenants) {
      const res = await ctx.db.query("reservations").withIndex("by_tenant", (q) => q.eq("tenantId", t._id)).collect();
      const res30 = res.filter((r) => r._creationTime >= cutoff);
      const terminal = res.filter((r) => TERMINAL.includes(r.status));
      const completed = res.filter((r) => COMPLETED.includes(r.status)).length;
      const spots = await ctx.db.query("spots").withIndex("by_tenant", (q) => q.eq("tenantId", t._id)).collect();
      const rated = spots.filter((s) => s.ratingCount > 0);
      const users = await ctx.db.query("users").withIndex("by_tenant", (q) => q.eq("tenantId", t._id)).collect();
      const region = await ctx.db.query("serviceRegions").withIndex("by_tenant", (q) => q.eq("tenantId", t._id)).first();
      const has = (u: (typeof users)[number], role: string) => u.roles.includes(role as never);
      out.push({
        id: t.slug,
        name: t.name,
        market: region ? `${region.cityName ?? region.name}, ${region.country}` : t.name,
        currency: t.defaultCurrency,
        provider: t.paymentConfig.activeProvider,
        gmvMinor: res30.reduce((a, r) => a + r.totalMinor, 0),
        takeRatePct: (t.feeConfig?.platformCommissionBps ?? 2000) / 100,
        activeReservations: res.filter((r) => ACTIVE.includes(r.status)).length,
        reservations30d: res30.length,
        fulfilmentSlaPct: terminal.length ? Math.round((completed / terminal.length) * 1000) / 10 : 100,
        ratingAvg: rated.length ? Math.round((rated.reduce((a, s) => a + s.ratingAvg, 0) / rated.length) * 10) / 10 : 0,
        depositDisputes: res.filter((r) => r.status === "disputed").length,
        openIncidents: 0, // not a backend concept — the incident console manages these locally
        supply: {
          agents: users.filter((u) => has(u, "agent") || has(u, "spot_owner")).length,
          hosts: users.filter((u) => has(u, "host")).length,
          drivers: users.filter((u) => has(u, "driver")).length,
          servicers: users.filter((u) => has(u, "servicer")).length,
        },
        liveSince: new Date(t._creationTime).toISOString().slice(0, 10),
      });
    }
    return { generatedAt: new Date(now).toISOString(), currency: tenants[0]?.defaultCurrency ?? "EUR", tenants: out };
  },
});
