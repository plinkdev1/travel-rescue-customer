import { describe, expect, it } from "vitest";
import { computeQuote, computeCancellationSettlement } from "./pricing";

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

  it("adds a customer delivery fee to the charge", () => {
    const q = computeQuote({
      dailyPriceMinor: 1995,
      depositMinor: 5000,
      startAt: start,
      endAt: start + 2 * DAY,
      quantity: 1,
      deliveryFeeMinor: 600,
    });
    expect(q.deliveryFeeMinor).toBe(600);
    expect(q.totalMinor).toBe(3990 + 600); // rental (1995×2) + delivery fee
  });
});

describe("computeCancellationSettlement", () => {
  const win = { startAt: start, endAt: start + 5 * DAY };

  it("cancelled before the window starts → full refund, nothing charged", () => {
    const q = computeQuote({ dailyPriceMinor: 1995, depositMinor: 5000, quantity: 1, ...win });
    const s = computeCancellationSettlement({
      dailyPriceMinor: 1995,
      quantity: 1,
      ...win,
      cancelAt: start - DAY,
      rentalMinor: q.rentalMinor,
      discountMinor: q.discountMinor,
      waiverMinor: q.waiverMinor,
      creditAppliedMinor: q.creditAppliedMinor,
      totalMinor: q.totalMinor,
      depositMinor: q.depositMinor,
    });
    expect(s.chargeableDays).toBe(0);
    expect(s.fullDays).toBe(5);
    expect(s.retainedChargeMinor).toBe(0);
    expect(s.cashRefundMinor).toBe(9975); // the whole rental back
    expect(s.depositReleaseMinor).toBe(5000);
    expect(s.creditRestoredMinor).toBe(0);
  });

  it("cancelled after 2 of 5 days → keeps 2 days, refunds the remaining 3 + deposit", () => {
    const q = computeQuote({ dailyPriceMinor: 1995, depositMinor: 5000, quantity: 1, ...win });
    const s = computeCancellationSettlement({
      dailyPriceMinor: 1995,
      quantity: 1,
      ...win,
      cancelAt: start + 2 * DAY,
      rentalMinor: q.rentalMinor,
      discountMinor: q.discountMinor,
      waiverMinor: q.waiverMinor,
      creditAppliedMinor: q.creditAppliedMinor,
      totalMinor: q.totalMinor,
      depositMinor: q.depositMinor,
    });
    expect(s.chargeableDays).toBe(2);
    expect(s.retainedRentalMinor).toBe(3990); // 1995 × 2
    expect(s.retainedChargeMinor).toBe(3990);
    expect(s.cashRefundMinor).toBe(5985); // 9975 − 3990
    expect(s.depositReleaseMinor).toBe(5000);
  });

  it("pro-rates the original discount onto the retained days", () => {
    const q = computeQuote({ dailyPriceMinor: 1995, depositMinor: 5000, quantity: 1, discountPct: 10, ...win });
    expect(q.discountMinor).toBe(998);
    const s = computeCancellationSettlement({
      dailyPriceMinor: 1995,
      quantity: 1,
      ...win,
      cancelAt: start + 2 * DAY,
      rentalMinor: q.rentalMinor,
      discountMinor: q.discountMinor,
      waiverMinor: q.waiverMinor,
      creditAppliedMinor: q.creditAppliedMinor,
      totalMinor: q.totalMinor,
      depositMinor: q.depositMinor,
    });
    expect(s.retainedRentalMinor).toBe(3990);
    expect(s.retainedDiscountMinor).toBe(399); // round(998 × 3990 / 9975)
    expect(s.retainedChargeMinor).toBe(3591);
    expect(s.cashRefundMinor).toBe(5386); // total 8977 − retained 3591
  });

  it("restores wallet credit applied to the now-waived days", () => {
    const q = computeQuote({ dailyPriceMinor: 1995, depositMinor: 5000, quantity: 1, walletCreditMinor: 9975, ...win });
    expect(q.creditAppliedMinor).toBe(9975);
    expect(q.totalMinor).toBe(0);
    const s = computeCancellationSettlement({
      dailyPriceMinor: 1995,
      quantity: 1,
      ...win,
      cancelAt: start + 2 * DAY,
      rentalMinor: q.rentalMinor,
      discountMinor: q.discountMinor,
      waiverMinor: q.waiverMinor,
      creditAppliedMinor: q.creditAppliedMinor,
      totalMinor: q.totalMinor,
      depositMinor: q.depositMinor,
    });
    expect(s.retainedChargeMinor).toBe(3990);
    expect(s.creditRestoredMinor).toBe(5985); // 9975 − 3990 kept
    expect(s.cashRefundMinor).toBe(0); // nothing was paid in cash
    expect(s.depositReleaseMinor).toBe(5000);
  });
});
