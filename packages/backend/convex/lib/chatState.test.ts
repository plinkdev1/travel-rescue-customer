import { describe, expect, test } from "vitest";
import { chatState } from "./chatState";

describe("chatState (pure)", () => {
  test("pre-confirmation is locked", () => {
    expect(chatState("pending_payment")).toBe("locked");
  });
  test("live reservation is open", () => {
    for (const s of ["confirmed", "assigned_kit", "staged", "dispensed", "active", "returned_sealed"]) {
      expect(chatState(s)).toBe("open");
    }
  });
  test("ended reservation is readonly", () => {
    for (const s of ["completed", "cancelled", "returned"]) {
      expect(chatState(s)).toBe("readonly");
    }
  });
  test("a dispute re-opens (even from a terminal state)", () => {
    expect(chatState("disputed")).toBe("open");
  });
});
