import { describe, expect, it } from "vitest";
import { applyPct, billableDays, clamp, formatMoney, scaleMinor } from "./money";

const DAY = 24 * 60 * 60 * 1000;

describe("money", () => {
  it("formats minor units as localized currency", () => {
    expect(formatMoney(1995, "EUR", "en")).toBe("€19.95");
    expect(formatMoney(1995, "GBP", "en")).toBe("£19.95");
    expect(formatMoney(0, "EUR", "en")).toBe("€0.00");
  });

  it("computes billable days inclusively with a floor of 1", () => {
    const t = Date.UTC(2026, 5, 16);
    expect(billableDays(t, t)).toBe(1);
    expect(billableDays(t, t + 5 * DAY)).toBe(5);
    expect(billableDays(t, t + DAY + 1)).toBe(2);
  });

  it("does integer-safe scaling, percentages and clamping", () => {
    expect(scaleMinor(1995, 5)).toBe(9975);
    expect(applyPct(9975, 10)).toBe(998);
    expect(clamp(50, 0, 10)).toBe(10);
    expect(clamp(-5, 0, 10)).toBe(0);
  });
});
