/**
 * Smoke test — one fast end-to-end pass over the core loop, the single "is the whole
 * backend wired?" gate (run via `pnpm --filter @rebound/backend smoke`). Complements
 * the focused unit suites; if this is green the product's spine works on the seed.
 */
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import { as, asDemo, day, newBackend } from "./test.setup";

describe("smoke — core loop end-to-end", () => {
  test("12-point backend smoke on the seed", async () => {
    const t = newBackend();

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

    // 7. Sign-in issues a real session that resolves to the account.
    const signIn = await t.mutation(api.auth.signInDemo, { role: "customer" });
    if (signIn.status !== "complete") throw new Error("demo sign-in refused");
    const customer = await as(t, signIn.tokens.userId as never);
    expect((await customer.query(api.users.me, {}))?._id).toBe(signIn.tokens.userId);

    // 8. Pricing quote is positive (and works signed out).
    const quote = await t.query(api.reservations.priceQuote, {
      tierId: tiers[0]._id, startAt: day(30), endAt: day(32), quantity: 1, waiver: false });
    expect(quote.totalMinor).toBeGreaterThan(0);

    // 9. Booking write (an owned spot so parties resolve).
    const handlerSpotId = await t.run(async (ctx) => {
      const s = (await ctx.db.query("spots").collect()).find((x) => x.ownerUserId && x.serviceRegionId === res.regions.lisbon)!;
      return s._id;
    });
    const out = await customer.mutation(api.reservations.createReservation, { tierId: tiers[0]._id, startAt: day(30), endAt: day(32),
      fulfillmentMode: "spot_pickup", spotId: handlerSpotId });
    expect(out.reservationId).toBeTruthy();

    // 10. It shows up in the customer's bookings, and they can track it.
    const mine = await customer.query(api.reservations.listMine, {});
    expect(mine.some((r) => r._id === out.reservationId)).toBe(true);
    expect((await customer.query(api.reservations.tracking, { reservationId: out.reservationId })).status).toBe("confirmed");

    // 11. Notifications centre responds.
    expect(typeof (await customer.query(api.notifications.unreadCount, {}))).toBe("number");

    // 12. The money path exists end-to-end (the seeded completed journey has a payout ledger).
    const completed = await t.run(async (ctx) =>
      (await ctx.db.query("reservations").withIndex("by_status", (q) => q.eq("status", "completed")).first()),
    );
    expect(completed).not.toBeNull();
    const ledger = await (await asDemo(t, "admin")).query(api.payouts.listForReservation, { reservationId: completed!._id });
    expect(Array.isArray(ledger)).toBe(true);
  });
});
