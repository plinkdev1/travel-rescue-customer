/**
 * TEMPORARY AUDIT FILE — rental-day maths, DST, currency mixing, pure-engine invariants.
 * Each test asserts the CORRECT behaviour; a failure reproduces the bug. Delete after the audit.
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { billableDays, elapsedBillableDays } from "./lib/money";
import { computeQuote, computeCancellationSettlement, computeModularQuote } from "./lib/pricing";
import { computePayouts, computeDeliveryPay, DEFAULT_FEE_CONFIG } from "./lib/fees";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

// deterministic PRNG (mulberry32)
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

async function setup() {
  const t = convexTest(schema, modules);
  const res = await t.mutation(internal.seed.run, {});
  const customer = (await t.query(api.users.getDemoCustomer, {}))!;
  const tiers = await t.query(api.catalogue.listTiers, {});
  const lisbonSpots = await t.query(api.spots.nearby, { regionId: res.regions.lisbon as Id<"serviceRegions"> });
  const londonSpots = await t.query(api.spots.nearby, { regionId: res.regions.london as Id<"serviceRegions"> });
  const adminId = await t.run(async (ctx: any) => (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("admin"))._id as Id<"users">);
  return { t, res, customer, tiers, lisbonSpots, londonSpots, adminId, start: Date.now() + 10 * DAY };
}

describe("AUDIT time", () => {
  test("T1: a Sat->Mon booking across the October clock change is 2 billable days", () => {
    // The app sends device-local midnights. Lisbon/London leave summer time on Sun 25 Oct 2026.
    const start = Date.parse("2026-10-23T23:00:00Z"); // Sat 24 Oct 00:00 local (UTC+1)
    const end = Date.parse("2026-10-26T00:00:00Z"); //   Mon 26 Oct 00:00 local (UTC+0)
    const fmt = (ms: number) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Lisbon", weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(ms);
    const normalWeek = billableDays(Date.parse("2026-10-16T23:00:00Z"), Date.parse("2026-10-18T23:00:00Z")); // Sat 17 -> Mon 19, same local times
    const q = computeQuote({ dailyPriceMinor: 1995, depositMinor: 5000, startAt: start, endAt: end, quantity: 1 });
    console.log("T1 local start:", fmt(start), "| local end:", fmt(end), "| hours:", (end - start) / HOUR, "| billable days:", billableDays(start, end), "(same selection a week earlier:", normalWeek, ") | rental:", q.rentalMinor);
    expect(billableDays(start, end)).toBe(2);
  });

  test("T1b: the spring clock change must not make a 1-night rental cost the same as a same-day one by luck", () => {
    // Sat 28 Mar 2026 00:00 (UTC+0) -> Mon 30 Mar 00:00 (UTC+1): 47h -> still 2 days (ceil hides it).
    const start = Date.parse("2026-03-28T00:00:00Z");
    const end = Date.parse("2026-03-29T23:00:00Z");
    console.log("T1b spring-forward hours:", (end - start) / HOUR, "billable days:", billableDays(start, end));
    expect(billableDays(start, end)).toBe(2);
  });

  test("T2: observation — an inclusive 2-calendar-day selection bills the same as a 1-day selection", () => {
    const mon = Date.parse("2026-07-06T00:00:00Z");
    const oneDay = billableDays(mon, mon); // calendar: tap Mon only
    const twoDays = billableDays(mon, mon + DAY); // calendar: tap Mon then Tue (two highlighted cells)
    const threeDays = billableDays(mon, mon + 2 * DAY);
    console.log("T2 Mon only:", oneDay, "| Mon+Tue:", twoDays, "| Mon..Wed:", threeDays);
    expect(twoDays).toBeGreaterThan(oneDay);
  });

  test("T3: one minute into the window already bills a full day on cancellation", () => {
    const start = Date.parse("2026-07-06T00:00:00Z");
    const s = computeCancellationSettlement({ dailyPriceMinor: 1995, quantity: 1, startAt: start, endAt: start + 3 * DAY, cancelAt: start + 60_000, rentalMinor: 5985, discountMinor: 0, waiverMinor: 0, creditAppliedMinor: 0, totalMinor: 5985, depositMinor: 5000 });
    console.log("T3 cancel 1 min after local-midnight start:", JSON.stringify({ chargeableDays: s.chargeableDays, retained: s.retainedChargeMinor, refund: s.cashRefundMinor }), "| elapsedBillableDays:", elapsedBillableDays(start, start + 60_000, start + 3 * DAY));
    expect(s.chargeableDays).toBe(0);
  });
});

describe("AUDIT currency", () => {
  test("C1: a EUR fixed-amount code is not applied 1:1 to a GBP booking", async () => {
    const { t, tiers, londonSpots, start } = await setup();
    const q = await t.query(api.reservations.priceQuote, { tierId: tiers[0]._id, startAt: start, endAt: start + 2 * DAY, spotId: londonSpots[0]._id, discountCode: "SUMMER5" });
    const code = await t.query(api.content.validateDiscount, { code: "SUMMER5" });
    console.log("C1 quote currency:", q.currency, "| code:", JSON.stringify(code), "| discountMinor applied:", q.discountMinor);
    expect(q.discountMinor).toBe(0);
  });

  test("C2: the tier price list is per currency (EUR 19.95 is not GBP 19.95)", async () => {
    const { t, tiers, lisbonSpots, londonSpots, start } = await setup();
    const a = await t.query(api.reservations.priceQuote, { tierId: tiers[0]._id, startAt: start, endAt: start + 2 * DAY, spotId: lisbonSpots[0]._id });
    const b = await t.query(api.reservations.priceQuote, { tierId: tiers[0]._id, startAt: start, endAt: start + 2 * DAY, spotId: londonSpots[0]._id });
    console.log("C2 Lisbon:", a.rentalMinor, a.currency, "deposit", a.depositMinor, "| London:", b.rentalMinor, b.currency, "deposit", b.depositMinor);
    expect(a.currency).not.toBe(b.currency);
    expect(a.rentalMinor).not.toBe(b.rentalMinor);
  });

  test("C3: wallet credit denominated in EUR is not spent 1:1 on a GBP booking", async () => {
    const { t, customer, tiers, londonSpots, start } = await setup();
    const before = await t.run(async (ctx: any) => (await ctx.db.get(customer._id)).walletCreditMinor);
    const out = await t.mutation(api.reservations.createReservation, {
      userId: customer._id, tierId: tiers[0]._id, startAt: start, endAt: start + 2 * DAY, fulfillmentMode: "spot_pickup", spotId: londonSpots[0]._id, applyCredit: true,
    });
    const r = await t.run(async (ctx: any) => ctx.db.get(out.reservationId));
    console.log("C3 wallet (seeded as EUR credit):", before, "| booking currency:", r.currency, "| creditAppliedMinor:", r.creditAppliedMinor);
    expect(r.creditAppliedMinor).toBe(0);
  });

  test("C4: an add-on priced in EUR is not added 1:1 to a GBP booking", async () => {
    const { t, adminId, tiers, londonSpots, start } = await setup();
    const { addOnId } = await t.mutation(api.catalogueAdmin.createAddOn, { actorUserId: adminId, name: "Rain pack", kind: "addon", priceMinor: 1500, currency: "EUR" });
    const q = await t.query(api.reservations.priceQuote, { tierId: tiers[0]._id, startAt: start, endAt: start + 2 * DAY, spotId: londonSpots[0]._id, addOnIds: [addOnId] });
    console.log("C4 add-on: 1500 EUR | quote currency:", q.currency, "| addOnsMinor:", q.addOnsMinor);
    expect(q.addOnsMinor).toBe(0);
  });

  test("C5: admin.metricsWindowed does not add EUR and GBP minor units into one number", async () => {
    const { t, customer, adminId, tiers, lisbonSpots, londonSpots, start } = await setup();
    const before = await t.query(api.admin.metricsWindowed, { actorUserId: adminId, windowDays: 1 });
    const a = await t.mutation(api.reservations.createReservation, { userId: customer._id, tierId: tiers[0]._id, startAt: start, endAt: start + 2 * DAY, fulfillmentMode: "spot_pickup", spotId: lisbonSpots[0]._id });
    const b = await t.mutation(api.reservations.createReservation, { userId: customer._id, tierId: tiers[0]._id, startAt: start, endAt: start + 2 * DAY, fulfillmentMode: "spot_pickup", spotId: londonSpots[0]._id });
    const after = await t.query(api.admin.metricsWindowed, { actorUserId: adminId, windowDays: 1 });
    console.log("C5 added", a.totalMinor, a.currency, "+", b.totalMinor, b.currency, "=> revenueMinor grew by", after.revenueMinor - before.revenueMinor, "(single number, no currency)");
    expect(after.revenueMinor - before.revenueMinor).not.toBe(a.totalMinor + b.totalMinor);
  });

  test("C6: cross-city return — the London returner is not paid in the Lisbon booking's currency by default", async () => {
    const { t, customer, adminId, tiers, start, res } = await setup();
    const owned = await t.run(async (ctx: any) => {
      const all = (await ctx.db.query("spots").collect()).filter((s: any) => s.ownerUserId);
      return { a: all.find((s: any) => s.serviceRegionId === res.regions.lisbon)._id, b: all.find((s: any) => s.serviceRegionId === res.regions.london)._id };
    });
    const out = await t.mutation(api.reservations.createReservation, { userId: customer._id, tierId: tiers[0]._id, startAt: start, endAt: start + 2 * DAY, fulfillmentMode: "spot_pickup", spotId: owned.a, returnRegionId: res.regions.london as Id<"serviceRegions">, returnSpotId: owned.b });
    await t.run(async (ctx: any) => {
      const r = await ctx.db.get(out.reservationId);
      await ctx.db.patch(out.reservationId, { status: "returned", timeline: [...r.timeline, { status: "returned", at: Date.now() }] });
    });
    await t.mutation(api.payouts.settle, { actorUserId: adminId, reservationId: out.reservationId });
    const rows = await t.run(async (ctx: any) => (await ctx.db.query("payouts").withIndex("by_reservation", (q: any) => q.eq("reservationId", out.reservationId)).collect()).map((p: any) => [p.payeeRole, p.amountMinor, p.currency]));
    console.log("C6 payouts:", JSON.stringify(rows), "| return region currency: GBP");
    expect(rows.find((p: any) => p[0] === "returner")[2]).toBe("GBP");
  });
});

describe("AUDIT pure-engine invariants (fuzz, deterministic seed)", () => {
  test("F1: computeQuote — integers, non-negative, total = rental - discount + waiver + delivery + addOns - credit", () => {
    const r = rng(42);
    const bad: unknown[] = [];
    for (let i = 0; i < 20000; i++) {
      const input = {
        dailyPriceMinor: Math.floor(r() * 20000),
        depositMinor: Math.floor(r() * 40000),
        startAt: 1_800_000_000_000 + Math.floor(r() * 10 * DAY),
        endAt: 1_800_000_000_000 + Math.floor(r() * 40 * DAY),
        quantity: 1 + Math.floor(r() * 4),
        discountPct: r() < 0.5 ? Math.floor(r() * 101) : undefined,
        waiver: r() < 0.5,
        waiverPriceMinor: 1000,
        walletCreditMinor: r() < 0.5 ? Math.floor(r() * 30000) : 0,
        extraDiscountMinor: r() < 0.5 ? Math.floor(r() * 30000) : 0,
        deliveryFeeMinor: r() < 0.5 ? 600 : 0,
        addOnsMinor: r() < 0.3 ? Math.floor(r() * 5000) : 0,
      };
      const q = computeQuote(input);
      const nums = [q.rentalMinor, q.discountMinor, q.waiverMinor, q.deliveryFeeMinor, q.addOnsMinor, q.depositMinor, q.creditAppliedMinor, q.totalMinor];
      const ok = nums.every((n) => Number.isInteger(n) && n >= 0) && q.totalMinor === q.rentalMinor - q.discountMinor + q.waiverMinor + q.deliveryFeeMinor + q.addOnsMinor - q.creditAppliedMinor && q.discountMinor <= q.rentalMinor;
      if (!ok && bad.length < 3) bad.push({ input, q });
    }
    console.log("F1 violations:", bad.length, JSON.stringify(bad[0] ?? null));
    expect(bad.length).toBe(0);
  });

  test("F2: computeCancellationSettlement conserves money when the price is unchanged since booking", () => {
    const r = rng(7);
    const bad: unknown[] = [];
    let checked = 0;
    for (let i = 0; i < 20000; i++) {
      const dailyPriceMinor = 1 + Math.floor(r() * 20000);
      const startAt = 1_800_000_000_000;
      const endAt = startAt + Math.floor(r() * 20 * DAY);
      const quantity = 1 + Math.floor(r() * 3);
      const q = computeQuote({ dailyPriceMinor, depositMinor: 5000, startAt, endAt, quantity, discountPct: r() < 0.5 ? Math.floor(r() * 101) : undefined, waiver: r() < 0.5, waiverPriceMinor: 1000, walletCreditMinor: r() < 0.5 ? Math.floor(r() * 30000) : 0, extraDiscountMinor: r() < 0.3 ? Math.floor(r() * 5000) : 0, deliveryFeeMinor: r() < 0.5 ? 600 : 0, addOnsMinor: r() < 0.3 ? 1500 : 0 });
      const cancelAt = startAt - DAY + Math.floor(r() * 25 * DAY);
      const s = computeCancellationSettlement({ dailyPriceMinor, quantity, startAt, endAt, cancelAt, rentalMinor: q.rentalMinor, discountMinor: q.discountMinor, waiverMinor: q.waiverMinor, creditAppliedMinor: q.creditAppliedMinor, totalMinor: q.totalMinor, depositMinor: q.depositMinor });
      checked++;
      const paid = q.totalMinor + q.creditAppliedMinor; // cash + credit
      const back = s.cashRefundMinor + s.creditRestoredMinor;
      const ints = [s.retainedRentalMinor, s.retainedDiscountMinor, s.retainedChargeMinor, s.creditRestoredMinor, s.cashRefundMinor].every((n) => Number.isInteger(n) && n >= 0);
      const conserved = paid - back === s.retainedChargeMinor; // customer ends up paying exactly the retained charge
      const bounded = s.cashRefundMinor <= q.totalMinor && s.creditRestoredMinor <= q.creditAppliedMinor;
      if (!(ints && conserved && bounded) && bad.length < 3) bad.push({ q, s, paid, back });
    }
    console.log("F2 cases:", checked, "violations:", bad.length, JSON.stringify(bad[0] ?? null));
    expect(bad.length).toBe(0);
  });

  test("F3: computePayouts — provider lines + platform net always equal the rental (default fee config)", () => {
    const r = rng(99);
    let over = 0; let worst: unknown = null; let n = 0;
    for (let i = 0; i < 20000; i++) {
      const rentalMinor = Math.floor(r() * 30000);
      const days = 1 + Math.floor(r() * 10);
      const bd = computePayouts({ rentalMinor, currency: "EUR", parties: { handler: true, returner: true, servicer: true, storageDays: days } });
      const leg1 = computeDeliveryPay({ rentalMinor, legType: "delivery", distanceKm: r() * 6 }).totalMinor;
      const leg2 = computeDeliveryPay({ rentalMinor, legType: "pickup", distanceKm: r() * 6 }).totalMinor;
      n++;
      const allOut = bd.providerTotalMinor + leg1 + leg2;
      if (allOut > rentalMinor) { over++; if (!worst) worst = { rentalMinor, days, static: bd.providerTotalMinor, legs: leg1 + leg2, allOut, platformNetReported: bd.platformNetMinor, overAllocatedFlag: bd.overAllocated }; }
    }
    console.log("F3 delivery rentals where total provider payouts exceed the rental:", over, "/", n, "| first:", JSON.stringify(worst), "| default customerDeliveryFee:", JSON.stringify(DEFAULT_FEE_CONFIG.customerDeliveryFee));
    expect(over).toBe(0);
  });

  test("F4: computeModularQuote rejects NaN / fractional / negative days instead of pricing them", () => {
    const a = computeModularQuote({ days: NaN, componentChoices: { bag: "rent", clothing: "rent" } });
    const b = computeModularQuote({ days: -5, componentChoices: { bag: "rent" } });
    console.log("F4 NaN days -> total:", String(a.totalMinor), "deposit:", a.depositMinor, "| -5 days -> days:", b.days, "total:", b.totalMinor);
    expect(Number.isFinite(a.totalMinor)).toBe(true);
  });
});
