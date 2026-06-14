import { describe, expect, test } from "vitest";
import { cappedPayoutMinor, resolveClaimPayout, GUARANTEE_IS_INSURANCE, DEFAULT_PROTECTION_PLAN } from "./protection";

describe("Kit Protection — discretionary guarantee (Pricing v2 §5)", () => {
  test("is never insurance", () => {
    expect(GUARANTEE_IS_INSURANCE).toBe(false);
    expect(DEFAULT_PROTECTION_PLAN.isInsurance).toBe(false);
  });

  test("payout is capped at coverage and never negative", () => {
    expect(cappedPayoutMinor(5000, 3000)).toBe(3000); // capped
    expect(cappedPayoutMinor(1000, 3000)).toBe(1000); // under cap
    expect(cappedPayoutMinor(-50, 3000)).toBe(0);
  });

  test("denied claims pay nothing; approved pay the capped amount", () => {
    expect(resolveClaimPayout("denied", 5000, 3000)).toBe(0);
    expect(resolveClaimPayout("approved", 5000, 3000)).toBe(3000);
    expect(resolveClaimPayout("approved", 1200, 3000)).toBe(1200);
  });
});
