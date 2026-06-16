/**
 * Ops snapshot — the live metrics endpoint internal-ops consumes.
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

describe("metrics.opsSnapshot", () => {
  test("returns the Snapshot shape from live data", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.seed.run, {});
    const snap = await t.query(api.metrics.opsSnapshot, {});

    expect(typeof snap.generatedAt).toBe("string");
    expect(snap.tenants.length).toBeGreaterThan(0);
    const t0: any = snap.tenants[0];
    for (const k of [
      "id", "name", "market", "currency", "provider", "gmvMinor", "takeRatePct",
      "activeReservations", "reservations30d", "fulfilmentSlaPct", "ratingAvg",
      "depositDisputes", "openIncidents", "supply", "liveSince",
    ]) {
      expect(t0).toHaveProperty(k);
    }
    expect(["lemonsqueezy", "stripe", "paypal"]).toContain(t0.provider);
    expect(t0.supply).toHaveProperty("agents");
    expect(t0.fulfilmentSlaPct).toBeLessThanOrEqual(100);
  });
});
