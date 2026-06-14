import { describe, expect, test } from "vitest";
import {
  computeModularQuote,
  DEFAULT_COMPONENT_PRICING,
  DEFAULT_KIT_FEE_MINOR,
} from "./pricing";

describe("modular rent/keep pricing v2 (Addendum 1 §3)", () => {
  test("Tier-1, 3-day, all-rent matches the worked example (€45 pay, €60 deposit)", () => {
    const q = computeModularQuote({
      days: 3,
      componentChoices: { bag: "rent", clothing: "rent", footwear: "rent" },
      protectionOptIn: true, // €2
    });
    // kit €19 + protection €2 + (bag €12 + clothes €9 + shoes €3) = €45
    expect(q.totalMinor).toBe(4500);
    expect(q.kitFeeMinor).toBe(1900);
    expect(q.protectionMinor).toBe(200);
    expect(q.componentChargeMinor).toBe(2400);
    // refundable deposit = bag €30 + clothes €20 + shoes €10 = €60
    expect(q.depositMinor).toBe(6000);
    expect(q.buyoutAutoConverted).toEqual([]);
  });

  test("a long rental auto-converts a component to 'kept' at its buyout ceiling and drops its deposit", () => {
    // bag daily €4, buyout €30 → ceiling at 8 days (32 ≥ 30)
    const q = computeModularQuote({ days: 10, componentChoices: { bag: "rent" } });
    expect(q.buyoutAutoConverted).toEqual(["bag"]);
    const bag = q.components[0];
    expect(bag.choice).toBe("keep");
    expect(bag.autoConvertedToKeep).toBe(true);
    expect(bag.chargeMinor).toBe(DEFAULT_COMPONENT_PRICING.bag.buyoutMinor); // €30, not €40
    expect(bag.depositMinor).toBe(0); // owned now → no deposit
    expect(q.depositMinor).toBe(0);
  });

  test("explicit all-keep is a purchase — buyouts charged, zero deposit", () => {
    const q = computeModularQuote({
      days: 3,
      componentChoices: { bag: "keep", clothing: "keep", footwear: "keep" },
    });
    expect(q.componentChargeMinor).toBe(3000 + 2500 + 1200); // sum of buyouts
    expect(q.depositMinor).toBe(0);
    expect(q.protectionMinor).toBe(0); // not opted in
    expect(q.totalMinor).toBe(DEFAULT_KIT_FEE_MINOR + 6700);
  });

  test("protection opt-out drops the fee; partial kit prices only included components", () => {
    const q = computeModularQuote({ days: 2, componentChoices: { bag: "rent" }, protectionOptIn: false });
    expect(q.protectionMinor).toBe(0);
    expect(q.components).toHaveLength(1);
    expect(q.componentChargeMinor).toBe(800); // €4 × 2
    expect(q.depositMinor).toBe(3000);
  });

  test("wallet credit reduces the total but never below zero, and never touches the deposit", () => {
    const q = computeModularQuote({
      days: 3,
      componentChoices: { bag: "rent", clothing: "rent", footwear: "rent" },
      protectionOptIn: true,
      creditMinor: 100000, // more than the subtotal
    });
    expect(q.creditAppliedMinor).toBe(4500);
    expect(q.totalMinor).toBe(0);
    expect(q.depositMinor).toBe(6000); // deposit is a separate hold, unaffected by credit
  });

  test("custom per-component pricing overrides the defaults", () => {
    const q = computeModularQuote({
      days: 1,
      componentChoices: { footwear: "rent" },
      pricing: { footwear: { dailyMinor: 500, buyoutMinor: 9000, depositMinor: 2000, replacementMinor: 6000 } },
      kitFeeMinor: 0,
    });
    expect(q.componentChargeMinor).toBe(500);
    expect(q.depositMinor).toBe(2000);
    expect(q.totalMinor).toBe(500);
  });
});
