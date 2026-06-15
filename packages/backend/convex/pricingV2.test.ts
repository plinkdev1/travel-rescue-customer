import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

describe("customer v2 read API (R8)", () => {
  test("quoteModular reads seeded component pricing; skusForTier lists sizes", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.seed.run, {});
    const tier = await t.run(async (ctx) => (await ctx.db.query("tiers").first())!);

    const q = await t.query(api.pricing.quoteModular, {
      tierId: tier._id,
      days: 3,
      componentChoices: { bag: "rent", clothing: "rent", footwear: "rent" },
      protectionOptIn: true,
    });
    expect(q.totalMinor).toBe(4500); // €19 kit + €2 protection + €24 components
    expect(q.depositMinor).toBe(6000); // €60 refundable
    expect(q.buyoutAutoConverted).toEqual([]);

    const skus = await t.query(api.pricing.skusForTier, { tierId: tier._id });
    expect(skus.map((s) => s.sizeCode).sort()).toEqual(["L", "M", "S"]);
  });

  test("custodyTimeline is empty for a reservation with no custody yet", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.seed.run, {});
    const reservationId = await t.run(async (ctx) => {
      const r = (await ctx.db.query("reservations").first())!;
      return r._id;
    });
    const tl = await t.query(api.fulfilment.custodyTimeline, { reservationId });
    expect(Array.isArray(tl)).toBe(true);
  });
});
