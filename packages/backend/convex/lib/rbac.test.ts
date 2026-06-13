import { describe, expect, it } from "vitest";
import { ConvexError } from "convex/values";
import { PERMISSIONS, can, permissionsForRoles, requirePermission } from "./rbac";

describe("rbac", () => {
  it("admin holds the wildcard and can do anything", () => {
    expect(can(["admin"], PERMISSIONS.PAYMENTS_CONFIG)).toBe(true);
    expect(can(["admin"], PERMISSIONS.USERS_MANAGE)).toBe(true);
    expect(can(["admin"], PERMISSIONS.INTEGRATIONS_MANAGE)).toBe(true);
  });

  it("merchant is scoped to the brand portal", () => {
    expect(can(["merchant"], PERMISSIONS.BRAND_PORTAL)).toBe(true);
    expect(can(["merchant"], PERMISSIONS.USERS_MANAGE)).toBe(false);
    expect(can(["merchant"], PERMISSIONS.PAYOUTS_MANAGE)).toBe(false);
  });

  it("agent can fulfil + broadcast but not manage catalogue", () => {
    expect(can(["agent"], PERMISSIONS.ORDERS_FULFIL)).toBe(true);
    expect(can(["agent"], PERMISSIONS.TRACKING_BROADCAST)).toBe(true);
    expect(can(["agent"], PERMISSIONS.CATALOGUE_MANAGE)).toBe(false);
  });

  it("customer holds no admin permissions", () => {
    expect(can(["customer"], PERMISSIONS.RESERVATIONS_REFUND)).toBe(false);
    expect(can(["customer"], PERMISSIONS.THEME_MANAGE)).toBe(false);
  });

  it("merges tenant-defined custom roles", () => {
    const custom = { regional_manager: [PERMISSIONS.SPOTS_MANAGE, PERMISSIONS.REGIONS_MANAGE] };
    expect(can(["regional_manager"], PERMISSIONS.REGIONS_MANAGE, custom)).toBe(true);
    expect(can(["regional_manager"], PERMISSIONS.USERS_MANAGE, custom)).toBe(false);
    expect(permissionsForRoles(["regional_manager"], custom).size).toBe(2);
  });

  it("requirePermission throws a typed FORBIDDEN error", () => {
    expect(() => requirePermission(["customer"], PERMISSIONS.USERS_MANAGE)).toThrowError(ConvexError);
  });
});
