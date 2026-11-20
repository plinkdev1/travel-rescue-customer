/**
 * Customer-facing wording for every reservation state — the single map used by
 * Bookings and Track. Typed against the backend's status list, so adding a state
 * to the state machine fails this build until it has a label here (no more raw
 * enum values such as "returned_sealed" leaking into the UI).
 */
import type { ReservationStatus } from "@rebound/backend/convex/lib/reservationStateMachine";
import type { Catalogue } from "@rebound/i18n";
import { useT } from "./i18n";

export type StatusTone = "positive" | "neutral" | "negative";

const STATUS: Record<ReservationStatus, { label: string; tone: StatusTone; i18n?: keyof Catalogue }> = {
  pending_payment: { label: "Awaiting payment", tone: "neutral" },
  confirmed: { label: "Confirmed", tone: "positive", i18n: "st_confirmed" },
  assigned_kit: { label: "Preparing your kit", tone: "neutral" },
  staged: { label: "Ready for pickup", tone: "positive" },
  dispensed: { label: "Handed over", tone: "positive" },
  dispatched: { label: "On the way", tone: "positive", i18n: "st_dispatched" },
  picked_up: { label: "Picked up", tone: "positive" },
  active: { label: "In use", tone: "positive", i18n: "st_active" },
  return_initiated: { label: "Return started", tone: "neutral" },
  returned_sealed: { label: "Return sealed", tone: "neutral" },
  qc: { label: "Being checked", tone: "neutral" },
  returned: { label: "Returned", tone: "neutral", i18n: "st_returned" },
  completed: { label: "Completed", tone: "neutral", i18n: "st_completed" },
  cancelled: { label: "Cancelled", tone: "negative", i18n: "st_cancelled" },
  disputed: { label: "Under review", tone: "negative" },
};

const lookup = (status: string) => (STATUS as Record<string, (typeof STATUS)[ReservationStatus] | undefined>)[status];

export function statusTone(status: string): StatusTone {
  return lookup(status)?.tone ?? "neutral";
}

/** Returns a labeller bound to the active locale. Unknown states read as "In progress". */
export function useStatusLabel(): (status: string) => string {
  const { t } = useT();
  return (status: string) => {
    const entry = lookup(status);
    if (!entry) return "In progress";
    return entry.i18n ? t(entry.i18n) : entry.label;
  };
}
