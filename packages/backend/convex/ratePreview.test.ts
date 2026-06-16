/**
 * Provider earnings preview — per-capability rates resolved from the tenant feeConfig.
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

async function seeded() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.run, {});
  return t;
}

const expectedFor = (rule: { kind: string; value: number }, base: number) =>
  rule.kind === "fixed" ? Math.round(rule.value) : Math.round((base * rule.value) / 10000);

describe("provider earnings preview", () => {
  test("a driver sees delivery + pickup rates; a servicer sees the servicer rate — consistent with the rule", async () => {
    const t = await seeded();
    const uid = await t.run(async (ctx: any) => (await ctx.db.query("users").first())._id);

    // Driver capabilities → delivery + pickup
    await t.run(async (ctx: any) =>
      ctx.db.patch(uid, { providerProfile: { type: "driver", capabilities: ["delivery", "pickup"], ratingAvg: 5, ratingCount: 0, status: "active" } }),
    );
    const d = await t.query(api.payouts.ratePreview, { providerUserId: uid, sampleRentalMinor: 10000 });
    expect(d.rates.map((r: any) => r.role).sort()).toEqual(["delivery", "pickup"]);
    for (const r of d.rates) expect(r.exampleMinor).toBe(expectedFor(r.rule, 10000));

    // Servicer (type-based) → servicer rate
    await t.run(async (ctx: any) =>
      ctx.db.patch(uid, { providerProfile: { type: "servicer", capabilities: [], ratingAvg: 5, ratingCount: 0, status: "active" } }),
    );
    const s = await t.query(api.payouts.ratePreview, { providerUserId: uid, sampleRentalMinor: 10000 });
    expect(s.rates.map((r: any) => r.role)).toContain("servicer");
    const svc = s.rates.find((r: any) => r.role === "servicer")!;
    expect(svc.exampleMinor).toBe(expectedFor(svc.rule, 10000));
    expect(svc.exampleMinor).toBeGreaterThan(0);
  });
});
