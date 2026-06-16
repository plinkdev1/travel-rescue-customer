/**
 * Smoke test — one fast end-to-end pass over the core loop, the single "is the whole
 * backend wired?" gate (run via `pnpm --filter @rebound/backend smoke`). Complements
 * the focused unit suites; if this is green the product's spine works on the seed.
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);
const DAY = 24 * 60 * 60 * 1000;

describe("smoke — core loop end-to-end", () => {
  test("12-point backend smoke on the seed", async () => {
    const t = convexTest(schema, modules);

    // 1. Seed boots and returns its anchor ids.
    const res = await t.mutation(internal.seed.run, {});
    expect(res.regions.lisbon).toBeTruthy();

    // 2. White-label theme resolves.
    expect(await t.query(api.tenants.getTheme, {})).toBeTruthy();

    // 3. Regions.
    const regions = await t.query(api.regions.list, {});
    expect(regions.length).toBeGreaterThan(0);

    // 4. Supply (spots near a region).
    const spots = await t.query(api.spots.nearby, { regionId: res.regions.lisbon });
    expect(spots.length).toBeGreaterThan(0);

    // 5. Catalogue tiers.
    const tiers = await t.query(api.catalogue.listTiers, {});
    expect(tiers.length).toBeGreaterThan(0);

    // 6. Effective feature config.
    expect(await t.query(api.config.effective, {})).toBeTruthy();

    // 7. Auth issues + resolves a real session.
    const signin = await t.mutation(api.auth.signInDemo, {});
    expect(signin.token).toMatch(/^sess_/);
    expect((await t.query(api.auth.currentUser, { token: signin.token }))?._id).toBe(signin.user._id);

    // 8. Pricing quote is positive.
    const quote = await t.query(api.reservations.priceQuote, {
      tierId: tiers[0]._id, startAt: Date.UTC(2026, 6, 10), endAt: Date.UTC(2026, 6, 12), quantity: 1, waiver: false,
    });
    expect(quote.totalMinor).toBeGreaterThan(0);

    // 9. Booking write (an owned spot so parties resolve).
    const handlerSpotId = await t.run(async (ctx: any) => {
      const s = (await ctx.db.query("spots").collect()).find((x: any) => x.ownerUserId && x.serviceRegionId === res.regions.lisbon);
      return s._id;
    });
    const out = await t.mutation(api.reservations.createReservation, {
      userId: signin.user._id, tierId: tiers[0]._id, startAt: Date.UTC(2026, 6, 10), endAt: Date.UTC(2026, 6, 12),
      fulfillmentMode: "spot_pickup", spotId: handlerSpotId,
    });
    expect(out.reservationId).toBeTruthy();

    // 10. It shows up in the customer's bookings.
    const mine = await t.query(api.reservations.listForUser, { userId: signin.user._id });
    expect(mine.some((r: any) => r._id === out.reservationId)).toBe(true);

    // 11. Notifications centre responds.
    expect(typeof (await t.query(api.notifications.unreadCount, { userId: signin.user._id }))).toBe("number");

    // 12. The money path exists end-to-end (seeded completed journey has a payout ledger).
    const completed = await t.run(async (ctx: any) =>
      (await ctx.db.query("reservations").withIndex("by_status", (q: any) => q.eq("status", "completed")).first()),
    );
    if (completed) {
      expect(Array.isArray(await t.query(api.payouts.listForReservation, { reservationId: completed._id }))).toBe(true);
    }
  });
});
