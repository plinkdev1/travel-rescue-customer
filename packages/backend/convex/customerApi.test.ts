import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { as, asDemo, day, demoUser, newBackend, secondTenant } from "./test.setup";

const DAY = 24 * 60 * 60 * 1000;

async function seeded() {
  const t = newBackend();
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
    const start = day(30);

    const quote = await t.query(api.reservations.priceQuote, {
      tierId: tier2._id,
      startAt: start,
      endAt: start + 5 * DAY,
      quantity: 1 });
    expect(quote.currency).toBe("EUR");
    expect(quote.days).toBe(5);
    expect(quote.rentalMinor).toBe(tier2.dailyPriceMinor * 5);
    expect(quote.totalMinor).toBe(quote.rentalMinor - quote.discountMinor + quote.waiverMinor);

    // TRAVEL10 (10% off) is seeded + enabled — but a quote only applies a code
    // the caller has claimed, so a quote cannot be used to guess codes.
    const coded = { tierId: tier2._id, startAt: start, endAt: start + 5 * DAY, quantity: 1, discountCode: "TRAVEL10" };
    const anonymous = await t.query(api.reservations.priceQuote, coded);
    expect(anonymous.appliedCode).toBeNull();
    expect(anonymous.totalMinor).toBe(quote.totalMinor);
    const customer = await asDemo(t, "customer");
    expect((await customer.query(api.reservations.priceQuote, coded)).appliedCode).toBeNull(); // not claimed yet
    expect(await customer.mutation(api.discounts.claim, { code: " travel10 " })).toMatchObject({ valid: true, code: "TRAVEL10", kind: "percent", value: 10 });
    const withCode = await customer.query(api.reservations.priceQuote, coded);
    expect(withCode.appliedCode?.code).toBe("TRAVEL10");
    expect(withCode.discountMinor).toBeGreaterThan(0);
    expect(withCode.totalMinor).toBeLessThan(quote.totalMinor);
    // Someone else's claim is theirs alone.
    expect((await (await asDemo(t, "driver")).query(api.reservations.priceQuote, coded)).appliedCode).toBeNull();

    // Currency follows the spot's region (London → GBP).
    const londonSpots = await t.query(api.spots.nearby, {
      regionId: res.regions.london as Id<"serviceRegions"> });
    const gbpQuote = await t.query(api.reservations.priceQuote, {
      tierId: tier2._id,
      startAt: start,
      endAt: start + 2 * DAY,
      spotId: londonSpots[0]._id });
    expect(gbpQuote.currency).toBe("GBP");
  });

  test("content.onboarding + tours are content-driven; discount codes are checked through a rate-limited claim", async () => {
    const { t } = await seeded();
    const slides = await t.query(api.content.onboarding, { app: "customer" });
    expect(slides.length).toBe(3);
    expect(slides.map((s) => s.order)).toEqual([0, 1, 2]);

    const tours = await t.query(api.content.tours, { app: "customer" });
    expect(tours.length).toBe(2);
    expect(tours.every((tour) => tour.repeatable)).toBe(true);
    expect(tours[0].steps.length).toBeGreaterThan(0);

    const customer = await asDemo(t, "customer");
    expect((await customer.mutation(api.discounts.claim, { code: "TRAVEL10" })).valid).toBe(true);
    expect(await customer.query(api.discounts.mine, {})).toMatchObject({ code: "TRAVEL10" });
    expect(await customer.mutation(api.discounts.claim, { code: "NOPE" })).toEqual({ valid: false, reason: "NOT_FOUND" });
    await customer.mutation(api.discounts.clear, {});
    expect(await customer.query(api.discounts.mine, {})).toBeNull();
    // Checking a code needs an account, and is slowed per account.
    await expect(t.mutation(api.discounts.claim, { code: "TRAVEL10" })).rejects.toThrow(/UNAUTHENTICATED/);
    let limited = false;
    for (let i = 0; i < 12 && !limited; i++) {
      await customer.mutation(api.discounts.claim, { code: `GUESS${i}` }).catch((e) => {
        if (!/RATE_LIMITED/.test(String(e))) throw e;
        limited = true;
      });
    }
    expect(limited).toBe(true);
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
        subjectId: s._id });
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
    const customer = (await demoUser(t, "customer"));
    const start = day(34);
    await (await as(t, customer._id)).mutation(api.discounts.claim, { code: "TRAVEL10" });
    const redeemedBefore = await t.run(async (ctx) => (await ctx.db.query("discountCodes").collect()).find((c) => c.code === "TRAVEL10")!.redeemedCount);

    const out = await (await as(t, customer._id)).mutation(api.reservations.createReservation, {
      tierId: tiers[1]._id,
      startAt: start,
      endAt: start + 2 * DAY,
      quantity: 1,
      fulfillmentMode: "spot_pickup",
      spotId: spots[0]._id,
      discountCode: "TRAVEL10" });
    expect(out.reservationId).toBeTruthy();
    expect(out.testMode).toBe(true);

    const list = await (await as(t, customer._id)).query(api.reservations.listMine, {});
    expect(list.some((r) => r._id === out.reservationId && r.status === "confirmed")).toBe(true);

    const detail = await (await asDemo(t, "admin")).query(api.admin.getReservation, { reservationId: out.reservationId });
    expect(detail.payments.some((p) => p.type === "rental" && p.status === "succeeded")).toBe(true);
    expect(detail.payments.some((p) => p.type === "deposit_hold")).toBe(true);
    expect(detail.discountMinor).toBeGreaterThan(0);

    // The code was redeemed once and the claim is spent.
    const redeemedAfter = await t.run(async (ctx) => (await ctx.db.query("discountCodes").collect()).find((c) => c.code === "TRAVEL10")!.redeemedCount);
    expect(redeemedAfter).toBe(redeemedBefore + 1);
    expect(await (await as(t, customer._id)).query(api.discounts.mine, {})).toBeNull();
  });

  test("a booking attempt sent twice creates one booking", async () => {
    const { t, res } = await seeded();
    const tiers = await t.query(api.catalogue.listTiers, {});
    const spots = await t.query(api.spots.nearby, { regionId: res.regions.lisbon as Id<"serviceRegions"> });
    const customer = await asDemo(t, "customer");
    const attempt = {
      tierId: tiers[0]._id,
      startAt: day(40),
      endAt: day(42),
      fulfillmentMode: "spot_pickup" as const,
      spotId: spots[0]._id,
      clientRequestId: "attempt-0001-abcdef",
    };
    const before = (await customer.query(api.reservations.listMine, {})).length;
    const first = await customer.mutation(api.reservations.createReservation, attempt);
    const second = await customer.mutation(api.reservations.createReservation, attempt);
    expect(second.reservationId).toBe(first.reservationId);
    expect(second.repeated).toBe(true);
    expect((await customer.query(api.reservations.listMine, {})).length).toBe(before + 1);
  });

  test("a booking is made by the caller, in the caller's tenant, out of the caller's own things", async () => {
    const { t, res } = await seeded();
    const tiers = await t.query(api.catalogue.listTiers, {});
    const spots = await t.query(api.spots.nearby, { regionId: res.regions.lisbon as Id<"serviceRegions"> });
    const window = { tierId: tiers[0]._id, startAt: day(50), endAt: day(52) };
    // Not signed in: no booking.
    await expect(t.mutation(api.reservations.createReservation, { ...window, fulfillmentMode: "spot_pickup", spotId: spots[0]._id })).rejects.toThrow(/UNAUTHENTICATED/);
    // A customer of another tenant cannot book this tenant's catalogue.
    const other = await secondTenant(t);
    await expect(
      (await as(t, other.customerId)).mutation(api.reservations.createReservation, { ...window, fulfillmentMode: "spot_pickup", spotId: spots[0]._id }),
    ).rejects.toThrow(/TIER_NOT_FOUND/);
    // Delivery to an address that belongs to someone else is refused.
    const customer = await demoUser(t, "customer");
    const address = await t.run(async (ctx) => (await ctx.db.query("addresses").collect()).find((a) => a.userId === customer._id)!);
    await expect(
      (await asDemo(t, "driver")).mutation(api.reservations.createReservation, { ...window, fulfillmentMode: "delivery", deliveryAddressId: address._id }),
    ).rejects.toThrow(/NOT_FOUND/);
    // Nonsense quantities and windows are refused, not clamped.
    const mine = await asDemo(t, "customer");
    for (const quantity of [0, -1, 1.5, 11, Number.NaN]) {
      await expect(mine.mutation(api.reservations.createReservation, { ...window, quantity, fulfillmentMode: "spot_pickup", spotId: spots[0]._id })).rejects.toThrow(/INVALID_INPUT/);
    }
    await expect(
      mine.mutation(api.reservations.createReservation, { tierId: tiers[0]._id, startAt: day(50), endAt: day(49), fulfillmentMode: "spot_pickup", spotId: spots[0]._id }),
    ).rejects.toThrow(/INVALID_INPUT/);
    await expect(
      mine.mutation(api.reservations.createReservation, { tierId: tiers[0]._id, startAt: day(-30), endAt: day(-28), fulfillmentMode: "spot_pickup", spotId: spots[0]._id }),
    ).rejects.toThrow(/IN_THE_PAST/);
  });
});
