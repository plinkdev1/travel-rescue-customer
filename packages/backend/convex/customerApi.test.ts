import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);
const DAY = 24 * 60 * 60 * 1000;

async function seeded() {
  const t = convexTest(schema, modules);
  const res = await t.mutation(internal.seed.run, {});
  return { t, res };
}

describe("customer read API", () => {
  test("tenants.getCurrent + getTheme expose branding without secrets", async () => {
    const { t } = await seeded();
    const tenant = await t.query(api.tenants.getCurrent, {});
    expect(tenant.slug).toBe("rebound");
    expect(tenant.payments.activeProvider).toBe("lemonsqueezy");
    expect(tenant.payments.merchantOfRecord).toBe(true);
    // No secret material is ever projected.
    expect(JSON.stringify(tenant)).not.toMatch(/ciphertext|secret/i);

    const theme = await t.query(api.tenants.getTheme, {});
    expect(theme.buttonStyle).toBe("pill");
    expect(theme.theme?.logos?.faviconUrl).toBeTruthy();
  });

  test("regions.list returns active regions with live spot counts", async () => {
    const { t } = await seeded();
    const regions = await t.query(api.regions.list, {});
    expect(regions.map((r) => r.name).sort()).toEqual(["Lisbon", "London"]);
    for (const r of regions) {
      expect(r.spotCount).toBeGreaterThan(0);
      expect(r.priceFromMinor).toBeGreaterThan(0);
    }
  });

  test("catalogue.listTiers is sorted; getTierContents resolves items + brands", async () => {
    const { t } = await seeded();
    const tiers = await t.query(api.catalogue.listTiers, {});
    expect(tiers.map((tier) => tier.level)).toEqual([1, 2, 3, 4]);

    const contents = await t.query(api.catalogue.getTierContents, { tierId: tiers[1]._id });
    expect(contents.tier.name).toBe("Comfort");
    expect(contents.items.length).toBeGreaterThan(0);
    // Comfort outfit is sponsored and brand-attributed.
    expect(contents.items.some((i) => i.isSponsored && i.brand)).toBe(true);
    // Every item has a positive quantity.
    expect(contents.items.every((i) => i.quantity >= 1)).toBe(true);
  });

  test("spots.nearby sorts by distance with walk time + per-tier availability", async () => {
    const { t, res } = await seeded();
    const lisbon = res.regions.lisbon as Id<"serviceRegions">;
    const spots = await t.query(api.spots.nearby, { regionId: lisbon });
    expect(spots.length).toBe(13); // 12 standard + 1 renting-spot host point (F)
    // Ascending distance.
    for (let i = 1; i < spots.length; i++) {
      expect(spots[i].distanceMeters).toBeGreaterThanOrEqual(spots[i - 1].distanceMeters);
    }
    expect(spots[0].walkMinutes).toBeGreaterThanOrEqual(1);
    expect(spots[0].availableByTier.length).toBe(4);

    // Tier filter only returns spots with availability at that level.
    const tier3 = await t.query(api.spots.nearby, { regionId: lisbon, tierLevel: 3 });
    expect(tier3.every((s) => s.availableByTier.some((c) => c.level === 3 && c.available > 0))).toBe(
      true,
    );

    const detail = await t.query(api.spots.get, { spotId: spots[0]._id });
    expect(detail.region?.currency).toBe("EUR");
    expect(detail.hours).toBeTruthy();
  });

  test("reservations.priceQuote matches the pricing engine + applies a percent code", async () => {
    const { t, res } = await seeded();
    const lisbon = res.regions.lisbon as Id<"serviceRegions">;
    const tiers = await t.query(api.catalogue.listTiers, {});
    const tier2 = tiers[1];
    const start = Date.UTC(2026, 5, 16);

    const quote = await t.query(api.reservations.priceQuote, {
      tierId: tier2._id,
      startAt: start,
      endAt: start + 5 * DAY,
      quantity: 1,
    });
    expect(quote.currency).toBe("EUR");
    expect(quote.days).toBe(5);
    expect(quote.rentalMinor).toBe(tier2.dailyPriceMinor * 5);
    expect(quote.totalMinor).toBe(quote.rentalMinor - quote.discountMinor + quote.waiverMinor);

    // TRAVEL10 (10% off) is seeded + enabled.
    const withCode = await t.query(api.reservations.priceQuote, {
      tierId: tier2._id,
      startAt: start,
      endAt: start + 5 * DAY,
      quantity: 1,
      discountCode: "TRAVEL10",
    });
    expect(withCode.appliedCode?.code).toBe("TRAVEL10");
    expect(withCode.discountMinor).toBeGreaterThan(0);
    expect(withCode.totalMinor).toBeLessThan(quote.totalMinor);

    // Currency follows the spot's region (London → GBP).
    const londonSpots = await t.query(api.spots.nearby, {
      regionId: res.regions.london as Id<"serviceRegions">,
    });
    const gbpQuote = await t.query(api.reservations.priceQuote, {
      tierId: tier2._id,
      startAt: start,
      endAt: start + 2 * DAY,
      spotId: londonSpots[0]._id,
    });
    expect(gbpQuote.currency).toBe("GBP");
  });

  test("content.onboarding + tours + validateDiscount are content-driven", async () => {
    const { t } = await seeded();
    const slides = await t.query(api.content.onboarding, { app: "customer" });
    expect(slides.length).toBe(3);
    expect(slides.map((s) => s.order)).toEqual([0, 1, 2]);

    const tours = await t.query(api.content.tours, { app: "customer" });
    expect(tours.length).toBe(2);
    expect(tours.every((tour) => tour.repeatable)).toBe(true);
    expect(tours[0].steps.length).toBeGreaterThan(0);

    const ok = await t.query(api.content.validateDiscount, { code: "TRAVEL10" });
    expect(ok.valid).toBe(true);
    const bad = await t.query(api.content.validateDiscount, { code: "NOPE" });
    expect(bad.valid).toBe(false);
  });

  test("reviews.listForSubject summarises stars for a spot", async () => {
    const { t, res } = await seeded();
    const lisbon = res.regions.lisbon as Id<"serviceRegions">;
    const spots = await t.query(api.spots.nearby, { regionId: lisbon });
    // The seed leaves reviews on a couple of Lisbon spots; find one with reviews.
    let found = false;
    for (const s of spots) {
      const summary = await t.query(api.reviews.listForSubject, {
        subjectType: "spot",
        subjectId: s._id,
      });
      if (summary.count > 0) {
        expect(summary.averageStars).toBeGreaterThan(0);
        found = true;
        break;
      }
    }
    expect(found).toBe(true);
  });

  test("createReservation books an order + records the (test) charge and deposit hold", async () => {
    const { t, res } = await seeded();
    const lisbon = res.regions.lisbon as Id<"serviceRegions">;
    const tiers = await t.query(api.catalogue.listTiers, {});
    const spots = await t.query(api.spots.nearby, { regionId: lisbon });
    const customer = (await t.query(api.users.getDemoCustomer, {}))!;
    const start = Date.UTC(2026, 5, 20);

    const out = await t.mutation(api.reservations.createReservation, {
      userId: customer._id,
      tierId: tiers[1]._id,
      startAt: start,
      endAt: start + 2 * DAY,
      quantity: 1,
      fulfillmentMode: "spot_pickup",
      spotId: spots[0]._id,
      discountCode: "TRAVEL10",
    });
    expect(out.reservationId).toBeTruthy();
    expect(out.testMode).toBe(true);

    const list = await t.query(api.reservations.listForUser, { userId: customer._id });
    expect(list.some((r) => r._id === out.reservationId && r.status === "confirmed")).toBe(true);

    const detail = await t.query(api.admin.getReservation, { reservationId: out.reservationId });
    expect(detail.payments.some((p) => p.type === "rental" && p.status === "succeeded")).toBe(true);
    expect(detail.payments.some((p) => p.type === "deposit_hold")).toBe(true);
  });
});
