/** Money + misc formatting for the UI. Money is always integer minor units in. */
export function formatMoney(amountMinor: number, currency: string, locale = "en"): string {
  const fmt = new Intl.NumberFormat(locale, { style: "currency", currency });
  const digits = fmt.resolvedOptions().maximumFractionDigits ?? 2;
  return fmt.format(amountMinor / 10 ** digits);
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
