import { describe, expect, test } from "vitest";
import { runPaymentOp, ledgerStatusFor, OP_LEDGER_TYPE } from "./paymentAdapter";

describe("paymentAdapter (E5)", () => {
  test("test mode (no live key) produces labelled mock refs and never calls live", () => {
    const r = runPaymentOp({ provider: "lemonsqueezy", op: "charge", live: false, idempotencyKey: "RES-ABC" });
    expect(r.mode).toBe("test");
    expect(r.liveCallRequired).toBe(false);
    expect(r.providerRef).toBe("ch_lemonsqueezy_test_RES-ABC");
    expect(r.ledgerType).toBe("rental");
    expect(r.status).toBe("succeeded");
  });

  test("live key flips to live mode + flags the real call", () => {
    const r = runPaymentOp({ provider: "stripe", op: "hold_deposit", live: true, idempotencyKey: "RES-XYZ" });
    expect(r.mode).toBe("live");
    expect(r.liveCallRequired).toBe(true);
    expect(r.providerRef).toBe("hold_stripe_RES-XYZ");
    expect(r.status).toBe("pending");
  });

  test("ledger type + status are stable per op", () => {
    expect(OP_LEDGER_TYPE.capture_deposit).toBe("deposit_capture");
    expect(OP_LEDGER_TYPE.release_deposit).toBe("deposit_release");
    expect(ledgerStatusFor("release_deposit")).toBe("released");
    expect(ledgerStatusFor("capture_deposit")).toBe("captured");
    expect(ledgerStatusFor("refund")).toBe("succeeded");
  });

  test("native deposit-hold support follows provider capabilities", () => {
    // Lemon Squeezy (MoR) doesn't do manual holds → handled as an authorization.
    expect(runPaymentOp({ provider: "lemonsqueezy", op: "hold_deposit", live: false, idempotencyKey: "k" }).nativelySupported).toBe(false);
    // Stripe / PayPal do.
    expect(runPaymentOp({ provider: "stripe", op: "hold_deposit", live: false, idempotencyKey: "k" }).nativelySupported).toBe(true);
    // Non-deposit ops are always supported.
    expect(runPaymentOp({ provider: "lemonsqueezy", op: "charge", live: false, idempotencyKey: "k" }).nativelySupported).toBe(true);
  });
});
