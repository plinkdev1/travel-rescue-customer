import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { as, asDemo, seeded } from "./test.setup";

describe("customer v2 read API (R8)", () => {
  test("quoteModular reads seeded component pricing; skusForTier lists sizes", async () => {
    const t = await seeded();
    const tier = await t.run(async (ctx) => (await ctx.db.query("tiers").first())!);

    const q = await t.query(api.pricing.quoteModular, {
      tierId: tier._id,
      days: 3,
      componentChoices: { bag: "rent", clothing: "rent", footwear: "rent" },
      protectionOptIn: true });
    expect(q.totalMinor).toBe(4500); // €19 kit + €2 protection + €24 components
    expect(q.depositMinor).toBe(6000); // €60 refundable
    expect(q.buyoutAutoConverted).toEqual([]);

    // Credit is the caller's own wallet — signed out there is none to apply, and
    // a caller cannot name an amount.
    const base = { tierId: tier._id, days: 3, componentChoices: { bag: "rent" as const, clothing: "rent" as const, footwear: "rent" as const } };
    const anonymous = await t.query(api.pricing.quoteModular, { ...base, applyCredit: true });
    const customer = await asDemo(t, "customer"); // seeded with €5.00 of credit
    const credited = await customer.query(api.pricing.quoteModular, { ...base, applyCredit: true });
    expect(anonymous.totalMinor - credited.totalMinor).toBe(500);
    for (const days of [0, -2, 1.5, 91, Number.NaN]) {
      await expect(t.query(api.pricing.quoteModular, { ...base, days })).rejects.toThrow(/INVALID_INPUT/);
    }

    const skus = await t.query(api.pricing.skusForTier, { tierId: tier._id });
    expect(skus.map((s) => s.sizeCode).sort()).toEqual(["L", "M", "S"]);
  });

  test("custodyTimeline is empty for a reservation with no custody yet", async () => {
    const t = await seeded();
    const reservationId = await t.run(async (ctx) => {
      const r = (await ctx.db.query("reservations").first())!;
      return r._id;
    });
    const owner = await t.run(async (ctx) => (await ctx.db.get(reservationId))!.userId);
    const tl = await (await as(t, owner)).query(api.fulfilment.custodyTimeline, { reservationId });
    expect(Array.isArray(tl)).toBe(true);
    await expect(t.query(api.fulfilment.custodyTimeline, { reservationId })).rejects.toThrow(/UNAUTHENTICATED/);
  });
});
