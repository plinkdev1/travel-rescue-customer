import { describe, expect, it } from "vitest";
import { ConvexError } from "convex/values";
import {
  RESERVATION_STATUSES,
  type ReservationStatus,
  assertTransition,
  canTransition,
  isTerminalStatus,
  nextStates,
} from "./reservationStateMachine";

describe("reservation state machine", () => {
  it("walks the happy spot-pickup path to completion", () => {
    const path: ReservationStatus[] = [
      "pending_payment",
      "confirmed",
      "active",
      "return_initiated",
      "returned",
      "completed",
    ];
    for (let i = 0; i < path.length - 1; i++) {
      expect(canTransition(path[i], path[i + 1])).toBe(true);
    }
  });

  it("walks the happy delivery path through dispatch + pickup", () => {
    const path: ReservationStatus[] = [
      "pending_payment",
      "confirmed",
      "dispatched",
      "picked_up",
      "active",
      "return_initiated",
      "returned",
      "completed",
    ];
    for (let i = 0; i < path.length - 1; i++) {
      expect(canTransition(path[i], path[i + 1])).toBe(true);
    }
  });

  it("allows cancellation only from pre-check-in states", () => {
    expect(canTransition("pending_payment", "cancelled")).toBe(true);
    expect(canTransition("confirmed", "cancelled")).toBe(true);
    expect(canTransition("dispatched", "cancelled")).toBe(true);
    expect(canTransition("picked_up", "cancelled")).toBe(true);
    // Once the kit is in use, you return — you don't cancel.
    expect(canTransition("active", "cancelled")).toBe(false);
    expect(canTransition("returned", "cancelled")).toBe(false);
  });

  it("routes damage/loss through the dispute → resolution flow", () => {
    expect(canTransition("returned", "disputed")).toBe(true);
    expect(canTransition("disputed", "completed")).toBe(true);
    expect(canTransition("disputed", "returned")).toBe(true);
  });

  it("treats completed and cancelled as terminal", () => {
    expect(isTerminalStatus("completed")).toBe(true);
    expect(isTerminalStatus("cancelled")).toBe(true);
    expect(nextStates("completed")).toHaveLength(0);
    expect(nextStates("cancelled")).toHaveLength(0);
    expect(isTerminalStatus("active")).toBe(false);
    expect(isTerminalStatus("disputed")).toBe(false);
  });

  it("rejects illegal jumps", () => {
    expect(canTransition("pending_payment", "active")).toBe(false);
    expect(canTransition("pending_payment", "completed")).toBe(false);
    expect(canTransition("confirmed", "returned")).toBe(false);
    expect(canTransition("active", "completed")).toBe(false);
  });

  it("assertTransition throws a typed ConvexError on illegal transitions", () => {
    expect(() => assertTransition("active", "completed")).toThrowError(ConvexError);
    try {
      assertTransition("active", "completed");
    } catch (e) {
      const err = e as ConvexError<{ code: string; from: string; to: string }>;
      expect(err.data.code).toBe("INVALID_STATE_TRANSITION");
      expect(err.data.from).toBe("active");
      expect(err.data.to).toBe("completed");
    }
  });

  it("assertTransition returns the target on legal transitions", () => {
    expect(assertTransition("returned", "completed")).toBe("completed");
  });

  it("every declared status has a transition entry", () => {
    for (const status of RESERVATION_STATUSES) {
      expect(Array.isArray(nextStates(status))).toBe(true);
    }
  });
});
