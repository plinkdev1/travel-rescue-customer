/**
 * Payments — provider model (PRD addendum).
 *
 * Lemon Squeezy is the **principal** processor and the **Merchant of Record**
 * (handles tax, fraud, subscriptions, discount codes, affiliates/referrals).
 * Stripe and PayPal are optional alternative processors.
 *
 * HARD RULE: exactly **one** payment provider is active per tenant at a time —
 * structurally guaranteed by a single `activeProvider` enum and validated by
 * `assertSinglePaymentProvider`. This prevents duplicated payouts. Selecting a
 * provider in Admin replaces the previous one (radio, never additive).
 *
 * All provider credentials live in the `integrations` table (Admin-managed),
 * never in code — see lib/integrations semantics + the Admin "Integrations" tab.
 */
import { ConvexError } from "convex/values";

export const PAYMENT_PROVIDERS = ["lemonsqueezy", "stripe", "paypal"] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

/** Which providers act as Merchant of Record (they own the customer transaction + tax). */
export const MERCHANT_OF_RECORD: Record<PaymentProvider, boolean> = {
  lemonsqueezy: true,
  stripe: false,
  paypal: false,
};

export type ProviderCapabilities = {
  merchantOfRecord: boolean;
  subscriptions: boolean;
  discountCodes: boolean;
  referrals: boolean;
  /** Native split/marketplace payouts to connected accounts (spots/service partners). */
  marketplacePayouts: boolean;
  /** Refundable deposit holds (manual capture). */
  depositHolds: boolean;
};

export const PROVIDER_CAPABILITIES: Record<PaymentProvider, ProviderCapabilities> = {
  lemonsqueezy: { merchantOfRecord: true, subscriptions: true, discountCodes: true, referrals: true, marketplacePayouts: false, depositHolds: false },
  stripe: { merchantOfRecord: false, subscriptions: true, discountCodes: true, referrals: false, marketplacePayouts: true, depositHolds: true },
  paypal: { merchantOfRecord: false, subscriptions: true, discountCodes: false, referrals: false, marketplacePayouts: true, depositHolds: true },
};

export type PaymentConfig = {
  activeProvider: PaymentProvider;
  merchantOfRecord: boolean;
  subscriptionsEnabled: boolean;
  discountCodesEnabled: boolean;
  referralsEnabled: boolean;
  fraudPreventionEnabled: boolean;
};

/** Produce a coherent config for a chosen provider (MoR flag is derived, never free-set). */
export function normalizePaymentConfig(
  activeProvider: PaymentProvider,
  features: Partial<Omit<PaymentConfig, "activeProvider" | "merchantOfRecord">> = {},
): PaymentConfig {
  return {
    activeProvider,
    merchantOfRecord: MERCHANT_OF_RECORD[activeProvider],
    subscriptionsEnabled: features.subscriptionsEnabled ?? true,
    discountCodesEnabled: features.discountCodesEnabled ?? PROVIDER_CAPABILITIES[activeProvider].discountCodes,
    referralsEnabled: features.referralsEnabled ?? PROVIDER_CAPABILITIES[activeProvider].referrals,
    fraudPreventionEnabled: features.fraudPreventionEnabled ?? PROVIDER_CAPABILITIES[activeProvider].merchantOfRecord,
  };
}

/** Throws if the config is incoherent (unknown provider, MoR flag mismatch, or a
 *  feature enabled that the active provider can't deliver). */
export function assertSinglePaymentProvider(config: PaymentConfig): void {
  if (!PAYMENT_PROVIDERS.includes(config.activeProvider)) {
    throw new ConvexError({ code: "INVALID_PAYMENT_PROVIDER", provider: config.activeProvider });
  }
  if (config.merchantOfRecord !== MERCHANT_OF_RECORD[config.activeProvider]) {
    throw new ConvexError({
      code: "PAYMENT_CONFIG_INCONSISTENT",
      message: `merchantOfRecord must be ${MERCHANT_OF_RECORD[config.activeProvider]} for "${config.activeProvider}".`,
    });
  }
  const caps = PROVIDER_CAPABILITIES[config.activeProvider];
  if (config.discountCodesEnabled && !caps.discountCodes) {
    throw new ConvexError({ code: "UNSUPPORTED_FEATURE", feature: "discountCodes", provider: config.activeProvider });
  }
  if (config.referralsEnabled && !caps.referrals) {
    throw new ConvexError({ code: "UNSUPPORTED_FEATURE", feature: "referrals", provider: config.activeProvider });
  }
}
