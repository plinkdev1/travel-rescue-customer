import { describe, expect, test } from "vitest";
import { DISPATCH_CATEGORIES, describeLeg, canTakeLeg, requiredCapability } from "./dispatch";

describe("dispatch taxonomy (driver generalization)", () => {
  test("ships the two rescue-kit categories and documents on-demand verticals", () => {
    const active = DISPATCH_CATEGORIES.filter((c) => c.active).map((c) => c.id);
    expect(active).toEqual(["kit_delivery", "kit_return"]);
    const verticals = new Set(DISPATCH_CATEGORIES.map((c) => c.vertical));
    // The same dispatch engine generalizes to these on demand.
    for (const v of ["rideshare", "parcel", "luggage", "food"]) expect(verticals.has(v as any)).toBe(true);
  });

  test("describeLeg maps a leg type to a generic dispatch job", () => {
    expect(describeLeg("delivery").category).toBe("kit_delivery");
    expect(describeLeg("delivery").capability).toBe("delivery");
    expect(describeLeg("pickup").category).toBe("kit_return");
    expect(describeLeg("pickup").capability).toBe("pickup");
  });

  test("capability gating decides who can take a leg", () => {
    expect(requiredCapability("delivery")).toBe("delivery");
    expect(requiredCapability("pickup")).toBe("pickup");
    expect(canTakeLeg(["delivery"], "delivery")).toBe(true);
    expect(canTakeLeg(["delivery"], "pickup")).toBe(false);
    expect(canTakeLeg(["delivery", "pickup"], "pickup")).toBe(true);
    expect(canTakeLeg([], "delivery")).toBe(false);
  });
});
