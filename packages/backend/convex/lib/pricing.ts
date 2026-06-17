/**
 * Reservation pricing engine (PRD §12). Pure + deterministic so it can be unit
 * tested offline and reused verbatim by the Convex `reservations.priceQuote`
 * function and by the Admin/Merchant surfaces.
 *
 * The card is charged `totalMinor` now (rental − discount + waiver − credit).
 * The refundable `depositMinor` is authorized as a separate hold, not part of
 * the charged total.
 */
import { addMinor, applyPct, billableDays, clamp, elapsedBillableDays, scaleMinor } from "./money";

export type QuoteInput = {
  dailyPriceMinor: number;
  depositMinor: number;
  startAt: number;
  endAt: number;
  quantity: number;
  /** Spot-level discount percentage (0–100). */
  discountPct?: number;
  /** Whether Kit Protection (waiver) was selected. */
  waiver?: boolean;
  /** Flat Kit Protection price per reservation, in minor units. */
  waiverPriceMinor?: number;
  /** Wallet credit available to apply, in minor units. */
  walletCreditMinor?: number;
  /** Extra discount in minor units (e.g. a redeemed discount code), added on top
   *  of the spot-level `discountPct`. The combined discount never exceeds rental. */
  extraDiscountMinor?: number;
  /** Customer-facing delivery fee (funds the driver) added to the charge. */
  deliveryFeeMinor?: number;
  /** Optional / seasonal add-on packages total, added to the charge. */
  addOnsMinor?: number;
};

export type Quote = {
  days: number;
  quantity: number;
  rentalMinor: number;
  discountMinor: number;
  waiverMinor: number;
  deliveryFeeMinor: number;
  addOnsMinor: number;
  depositMinor: number;
  creditAppliedMinor: number;
  totalMinor: number;
};

export function computeQuote(input: QuoteInput): Quote {
  const quantity = Math.max(1, Math.floor(input.quantity));
  const days = billableDays(input.startAt, input.endAt);

  const rentalMinor = scaleMinor(input.dailyPriceMinor, days * quantity);
  const pctDiscountMinor = input.discountPct ? applyPct(rentalMinor, input.discountPct) : 0;
  const discountMinor = clamp(pctDiscountMinor + (input.extraDiscountMinor ?? 0), 0, rentalMinor);
  const waiverMinor = input.waiver ? (input.waiverPriceMinor ?? 0) : 0;
  const deliveryFeeMinor = Math.max(0, Math.round(input.deliveryFeeMinor ?? 0));
  const addOnsMinor = Math.max(0, Math.round(input.addOnsMinor ?? 0));
  const depositMinor = scaleMinor(input.depositMinor, quantity);

  const subtotal = addMinor(rentalMinor, -discountMinor, waiverMinor, deliveryFeeMinor, addOnsMinor);
  const creditAppliedMinor = clamp(input.walletCreditMinor ?? 0, 0, subtotal);
  const totalMinor = subtotal - creditAppliedMinor;

  return {
    days,
    quantity,
    rentalMinor,
    discountMinor,
    waiverMinor,
    deliveryFeeMinor,
    addOnsMinor,
    depositMinor,
    creditAppliedMinor,
    totalMinor,
  };
}

// ---------------------------------------------------------------------------
// Cancellation settlement (pay-for-days-used) — pure.
//
// A reservation is charged its full window up front. On cancellation the
// customer keeps paying only for the days **consumed up to the cancellation
// moment** (rental, with the original discount pro-rated); Kit Protection and the
// refundable deposit hold are returned, and any wallet credit applied to the
// now-waived days is restored. Mirrors computeQuote so the two always agree.
// ---------------------------------------------------------------------------

export type CancellationInput = {
  dailyPriceMinor: number;
  quantity: number;
  startAt: number;
  endAt: number;
  cancelAt: number;
  /** The figures recorded on the reservation at booking. */
  rentalMinor: number;
  discountMinor: number;
  waiverMinor: number;
  creditAppliedMinor: number;
  totalMinor: number;
  depositMinor: number;
};

export type CancellationSettlement = {
  fullDays: number;
  chargeableDays: number;
  /** Rental retained for the days consumed (≤ original rental). */
  retainedRentalMinor: number;
  /** Spot/code discount, pro-rated to the retained rental. */
  retainedDiscountMinor: number;
  /** Net the customer keeps paying (retained rental − pro-rated discount); Kit Protection refunded. */
  retainedChargeMinor: number;
  /** Wallet credit returned to the customer for the waived days. */
  creditRestoredMinor: number;
  /** Cash refunded to the original payment method (unused rental days + Kit Protection). */
  cashRefundMinor: number;
  /** Refundable deposit hold released in full. */
  depositReleaseMinor: number;
};

export function computeCancellationSettlement(input: CancellationInput): CancellationSettlement {
  const quantity = Math.max(1, Math.floor(input.quantity));
  const fullDays = billableDays(input.startAt, input.endAt);
  const chargeableDays = elapsedBillableDays(input.startAt, input.cancelAt, input.endAt);

  const retainedRentalMinor = clamp(
    scaleMinor(input.dailyPriceMinor, chargeableDays * quantity),
    0,
    input.rentalMinor,
  );
  const retainedDiscountMinor =
    input.rentalMinor > 0
      ? Math.round((input.discountMinor * retainedRentalMinor) / input.rentalMinor)
      : 0;
  const retainedChargeMinor = Math.max(0, retainedRentalMinor - retainedDiscountMinor);

  // Credit stays applied to the retained charge; the remainder returns to the wallet.
  const retainedCreditMinor = clamp(input.creditAppliedMinor, 0, retainedChargeMinor);
  const creditRestoredMinor = input.creditAppliedMinor - retainedCreditMinor;
  const retainedCashMinor = retainedChargeMinor - retainedCreditMinor;
  const cashRefundMinor = clamp(input.totalMinor - retainedCashMinor, 0, input.totalMinor);

  return {
    fullDays,
    chargeableDays,
    retainedRentalMinor,
    retainedDiscountMinor,
    retainedChargeMinor,
    creditRestoredMinor,
    cashRefundMinor,
    depositReleaseMinor: input.depositMinor,
  };
}

// ---------------------------------------------------------------------------
// Modular rent/keep pricing v2 (Addendum 1 §3, Pricing v2 §3) — pure.
//
// Three layers: a one-time non-refundable **kit fee** (consumables + Brand Drop +
// laundry + packaging), a **per-component daily** rate (bag / clothing / footwear)
// charged only on rented components, and an optional **Kit Protection** fee. Each
// component has a **buyout ceiling**: once accrued daily ≥ buyout it auto-converts
// to "kept" (charge the buyout, drop the deposit). The refundable **deposit**
// covers only components being rented-and-returned (all-keep ⇒ no deposit).
// ---------------------------------------------------------------------------

export type ComponentType = "bag" | "clothing" | "footwear";
export type ComponentChoice = "rent" | "keep";

export type ComponentPricing = {
  dailyMinor: number;
  buyoutMinor: number;
  depositMinor: number;
  replacementMinor: number;
};
export type ComponentPricingSet = Record<ComponentType, ComponentPricing>;

/** Tier-1 (Essentials) defaults — mirror the Pricing v2 worked example (EUR minor units). */
export const DEFAULT_COMPONENT_PRICING: ComponentPricingSet = {
  bag: { dailyMinor: 400, buyoutMinor: 3000, depositMinor: 3000, replacementMinor: 4000 },
  clothing: { dailyMinor: 300, buyoutMinor: 2500, depositMinor: 2000, replacementMinor: 3000 },
  footwear: { dailyMinor: 100, buyoutMinor: 1200, depositMinor: 1000, replacementMinor: 1500 },
};
export const DEFAULT_KIT_FEE_MINOR = 1900; // €19 — consumables + Brand Drop + laundry + packaging + handling
export const DEFAULT_PROTECTION_MINOR = 200; // €2 — optional Kit Protection (discretionary guarantee)

export type ModularQuoteInput = {
  /** Billable days (use billableDays(startAt,endAt) for ms inputs). */
  days: number;
  /** Which components are included + each one's rent/keep choice. */
  componentChoices: Partial<Record<ComponentType, ComponentChoice>>;
  pricing?: Partial<ComponentPricingSet>;
  kitFeeMinor?: number;
  protectionMinor?: number;
  protectionOptIn?: boolean;
  creditMinor?: number;
};

export type ComponentLine = {
  component: ComponentType;
  choice: ComponentChoice; // final choice after any auto-convert
  autoConvertedToKeep: boolean; // a rented component that hit its buyout ceiling
  chargeMinor: number;
  depositMinor: number; // refundable hold (only while rented + returnable)
};

export type ModularQuote = {
  days: number;
  kitFeeMinor: number;
  protectionMinor: number;
  components: ComponentLine[];
  componentChargeMinor: number;
  depositMinor: number;
  creditAppliedMinor: number;
  totalMinor: number;
  buyoutAutoConverted: ComponentType[];
};

const COMPONENT_ORDER: ComponentType[] = ["bag", "clothing", "footwear"];

export function computeModularQuote(input: ModularQuoteInput): ModularQuote {
  const days = Math.max(1, Math.floor(input.days));
  const kitFeeMinor = input.kitFeeMinor ?? DEFAULT_KIT_FEE_MINOR;
  const protectionMinor = input.protectionOptIn ? input.protectionMinor ?? DEFAULT_PROTECTION_MINOR : 0;
  const pricingSet: ComponentPricingSet = { ...DEFAULT_COMPONENT_PRICING, ...(input.pricing ?? {}) };

  const components: ComponentLine[] = [];
  const buyoutAutoConverted: ComponentType[] = [];

  for (const c of COMPONENT_ORDER) {
    const choice = input.componentChoices[c];
    if (!choice) continue; // component not included in this kit
    const p = pricingSet[c];
    if (choice === "keep") {
      components.push({ component: c, choice: "keep", autoConvertedToKeep: false, chargeMinor: p.buyoutMinor, depositMinor: 0 });
      continue;
    }
    // rent — cap at the buyout ceiling
    const raw = scaleMinor(p.dailyMinor, days);
    if (raw >= p.buyoutMinor) {
      buyoutAutoConverted.push(c);
      components.push({ component: c, choice: "keep", autoConvertedToKeep: true, chargeMinor: p.buyoutMinor, depositMinor: 0 });
    } else {
      components.push({ component: c, choice: "rent", autoConvertedToKeep: false, chargeMinor: raw, depositMinor: p.depositMinor });
    }
  }

  const componentChargeMinor = components.reduce((s, l) => s + l.chargeMinor, 0);
  const depositMinor = components.reduce((s, l) => s + l.depositMinor, 0);
  const subtotal = kitFeeMinor + protectionMinor + componentChargeMinor;
  const creditAppliedMinor = clamp(input.creditMinor ?? 0, 0, subtotal);
  const totalMinor = subtotal - creditAppliedMinor;

  return {
    days,
    kitFeeMinor,
    protectionMinor,
    components,
    componentChargeMinor,
    depositMinor,
    creditAppliedMinor,
    totalMinor,
    buyoutAutoConverted,
  };
}
