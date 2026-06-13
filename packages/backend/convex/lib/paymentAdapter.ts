/**
 * Payment provider adapter (epic E5 groundfloor). One interface for every money
 * movement — charge, deposit hold / capture / release, refund — behind the
 * tenant's single **active** provider. Pure + deterministic so it unit-tests
 * offline and the same logic backs mutations and (later) live actions.
 *
 * Test vs live is driven entirely by whether a real secret exists for the active
 * provider in the `integrations` table (Admin → Integrations). With **no live
 * key** every op runs in clearly-labelled **test mode** and returns a mock
 * provider reference, so the whole flow is usable in a sandbox without keys —
 * exactly the white-label model (keys never block development). When a live key
 * is present, `liveCallRequired` flags where the action layer issues the real
 * provider API call; the ledger semantics (types/statuses) stay identical.
 */
import { PROVIDER_CAPABILITIES, type PaymentProvider } from "./payments";

export type PaymentOp =
  | "charge"
  | "hold_deposit"
  | "capture_deposit"
  | "release_deposit"
  | "refund";

/** Ledger `payments.type` each op writes. */
export const OP_LEDGER_TYPE: Record<PaymentOp, string> = {
  charge: "rental",
  hold_deposit: "deposit_hold",
  capture_deposit: "deposit_capture",
  release_deposit: "deposit_release",
  refund: "refund",
};

const OP_REF_PREFIX: Record<PaymentOp, string> = {
  charge: "ch",
  hold_deposit: "hold",
  capture_deposit: "cap",
  release_deposit: "rel",
  refund: "re",
};

/** Ledger `payments.status` each op lands in. */
export function ledgerStatusFor(op: PaymentOp): "succeeded" | "pending" | "released" | "captured" {
  switch (op) {
    case "hold_deposit":
      return "pending";
    case "release_deposit":
      return "released";
    case "capture_deposit":
      return "captured";
    default:
      return "succeeded";
  }
}

export type AdapterResult = {
  provider: PaymentProvider;
  op: PaymentOp;
  ledgerType: string;
  providerRef: string;
  mode: "test" | "live";
  status: "succeeded" | "pending" | "released" | "captured";
  /** True when a live key is present → the action layer issues the real call. */
  liveCallRequired: boolean;
  /** False when the active provider can't natively do this op (e.g. LS deposit
   *  holds) — it's handled as an authorization/policy hold and surfaced as such. */
  nativelySupported: boolean;
};

function nativelySupported(provider: PaymentProvider, op: PaymentOp): boolean {
  if (op === "hold_deposit" || op === "capture_deposit" || op === "release_deposit") {
    return PROVIDER_CAPABILITIES[provider].depositHolds;
  }
  return true;
}

/**
 * Resolve one payment operation against a provider. `live` reflects a configured
 * live secret for that provider; `idempotencyKey` (e.g. the reservation QR) makes
 * refs stable + traceable.
 */
export function runPaymentOp(input: {
  provider: PaymentProvider;
  op: PaymentOp;
  live: boolean;
  idempotencyKey: string;
}): AdapterResult {
  const mode = input.live ? "live" : "test";
  const tag = mode === "test" ? "test_" : "";
  return {
    provider: input.provider,
    op: input.op,
    ledgerType: OP_LEDGER_TYPE[input.op],
    providerRef: `${OP_REF_PREFIX[input.op]}_${input.provider}_${tag}${input.idempotencyKey}`,
    mode,
    status: ledgerStatusFor(input.op),
    liveCallRequired: input.live,
    nativelySupported: nativelySupported(input.provider, input.op),
  };
}
