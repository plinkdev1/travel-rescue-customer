/**
 * On-demand dispatch taxonomy (Phase G — driver generalization).
 *
 * The driver surface is a generic, vertical-agnostic **dispatch engine**: a worker
 * with a vehicle accepts a leg (origin → destination), moves live, and earns a
 * fare settled through the same multi-party payout ledger (`lib/fees.ts`).
 *
 * Travel Rescue ships two leg categories today — rescue-kit **delivery** and
 * return **pickup** — but the engine is modelled so the *same* dispatch loop,
 * matching, live-location and fee/payout rails generalize to other on-demand
 * verticals (rideshare, parcel courier, luggage transfer, food). A new vertical
 * is a category here + config, not a rewrite — this is the "dispatch engine" in
 * the engine family.
 *
 * Pure + deterministic (no ctx) so it unit-tests offline and is shared by the
 * driver API, Admin and the internal-ops console.
 */

/** A leg requires exactly one driver capability (gates who can accept it). */
export type DispatchCapability = "delivery" | "pickup";

export type DispatchVertical = "rescue-kit" | "rideshare" | "parcel" | "luggage" | "food";

export type DispatchCategory = {
  id: string;
  label: string;
  capability: DispatchCapability;
  vertical: DispatchVertical;
  /** true = shipped in this product; false = available on demand (engine family). */
  active: boolean;
};

/**
 * Everything the dispatch engine can run. The two `active` rows are live in
 * Travel Rescue; the rest document the verticals the same engine extends to.
 */
export const DISPATCH_CATEGORIES: DispatchCategory[] = [
  { id: "kit_delivery", label: "Rescue-kit delivery", capability: "delivery", vertical: "rescue-kit", active: true },
  { id: "kit_return", label: "Rescue-kit return pickup", capability: "pickup", vertical: "rescue-kit", active: true },
  { id: "ride", label: "Ride", capability: "delivery", vertical: "rideshare", active: false },
  { id: "parcel", label: "Parcel courier", capability: "delivery", vertical: "parcel", active: false },
  { id: "luggage", label: "Luggage transfer", capability: "pickup", vertical: "luggage", active: false },
  { id: "food", label: "Food delivery", capability: "delivery", vertical: "food", active: false },
];

export type LegType = "delivery" | "pickup";

/** Generic dispatch-job descriptor for a rescue-kit leg. */
export type DispatchJob = {
  category: string;
  categoryLabel: string;
  capability: DispatchCapability;
};

export function describeLeg(legType: LegType): DispatchJob {
  const cat = DISPATCH_CATEGORIES.find(
    (c) => c.active && c.vertical === "rescue-kit" && c.capability === legType,
  )!;
  return { category: cat.id, categoryLabel: cat.label, capability: cat.capability };
}

/** The capability a driver must hold to take a leg of this type. */
export function requiredCapability(legType: LegType): DispatchCapability {
  return legType === "delivery" ? "delivery" : "pickup";
}

/** Can a driver with these capabilities take this leg? */
export function canTakeLeg(capabilities: readonly string[], legType: LegType): boolean {
  return capabilities.includes(requiredCapability(legType));
}
