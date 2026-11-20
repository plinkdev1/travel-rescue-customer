import { describe, expect, test } from "vitest";
import { internal } from "./_generated/api";
import { newBackend, seeded } from "./test.setup";

describe("demo seed", () => {
  test("populates Lisbon + London and a clickable funnel end-to-end", async () => {
    const t = newBackend();
    const result = await t.mutation(internal.seed.run, {});

    expect(result.counts.tiers).toBe(4);
    expect(result.counts.reservations).toBe(6);
    // One demo account for each role a visitor can try, and nothing else.
    expect(result.counts.users).toBe(8);
    // The numbers reported are the numbers stored.
    await t.run(async (ctx) => {
      const users = await ctx.db.query("users").collect();
      expect(users.every((u) => u.isDemo === true && u.authProviders.join() === "demo")).toBe(true);
      expect(users.flatMap((u) => u.roles).sort()).toEqual(["admin", "agent", "customer", "driver", "host", "merchant", "servicer", "spot_owner"]);
      expect(result.counts.providers).toBe(users.filter((u) => u.providerProfile !== undefined).length);
      expect(result.counts.integrations).toBe((await ctx.db.query("integrations").collect()).length);
      expect(result.counts.physicalKits).toBe((await ctx.db.query("physicalKits").collect()).length);
      expect(result.counts.spots).toBe((await ctx.db.query("spots").collect()).length);
    });

    await t.run(async (ctx) => {
      // One tenant, two active regions.
      const tenants = await ctx.db.query("tenants").collect();
      expect(tenants).toHaveLength(1);
      const regions = await ctx.db.query("serviceRegions").collect();
      expect(regions.map((r) => r.name).sort()).toEqual(["Lisbon", "London"]);

      // Spots exist in both regions.
      const spots = await ctx.db.query("spots").collect();
      expect(spots.length).toBeGreaterThanOrEqual(20);
      const byRegion = (id: (typeof regions)[number]["_id"]) =>
        spots.filter((s) => s.serviceRegionId === id).length;
      expect(byRegion(regions[0]._id)).toBeGreaterThan(0);
      expect(byRegion(regions[1]._id)).toBeGreaterThan(0);

      // Reservations cover the key lifecycle states.
      const reservations = await ctx.db.query("reservations").collect();
      const statuses = reservations.map((r) => r.status).sort();
      expect(statuses).toEqual(["active", "completed", "confirmed", "returned", "returned_sealed", "staged"]);

      // The active reservation has a live agent location + a chat thread.
      const active = reservations.find((r) => r.status === "active")!;
      const locations = await ctx.db
        .query("agentLocations")
        .withIndex("by_reservation", (q) => q.eq("reservationId", active._id))
        .collect();
      expect(locations).toHaveLength(1);
      const threads = await ctx.db
        .query("chatThreads")
        .withIndex("by_reservation", (q) => q.eq("reservationId", active._id))
        .collect();
      expect(threads).toHaveLength(1);

      // Money is stored as integer minor units.
      for (const r of reservations) {
        expect(Number.isInteger(r.totalMinor)).toBe(true);
        expect(Number.isInteger(r.depositMinor)).toBe(true);
      }

      // Returned/completed reservations have a released deposit.
      const returned = reservations.find((r) => r.status === "returned")!;
      const releases = await ctx.db
        .query("payments")
        .withIndex("by_reservation", (q) => q.eq("reservationId", returned._id))
        .collect();
      expect(releases.some((p) => p.type === "deposit_release")).toBe(true);

      // Sponsored catalogue items are flagged and attached to brands.
      const sponsored = (await ctx.db.query("kitItems").collect()).filter((k) => k.isSponsored);
      expect(sponsored.length).toBeGreaterThan(0);
      expect(sponsored.every((k) => k.brandId !== undefined)).toBe(true);

      // Payments: Lemon Squeezy is the active Merchant of Record (single provider).
      expect(tenants[0].paymentConfig.activeProvider).toBe("lemonsqueezy");
      expect(tenants[0].paymentConfig.merchantOfRecord).toBe(true);
      expect(tenants[0].enabledCountries).toContain("PT");

      // White-label theming carries brand assets.
      expect(tenants[0].theme?.logos?.faviconUrl).toBeTruthy();
      expect(tenants[0].theme?.buttonStyle).toBe("pill");

      // Countries are seeded with on/off toggles.
      const countries = await ctx.db.query("countries").collect();
      expect(countries.find((c) => c.code === "PT")?.enabled).toBe(true);
      expect(countries.find((c) => c.code === "ES")?.enabled).toBe(false);

      // Integrations key-store includes the active payment provider, enabled.
      const integrations = await ctx.db.query("integrations").collect();
      expect(integrations.find((i) => i.service === "lemonsqueezy")?.enabled).toBe(true);
      expect(integrations.find((i) => i.service === "stripe")?.enabled).toBe(false);

      // Guided tours + onboarding are content-driven and replayable.
      const tours = await ctx.db.query("tours").collect();
      expect(tours.length).toBeGreaterThanOrEqual(2);
      expect(tours.every((tour) => tour.repeatable)).toBe(true);
      const slides = await ctx.db.query("onboardingSlides").collect();
      expect(slides.length).toBeGreaterThanOrEqual(3);
    });
  });

  test("reset clears seeded data", async () => {
    const t = await seeded();
    await t.mutation(internal.seed.reset, {});
    await t.run(async (ctx) => {
      expect(await ctx.db.query("spots").collect()).toHaveLength(0);
      expect(await ctx.db.query("reservations").collect()).toHaveLength(0);
    });
  });
});
