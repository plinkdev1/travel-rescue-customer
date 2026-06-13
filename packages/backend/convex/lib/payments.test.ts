import { describe, expect, it } from "vitest";
import { ConvexError } from "convex/values";
import {
  MERCHANT_OF_RECORD,
  PROVIDER_CAPABILITIES,
  assertSinglePaymentProvider,
  normalizePaymentConfig,
} from "./payments";

describe("payments provider model", () => {
  it("defaults to Lemon Squeezy as the Merchant of Record", () => {
    const cfg = normalizePaymentConfig("lemonsqueezy");
    expect(cfg.activeProvider).toBe("lemonsqueezy");
    expect(cfg.merchantOfRecord).toBe(true);
    expect(MERCHANT_OF_RECORD.stripe).toBe(false);
    expect(MERCHANT_OF_RECORD.paypal).toBe(false);
  });

  it("derives the MoR flag from the provider — it is never free-set", () => {
    expect(normalizePaymentConfig("stripe").merchantOfRecord).toBe(false);
    expect(normalizePaymentConfig("paypal").merchantOfRecord).toBe(false);
  });

  it("rejects an inconsistent MoR flag (guards against dual-provider mistakes)", () => {
    expect(() =>
      assertSinglePaymentProvider({ ...normalizePaymentConfig("stripe"), merchantOfRecord: true }),
    ).toThrowError(ConvexError);
  });

  it("rejects enabling a feature the active provider cannot deliver", () => {
    // PayPal supports neither discount codes nor referrals in our model.
    expect(() =>
      assertSinglePaymentProvider({ ...normalizePaymentConfig("paypal"), discountCodesEnabled: true }),
    ).toThrowError(ConvexError);
    expect(PROVIDER_CAPABILITIES.paypal.referrals).toBe(false);
    expect(PROVIDER_CAPABILITIES.lemonsqueezy.referrals).toBe(true);
  });

  it("accepts a coherent single-provider config for each provider", () => {
    expect(() => assertSinglePaymentProvider(normalizePaymentConfig("lemonsqueezy"))).not.toThrow();
    expect(() => assertSinglePaymentProvider(normalizePaymentConfig("stripe"))).not.toThrow();
    expect(() => assertSinglePaymentProvider(normalizePaymentConfig("paypal"))).not.toThrow();
  });
});
