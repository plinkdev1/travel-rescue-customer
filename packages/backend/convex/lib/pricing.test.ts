import { describe, expect, it } from "vitest";
import { computeQuote } from "./pricing";

const DAY = 24 * 60 * 60 * 1000;
const start = Date.UTC(2026, 5, 16);

describe("computeQuote", () => {
  it("prices a 5-day Tier-2 spot rental with a spot discount", () => {
    const q = computeQuote({
      dailyPriceMinor: 1995, // €19.95/day
      depositMinor: 5000,
      startAt: start,
      endAt: start + 5 * DAY,
      quantity: 1,
      discountPct: 10,
    });
    expect(q.days).toBe(5);
    expect(q.rentalMinor).toBe(9975);
    expect(q.discountMinor).toBe(998); // round(997.5)
    expect(q.waiverMinor).toBe(0);
    expect(q.depositMinor).toBe(5000);
    expect(q.creditAppliedMinor).toBe(0);
    expect(q.totalMinor).toBe(8977);
  });

  it("adds Kit Protection as a flat line and scales deposit by quantity", () => {
    const q = computeQuote({
      dailyPriceMinor: 1995,
      depositMinor: 5000,
      startAt: start,
      endAt: start + 5 * DAY,
      quantity: 2,
      waiver: true,
      waiverPriceMinor: 1000,
    });
    expect(q.rentalMinor).toBe(19950);
    expect(q.waiverMinor).toBe(1000);
    expect(q.depositMinor).toBe(10000);
    expect(q.totalMinor).toBe(20950);
  });

  it("clamps wallet credit to the subtotal and never goes negative", () => {
    const q = computeQuote({
      dailyPriceMinor: 1995,
      depositMinor: 5000,
      startAt: start,
      endAt: start + 5 * DAY,
      quantity: 1,
      walletCreditMinor: 999_999,
    });
    expect(q.creditAppliedMinor).toBe(9975);
    expect(q.totalMinor).toBe(0);
  });

  it("treats a same-day window as one billable day", () => {
    const q = computeQuote({
      dailyPriceMinor: 1995,
      depositMinor: 5000,
      startAt: start,
      endAt: start,
      quantity: 1,
    });
    expect(q.days).toBe(1);
    expect(q.rentalMinor).toBe(1995);
  });
});
