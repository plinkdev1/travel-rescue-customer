/**
 * Canonical reservation state machine (PRD §6.3). This pure module is the
 * single source of truth for *which transitions are legal*; Convex mutations
 * call `assertTransition` before writing a new status + timeline entry, and the
 * Admin/Partner surfaces reuse it to decide which actions to show.
 *
 *   pending_payment → confirmed → (delivery) dispatched → picked_up/active
 *                               → (spot)     active (after QR handover)
 *   active → return_initiated → returned → completed
 *   pre-checkin states → cancelled (free before check-in; deposit released)
 *   returned → disputed (damage/loss → deposit capture flow) → completed
 */
import { ConvexError } from "convex/values";

export const RESERVATION_STATUSES = [
  "pending_payment",
  "confirmed",
  // v2 sealed-custody lifecycle (Addendum 1 §4.1)
  "assigned_kit", // order-ahead/concierge: a kit is being assembled to order
  "staged", // sealed unit staged at a node/locker (instant reserves an existing one)
  "dispensed", // handed to the customer (seal verified)
  // legacy delivery-leg states (back-compat)
  "dispatched",
  "picked_up",
  "active",
  "return_initiated",
  "returned_sealed", // customer applied return seal + photos (gated)
  "qc", // received at a QC hub, being inspected
  "returned",
  "completed",
  "cancelled",
  "disputed",
] as const;

export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

const TRANSITIONS: Record<ReservationStatus, readonly ReservationStatus[]> = {
  pending_payment: ["confirmed", "cancelled"],
  // order-ahead → assigned_kit; instant → staged; legacy → dispatched/active
  confirmed: ["assigned_kit", "staged", "dispatched", "active", "cancelled"],
  assigned_kit: ["staged", "dispensed", "cancelled"], // staged after seal; concierge show-and-seal → dispensed
  staged: ["dispensed", "cancelled"],
  dispensed: ["active"], // customer breaks seal → active
  dispatched: ["picked_up", "active", "cancelled"],
  picked_up: ["active", "cancelled"],
  active: ["return_initiated"],
  return_initiated: ["returned_sealed", "returned"], // v2 gated reseal; legacy returned
  returned_sealed: ["qc"],
  qc: ["completed", "disputed"],
  returned: ["completed", "disputed"],
  disputed: ["completed", "returned", "qc"],
  completed: [],
  cancelled: [],
};

const TERMINAL: ReservationStatus[] = ["completed", "cancelled"];

export function nextStates(from: ReservationStatus): readonly ReservationStatus[] {
  return TRANSITIONS[from];
}

export function isTerminalStatus(status: ReservationStatus): boolean {
  return TERMINAL.includes(status);
}

export function canTransition(from: ReservationStatus, to: ReservationStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

/** Throws a ConvexError describing the illegal transition; otherwise returns `to`. */
export function assertTransition(
  from: ReservationStatus,
  to: ReservationStatus,
): ReservationStatus {
  if (!canTransition(from, to)) {
    throw new ConvexError({
      code: "INVALID_STATE_TRANSITION",
      message: `Cannot move reservation from "${from}" to "${to}". Allowed: ${
        TRANSITIONS[from].join(", ") || "(none — terminal state)"
      }.`,
      from,
      to,
    });
  }
  return to;
}
