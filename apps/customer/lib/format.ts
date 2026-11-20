/** Money + misc formatting for the UI. Money is always integer minor units in. */
export function formatMoney(amountMinor: number, currency: string, locale = "en"): string {
  const fmt = new Intl.NumberFormat(locale, { style: "currency", currency });
  const digits = fmt.resolvedOptions().maximumFractionDigits ?? 2;
  return fmt.format(amountMinor / 10 ** digits);
}

/** Money for headline amounts: drops the decimals when they are zero ("€10,000", not "€10,000.00"). */
export function formatMoneyWhole(amountMinor: number, currency: string, locale = "en"): string {
  const digits = new Intl.NumberFormat(locale, { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  const major = amountMinor / 10 ** digits;
  const whole = Number.isInteger(major);
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: whole ? 0 : digits,
    maximumFractionDigits: whole ? 0 : digits,
  }).format(major);
}

/** Compact rating count, e.g. 3120 → "3 000+". */
export function formatRatingCount(n: number): string {
  if (n >= 1000) return `${Math.floor(n / 1000) * 1000}`.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + "+";
  return String(n);
}

export function formatWalk(minutes: number): string {
  return `${minutes} min`;
}

const DAY = 24 * 60 * 60 * 1000;
export function billableDays(startAt: number, endAt: number): number {
  if (endAt <= startAt) return 1;
  return Math.max(1, Math.ceil((endAt - startAt) / DAY));
}
