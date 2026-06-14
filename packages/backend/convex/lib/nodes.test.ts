import { describe, expect, test } from "vitest";
import {
  canOpenContents,
  nodeConfigValid,
  capabilityPermitsRole,
  canDispense,
  canReceiveReturn,
  rolesForMigratedSpot,
  type NodeRole,
} from "./nodes";

describe("node trust + role rules (Addendum 1 §1)", () => {
  test("only trusted nodes may open contents", () => {
    expect(canOpenContents("trusted")).toBe(true);
    expect(canOpenContents("sealed_only")).toBe(false);
  });

  test("a sealed_only node may NOT hold an opening role", () => {
    expect(nodeConfigValid("sealed_only", ["dispense_point", "return_point"])).toBe(true);
    expect(nodeConfigValid("sealed_only", ["locker"])).toBe(true);
    expect(nodeConfigValid("sealed_only", ["assembly_hub"])).toBe(false); // opening role on sealed tier
    expect(nodeConfigValid("sealed_only", ["qc_hub"])).toBe(false);
    expect(nodeConfigValid("trusted", ["assembly_hub", "qc_hub", "dispense_point"])).toBe(true);
    expect(nodeConfigValid("sealed_only", [])).toBe(false);
  });

  test("capability gating respects trust tier — sealed_only can never open even with the capability", () => {
    // assembler capability is useless at a sealed_only node (no open path)
    expect(capabilityPermitsRole(["assembler"], "assembly_hub", "sealed_only")).toBe(false);
    expect(capabilityPermitsRole(["assembler"], "assembly_hub", "trusted")).toBe(true);
    expect(capabilityPermitsRole(["qc_inspector"], "qc_hub", "trusted")).toBe(true);
    // dispenser at a sealed_only node is fine (no open)
    expect(capabilityPermitsRole(["dispenser"], "dispense_point", "sealed_only")).toBe(true);
    // wrong capability for the role
    expect(capabilityPermitsRole(["dispenser"], "qc_hub", "trusted")).toBe(false);
  });

  test("dispense/receive helpers", () => {
    expect(canDispense(["dispense_point"])).toBe(true);
    expect(canDispense(["locker"])).toBe(true);
    expect(canDispense(["return_point"])).toBe(false);
    expect(canReceiveReturn(["return_point"])).toBe(true);
    expect(canReceiveReturn(["qc_hub"])).toBe(true);
    expect(canReceiveReturn(["dispense_point"])).toBe(false);
  });

  test("legacy spot → node role mapping", () => {
    expect(rolesForMigratedSpot("cafe")).toEqual<NodeRole[]>(["dispense_point", "return_point"]);
    expect(rolesForMigratedSpot("locker")).toEqual<NodeRole[]>(["locker"]);
  });
});
