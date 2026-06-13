/**
 * Reservation pricing engine (PRD §12). Pure + deterministic so it can be unit
 * tested offline and reused verbatim by the Convex `reservations.priceQuote`
 * function and by the Admin/Merchant surfaces.
 *
 * The card is charged `totalMinor` now (rental − discount + waiver − credit).
 * The refundable `depositMinor` is authorized as a separate hold, not part of
 * the charged total.
 */
import { addMinor, applyPct, billableDays, clamp, scaleMinor } from "./money";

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
};

export type Quote = {
  days: number;
  quantity: number;
  rentalMinor: number;
  discountMinor: number;
  waiverMinor: number;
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
  const depositMinor = scaleMinor(input.depositMinor, quantity);

  const subtotal = addMinor(rentalMinor, -discountMinor, waiverMinor);
  const creditAppliedMinor = clamp(input.walletCreditMinor ?? 0, 0, subtotal);
  const totalMinor = subtotal - creditAppliedMinor;

  return {
    days,
    quantity,
    rentalMinor,
    discountMinor,
    waiverMinor,
    depositMinor,
    creditAppliedMinor,
    totalMinor,
  };
}
