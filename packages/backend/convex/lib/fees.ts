/**
 * Multi-party fee / payout engine (epic E11). Pure + deterministic so it can be
 * unit-tested offline and reused by the backend, Admin (fee config) and payout
 * generation.
 *
 * Travel Rescue's fulfilment is multi-party and the **handler ≠ returner** (a traveller
 * collects a sealed kit in city A and returns the used kit in city B). Each role
 * earns a configurable cut of the rental; the platform keeps the remainder:
 *
 *   - handler   — dispenses the sealed, tamper-evident bag to the customer
 *   - returner  — takes in the used bag at the destination
 *   - delivery  — a driver delivers the kit to the customer (optional leg)
 *   - pickup    — a driver collects the used kit for return (optional leg)
 *   - storage   — a spot/agent holding inventory, per day
 *   - servicer  — launders / repairs / recycles the returned kit (per job)
 *
 * Every rate is tenant-configurable in Admin as a `FeeRule` (basis points of the
 * rental, or a fixed minor-unit amount). Money stays in integer minor units.
 */
import { clamp } from "./money";

export type FeeRule = { kind: "bps" | "fixed"; value: number };

export type FeeConfig = {
  /** Headline platform commission (bps of rental) — informational target. */
  platformCommissionBps: number;
  handlerFee: FeeRule;
  returnerFee: FeeRule;
  deliveryFee: FeeRule;
  pickupFee: FeeRule;
  /** Charged per day a provider stores inventory. */
  storageFeePerDay: FeeRule;
  /** Paid to a servicer per completed service job. */
  servicerFee: FeeRule;
  /** Share of sponsored-item value paid back to the supplying brand (bps). */
  brandShareBps: number;
  // --- Driver gig economics (full model, E11) — optional; absent ⇒ flat legacy pay. ---
  /** Distance pay per km on a driver leg (minor units). */
  perKmMinor?: number;
  /** Minimum guaranteed earning per driver leg (minor units) — makes short hops worthwhile. */
  minDeliveryMinor?: number;
  /** Surge premium applied to delivery legs (bps) — a rescue is time-critical. */
  urgencyPremiumBps?: number;
  /** What the CUSTOMER pays for delivery (funds the driver, keeps platform margin intact). */
  customerDeliveryFee?: FeeRule;
};

export const DEFAULT_FEE_CONFIG: FeeConfig = {
  platformCommissionBps: 2000, // 20%
  handlerFee: { kind: "bps", value: 1500 }, // 15% of rental
  returnerFee: { kind: "bps", value: 1000 }, // 10%
  deliveryFee: { kind: "fixed", value: 400 }, // flat per delivery leg
  pickupFee: { kind: "fixed", value: 400 },
  storageFeePerDay: { kind: "fixed", value: 100 },
  servicerFee: { kind: "bps", value: 1200 }, // 12%
  brandShareBps: 500, // 5%
  // Gig defaults: base €4 + €0.90/km + 20% urgency, floored at €7/leg → a kit
  // delivery clears a $3–4 trip comfortably and scales with effort.
  perKmMinor: 90,
  minDeliveryMinor: 700,
  urgencyPremiumBps: 2000,
  customerDeliveryFee: { kind: "fixed", value: 0 }, // off by default; tenants opt in (seeded for the demo)
};

export type PayoutRole = "handler" | "returner" | "delivery" | "pickup" | "storage" | "servicer";

export type PayoutParties = {
  handler?: boolean;
  returner?: boolean;
  delivery?: boolean;
  pickup?: boolean;
  servicer?: boolean;
  storageDays?: number;
};

export type PayoutLine = { role: PayoutRole; amountMinor: number };

export type PayoutBreakdown = {
  rentalMinor: number;
  currency: string;
  platformCommissionMinor: number;
  lines: PayoutLine[];
  providerTotalMinor: number;
  /** Rental remaining for the platform after provider payouts (never negative). */
  platformNetMinor: number;
  /** True if configured provider fees exceed the rental (config needs attention). */
  overAllocated: boolean;
};

/** Basis points of a base amount (10000 bps = 100%). */
export function bps(value: number, baseMinor: number): number {
  return Math.round((baseMinor * value) / 10000);
}

export function applyRule(rule: FeeRule, baseMinor: number): number {
  return rule.kind === "bps" ? bps(rule.value, baseMinor) : Math.round(rule.value);
}

export function computePayouts(input: {
  rentalMinor: number;
  currency: string;
  config?: Partial<FeeConfig>;
  parties: PayoutParties;
}): PayoutBreakdown {
  const config = { ...DEFAULT_FEE_CONFIG, ...input.config };
  const rental = Math.max(0, Math.round(input.rentalMinor));
  const p = input.parties;

  const lines: PayoutLine[] = [];
  const add = (role: PayoutRole, amount: number) => {
    if (amount > 0) lines.push({ role, amountMinor: amount });
  };

  if (p.handler) add("handler", applyRule(config.handlerFee, rental));
  if (p.returner) add("returner", applyRule(config.returnerFee, rental));
  if (p.delivery) add("delivery", applyRule(config.deliveryFee, rental));
  if (p.pickup) add("pickup", applyRule(config.pickupFee, rental));
  if (p.storageDays && p.storageDays > 0) add("storage", applyRule(config.storageFeePerDay, rental) * p.storageDays);
  if (p.servicer) add("servicer", applyRule(config.servicerFee, rental));

  const providerTotalMinor = lines.reduce((s, l) => s + l.amountMinor, 0);
  return {
    rentalMinor: rental,
    currency: input.currency,
    platformCommissionMinor: bps(config.platformCommissionBps, rental),
    lines,
    providerTotalMinor,
    platformNetMinor: clamp(rental - providerTotalMinor, 0, rental),
    overAllocated: providerTotalMinor > rental,
  };
}

// ---------------------------------------------------------------------------
// Driver gig pay (full model, E11) — pure.
//
// A driver leg pays: base (deliveryFee / pickupFee) + distance (perKmMinor × km)
// + an urgency surge on delivery legs, then floored at a minimum guarantee so even
// a short hop is worth taking. Tips are handled separately (added to the driver's
// payout at/after delivery). This is what makes a rescue-kit run pay better than a
// $3–4 food trip while staying fair (it scales with distance + urgency).
// ---------------------------------------------------------------------------

export type DeliveryPay = {
  legType: "delivery" | "pickup";
  distanceKm: number;
  baseMinor: number;
  distanceMinor: number;
  surgeMinor: number;
  /** Top-up applied to reach the minimum guarantee (0 if already above). */
  minTopUpMinor: number;
  /** Total the driver earns for this leg, before tips. */
  totalMinor: number;
};

export function computeDeliveryPay(input: {
  rentalMinor: number;
  legType: "delivery" | "pickup";
  distanceKm?: number;
  config?: Partial<FeeConfig>;
}): DeliveryPay {
  const config = { ...DEFAULT_FEE_CONFIG, ...input.config };
  const rental = Math.max(0, Math.round(input.rentalMinor));
  const km = Math.max(0, input.distanceKm ?? 0);

  const baseMinor = applyRule(input.legType === "delivery" ? config.deliveryFee : config.pickupFee, rental);
  const distanceMinor = Math.round((config.perKmMinor ?? 0) * km);
  const preSurge = baseMinor + distanceMinor;
  // Urgency surge only on the (time-critical) delivery leg; return pickups are routine.
  const surgeBps = input.legType === "delivery" ? config.urgencyPremiumBps ?? 0 : 0;
  const surgeMinor = bps(surgeBps, preSurge);
  const beforeMin = preSurge + surgeMinor;
  const minTopUpMinor = Math.max(0, (config.minDeliveryMinor ?? 0) - beforeMin);

  return {
    legType: input.legType,
    distanceKm: km,
    baseMinor,
    distanceMinor,
    surgeMinor,
    minTopUpMinor,
    totalMinor: beforeMin + minTopUpMinor,
  };
}
