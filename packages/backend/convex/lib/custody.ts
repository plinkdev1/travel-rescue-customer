/**
 * Sealed custody lifecycle + evidence rules (Addendum 1 §4.2, Flow doc §7/§10) — pure
 * + deterministic. The physical kit's seal state machine and the integrity rule that
 * a `broken | mismatch | missing` seal at any hop auto-flags and blocks the next move.
 *
 * The cardinal trust rule (mirrors lib/nodes): the OPENING hops (`hub_sealed`,
 * `opened_at_qc`) may only happen at a `trusted` node — a `sealed_only` node has no
 * path to open contents.
 */
import { ConvexError } from "convex/values";
import type { TrustTier } from "./nodes";

export type KitState =
  | "in_stock"
  | "assembling"
  | "sealed_staged"
  | "dispensed"
  | "in_use"
  | "returning"
  | "received_sealed"
  | "in_qc"
  | "servicing"
  | "retired";

export const KIT_STATES: KitState[] = [
  "in_stock",
  "assembling",
  "sealed_staged",
  "dispensed",
  "in_use",
  "returning",
  "received_sealed",
  "in_qc",
  "servicing",
  "retired",
];

const KIT_TRANSITIONS: Record<KitState, readonly KitState[]> = {
  in_stock: ["assembling", "sealed_staged"], // assemble-to-order OR pre-sealed stock
  assembling: ["sealed_staged"],
  sealed_staged: ["dispensed"],
  dispensed: ["in_use"],
  in_use: ["returning"],
  returning: ["received_sealed"],
  received_sealed: ["in_qc"],
  in_qc: ["in_stock", "servicing", "retired"],
  servicing: ["in_stock", "retired"],
  retired: [],
};

export function canKitTransition(from: KitState, to: KitState): boolean {
  return KIT_TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertKitTransition(from: KitState, to: KitState): KitState {
  if (!canKitTransition(from, to)) {
    throw new ConvexError({
      code: "INVALID_KIT_TRANSITION",
      message: `Cannot move kit from "${from}" to "${to}". Allowed: ${KIT_TRANSITIONS[from].join(", ") || "(none)"}.`,
      from,
      to,
    });
  }
  return to;
}

export type SealIntegrity = "ok" | "broken" | "mismatch" | "missing";

/** Any non-`ok` integrity auto-flags the reservation and blocks the next transition. */
export function isBadIntegrity(i: SealIntegrity): boolean {
  return i !== "ok";
}

export type Hop =
  | "hub_sealed"
  | "staged"
  | "dispensed"
  | "opened_by_customer"
  | "customer_resealed"
  | "received_at_node"
  | "opened_at_qc";

/** Hops that OPEN kit contents at a node — only allowed at a `trusted` node. */
export const OPENING_HOPS: Hop[] = ["hub_sealed", "opened_at_qc"];

export function hopRequiresTrusted(hop: Hop): boolean {
  return OPENING_HOPS.includes(hop);
}

/** Guard for mutations: reject an opening hop attempted at a sealed_only node. */
export function assertHopAllowedAtTier(hop: Hop, trustTier: TrustTier): void {
  if (hopRequiresTrusted(hop) && trustTier !== "trusted") {
    throw new ConvexError({
      code: "OPEN_AT_SEALED_NODE",
      message: `Hop "${hop}" opens contents and is not permitted at a sealed_only node.`,
      hop,
      trustTier,
    });
  }
}
