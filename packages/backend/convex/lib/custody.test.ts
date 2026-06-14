import { describe, expect, test } from "vitest";
import {
  canKitTransition,
  assertKitTransition,
  isBadIntegrity,
  hopRequiresTrusted,
  assertHopAllowedAtTier,
} from "./custody";
import { canTransition } from "./reservationStateMachine";

describe("kit seal lifecycle (Addendum 1 §4.2)", () => {
  test("the happy path is legal end to end", () => {
    const path: [string, string][] = [
      ["in_stock", "sealed_staged"],
      ["sealed_staged", "dispensed"],
      ["dispensed", "in_use"],
      ["in_use", "returning"],
      ["returning", "received_sealed"],
      ["received_sealed", "in_qc"],
      ["in_qc", "in_stock"],
    ];
    for (const [from, to] of path) expect(canKitTransition(from as any, to as any)).toBe(true);
    expect(canKitTransition("in_qc", "retired")).toBe(true);
    expect(canKitTransition("in_qc", "servicing")).toBe(true);
  });

  test("illegal jumps are rejected", () => {
    expect(canKitTransition("in_stock", "dispensed")).toBe(false); // must be sealed first
    expect(canKitTransition("dispensed", "received_sealed")).toBe(false);
    expect(canKitTransition("retired", "in_stock")).toBe(false);
    expect(() => assertKitTransition("in_stock", "dispensed")).toThrow();
  });
});

describe("custody integrity + trust guards", () => {
  test("any non-ok integrity is bad (auto-flag)", () => {
    expect(isBadIntegrity("ok")).toBe(false);
    for (const i of ["broken", "mismatch", "missing"] as const) expect(isBadIntegrity(i)).toBe(true);
  });

  test("opening hops require a trusted node; sealed handling does not", () => {
    expect(hopRequiresTrusted("hub_sealed")).toBe(true);
    expect(hopRequiresTrusted("opened_at_qc")).toBe(true);
    expect(hopRequiresTrusted("staged")).toBe(false);
    expect(hopRequiresTrusted("dispensed")).toBe(false);
    expect(hopRequiresTrusted("received_at_node")).toBe(false);
    // a sealed_only node can never run an opening hop
    expect(() => assertHopAllowedAtTier("hub_sealed", "sealed_only")).toThrow();
    expect(() => assertHopAllowedAtTier("opened_at_qc", "sealed_only")).toThrow();
    expect(() => assertHopAllowedAtTier("staged", "sealed_only")).not.toThrow();
    expect(() => assertHopAllowedAtTier("hub_sealed", "trusted")).not.toThrow();
  });
});

describe("reservation state machine v2 (Addendum 1 §4.1)", () => {
  test("the order-ahead sealed path is legal", () => {
    const path: [string, string][] = [
      ["pending_payment", "confirmed"],
      ["confirmed", "assigned_kit"],
      ["assigned_kit", "staged"],
      ["staged", "dispensed"],
      ["dispensed", "active"],
      ["active", "return_initiated"],
      ["return_initiated", "returned_sealed"],
      ["returned_sealed", "qc"],
      ["qc", "completed"],
    ];
    for (const [from, to] of path) expect(canTransition(from as any, to as any)).toBe(true);
  });

  test("instant + concierge branches + legacy transitions still hold", () => {
    expect(canTransition("confirmed", "staged")).toBe(true); // instant
    expect(canTransition("assigned_kit", "dispensed")).toBe(true); // concierge show-and-seal
    expect(canTransition("confirmed", "dispatched")).toBe(true); // legacy delivery leg preserved
    expect(canTransition("qc", "disputed")).toBe(true);
  });

  test("illegal v2 transitions are rejected", () => {
    expect(canTransition("staged", "active")).toBe(false); // must dispense first
    expect(canTransition("dispensed", "qc")).toBe(false);
    expect(canTransition("return_initiated", "completed")).toBe(false); // must reseal + QC
  });
});
