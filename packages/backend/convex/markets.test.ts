/**
 * Market scaffolding — stand up a new city + starter node topology in one call.
 */
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { as, demoUser, seeded } from "./test.setup";

describe("market scaffolding", () => {
  test("scaffoldMarket enables the country + creates the region + a starter node topology", async () => {
    const t = await seeded();
    const adminId = await t.run(async (ctx: any) => (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("admin"))._id);

    const out = await (await as(t, adminId)).mutation(api.markets.scaffoldMarket, { country: "FR", countryName: "France", regionName: "Paris",
      currency: "EUR", center: { lat: 48.8566, lng: 2.3522 },
      bounds: { ne: { lat: 48.91, lng: 2.46 }, sw: { lat: 48.81, lng: 2.22 } }, dispensePoints: 3 });
    expect(out.ok).toBe(true);
    expect(out.nodesCreated).toBe(4); // 1 trusted hub + 3 sealed-only points

    await t.run(async (ctx: any) => {
      expect((await ctx.db.get(out.regionId)).name).toBe("Paris");
      const country = (await ctx.db.query("countries").collect()).find((c: any) => c.code === "FR");
      expect(country.enabled).toBe(true);
      const nodes = await ctx.db.query("nodes").withIndex("by_region", (q: any) => q.eq("serviceRegionId", out.regionId)).collect();
      expect(nodes.length).toBe(4);
      expect(nodes.filter((n: any) => n.trustTier === "trusted").length).toBe(1);
      expect(nodes.filter((n: any) => n.trustTier === "sealed_only").length).toBe(3);
    });
  });

  test("a non-admin cannot scaffold a market", async () => {
    const t = await seeded();
    const customer = (await demoUser(t, "customer"));
    await expect(
      (await as(t, customer._id)).mutation(api.markets.scaffoldMarket, { country: "FR", regionName: "Paris", currency: "EUR",
        center: { lat: 48.85, lng: 2.35 }, bounds: { ne: { lat: 49, lng: 2.5 }, sw: { lat: 48.7, lng: 2.2 } } }),
    ).rejects.toThrow();
  });
});
