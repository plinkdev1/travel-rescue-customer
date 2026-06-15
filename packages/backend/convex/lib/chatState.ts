/**
 * Reservation-chat state gate (pure). Mirrors the booking-chat lifecycle:
 *  - `locked`   — pre-confirmation (pending_payment): chat not open yet.
 *  - `open`     — live reservation, OR an active dispute (a dispute RE-OPENS a
 *                 closed chat so both parties resolve on the record).
 *  - `readonly` — the reservation ended (completed / cancelled / returned) and
 *                 there is no active dispute.
 */
export type ChatState = "locked" | "open" | "readonly";

const TERMINAL = new Set(["completed", "cancelled", "returned"]);

export function chatState(reservationStatus: string): ChatState {
  if (reservationStatus === "disputed") return "open"; // dispute re-opens writing
  if (reservationStatus === "pending_payment") return "locked";
  if (TERMINAL.has(reservationStatus)) return "readonly";
  return "open";
}
