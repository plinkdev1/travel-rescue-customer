/**
 * Kit Protection (Pricing v2 §5, Addendum 1 §3.9) — a self-funded **discretionary
 * guarantee**, explicitly NOT insurance. Pure helpers: payouts are capped at the
 * plan's coverage and decided at the operator's discretion. No regulated insurance
 * apparatus is implied.
 */

/** Hard invariant: Kit Protection is never an insurance product. */
export const GUARANTEE_IS_INSURANCE = false;

/** A default plan (≈€2 fee, generous discretionary cap). Tenants override in Admin. */
export const DEFAULT_PROTECTION_PLAN = {
  name: "Kit Protection",
  feeMinor: 200,
  coverageCapMinor: 1_000_000, // discretionary ceiling (minor units)
  isInsurance: false as const,
};

export type ClaimDecision = "approved" | "denied";

/** Payout is min(claimed, cap), never negative. */
export function cappedPayoutMinor(amountClaimedMinor: number, coverageCapMinor: number): number {
  return Math.max(0, Math.min(Math.round(amountClaimedMinor), Math.round(coverageCapMinor)));
}

/** Approved → capped payout; denied → nothing. */
export function resolveClaimPayout(decision: ClaimDecision, amountClaimedMinor: number, coverageCapMinor: number): number {
  return decision === "approved" ? cappedPayoutMinor(amountClaimedMinor, coverageCapMinor) : 0;
}
