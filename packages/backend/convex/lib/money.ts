/**
 * Money utilities. All amounts are integer **minor units** (e.g. cents) paired
 * with an ISO currency code. Never use floats for money (PRD §4.1).
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Number of minor units in one major unit for a currency, per the locale's formatting. */
export function minorUnitDivisor(currency: string, locale = "en"): number {
  const digits = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
  }).resolvedOptions().maximumFractionDigits;
  return 10 ** (digits ?? 2);
}

/** Format a minor-unit amount as a localized currency string. */
export function formatMoney(amountMinor: number, currency: string, locale = "en"): string {
  const divisor = minorUnitDivisor(currency, locale);
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(
    amountMinor / divisor,
  );
}

/** Sum minor amounts (integers in, integer out). */
export function addMinor(...amounts: number[]): number {
  return amounts.reduce((a, b) => a + b, 0);
}

/** Multiply a minor amount by an integer factor (e.g. days × quantity). */
export function scaleMinor(amountMinor: number, factor: number): number {
  return Math.round(amountMinor * factor);
}

/** Apply a percentage (0–100) to a minor amount, rounded to the nearest unit. */
export function applyPct(amountMinor: number, pct: number): number {
  return Math.round((amountMinor * pct) / 100);
}

/** Clamp a value to the inclusive [min, max] range. */
export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Billable days for a rental window. Same-day counts as 1; otherwise ceil of the span. */
export function billableDays(startAt: number, endAt: number): number {
  if (endAt <= startAt) return 1;
  return Math.max(1, Math.ceil((endAt - startAt) / DAY_MS));
}

/**
 * Days already consumed when a rental is cancelled mid-window. Zero if cancelled
 * at or before the window starts; otherwise the billable days from the start up
 * to the cancellation moment (same ceil / min-one convention as `billableDays`),
 * capped at the full booked window.
 */
export function elapsedBillableDays(startAt: number, cancelAt: number, endAt: number): number {
  if (cancelAt <= startAt) return 0;
  const consumed = billableDays(startAt, Math.min(cancelAt, endAt));
  return Math.min(consumed, billableDays(startAt, endAt));
}
