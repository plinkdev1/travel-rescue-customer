/**
 * RBAC — permission catalogue + role resolution (PRD addendum: "full professional
 * RBAC in Admin"). Permissions are checked server-side (least privilege). System
 * roles are defined here; tenants may define additional custom roles in the
 * `roles` table whose permission lists are merged in via `customRoles`.
 */
import { ConvexError } from "convex/values";

export const PERMISSIONS = {
  RESERVATIONS_READ: "reservations:read",
  RESERVATIONS_WRITE: "reservations:write",
  RESERVATIONS_REFUND: "reservations:refund",
  DEPOSIT_MANAGE: "deposit:manage",
  ORDERS_FULFIL: "orders:fulfil",
  SPOTS_MANAGE: "spots:manage",
  TIERS_MANAGE: "tiers:manage",
  CATALOGUE_MANAGE: "catalogue:manage",
  BRANDS_MANAGE: "brands:manage",
  BRAND_PORTAL: "brand:portal",
  REGIONS_MANAGE: "regions:manage",
  COUNTRIES_MANAGE: "countries:manage",
  USERS_MANAGE: "users:manage",
  ROLES_MANAGE: "roles:manage",
  INTEGRATIONS_MANAGE: "integrations:manage",
  PAYMENTS_CONFIG: "payments:config",
  PAYOUTS_MANAGE: "payouts:manage",
  FEES_CONFIG: "fees:config",
  DELIVERY_FULFIL: "delivery:fulfil",
  SERVICING_MANAGE: "servicing:manage",
  REVIEWS_MODERATE: "reviews:moderate",
  CONTENT_MANAGE: "content:manage",
  TOURS_MANAGE: "tours:manage",
  THEME_MANAGE: "theme:manage",
  ANALYTICS_READ: "analytics:read",
  ANALYTICS_READ_OWN: "analytics:read_own",
  AUDIT_READ: "audit:read",
  TRACKING_BROADCAST: "tracking:broadcast",
  CHAT_PARTICIPATE: "chat:participate",
  INVENTORY_MANAGE: "inventory:manage",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
export const WILDCARD = "*";
export type Role = "owner" | "admin" | "merchant" | "spot_owner" | "agent" | "driver" | "servicer" | "host" | "customer";

export const SYSTEM_ROLE_PERMISSIONS: Record<Role, readonly (Permission | typeof WILDCARD)[]> = {
  // Tenant/client owner — superadmin. Like admin, holds every permission, and is
  // the persona that provisions other accounts (no self-signup anywhere).
  owner: [WILDCARD],
  admin: [WILDCARD],
  merchant: [PERMISSIONS.BRAND_PORTAL, PERMISSIONS.CATALOGUE_MANAGE, PERMISSIONS.ANALYTICS_READ_OWN],
  spot_owner: [
    PERMISSIONS.SPOTS_MANAGE,
    PERMISSIONS.RESERVATIONS_READ,
    PERMISSIONS.ORDERS_FULFIL,
    PERMISSIONS.INVENTORY_MANAGE,
    PERMISSIONS.ANALYTICS_READ_OWN,
  ],
  agent: [
    PERMISSIONS.ORDERS_FULFIL,
    PERMISSIONS.RESERVATIONS_READ,
    PERMISSIONS.TRACKING_BROADCAST,
    PERMISSIONS.CHAT_PARTICIPATE,
    PERMISSIONS.INVENTORY_MANAGE,
  ],
  // Ride-hailing-style deliverer: delivery + return-pickup legs, live tracking, chat.
  driver: [
    PERMISSIONS.DELIVERY_FULFIL,
    PERMISSIONS.ORDERS_FULFIL,
    PERMISSIONS.RESERVATIONS_READ,
    PERMISSIONS.TRACKING_BROADCAST,
    PERMISSIONS.CHAT_PARTICIPATE,
  ],
  // Maintenance provider: inspect / launder / repair / recycle returned kits.
  servicer: [
    PERMISSIONS.SERVICING_MANAGE,
    PERMISSIONS.INVENTORY_MANAGE,
    PERMISSIONS.RESERVATIONS_READ,
  ],
  // Renting-spot host: hands over / takes in kits, incl. phone-less walk-ins (F).
  host: [
    PERMISSIONS.ORDERS_FULFIL,
    PERMISSIONS.RESERVATIONS_READ,
    PERMISSIONS.INVENTORY_MANAGE,
    PERMISSIONS.CHAT_PARTICIPATE,
  ],
  customer: [],
};

/** All permissions granted to a set of role keys (system + optional custom roles). */
export function permissionsForRoles(
  roles: readonly string[],
  customRoles: Record<string, readonly string[]> = {},
): Set<string> {
  const out = new Set<string>();
  for (const role of roles) {
    const system = SYSTEM_ROLE_PERMISSIONS[role as Role];
    for (const p of system ?? []) out.add(p);
    for (const p of customRoles[role] ?? []) out.add(p);
  }
  return out;
}

export function can(
  roles: readonly string[],
  permission: Permission,
  customRoles: Record<string, readonly string[]> = {},
): boolean {
  const perms = permissionsForRoles(roles, customRoles);
  return perms.has(WILDCARD) || perms.has(permission);
}

/** Throws a typed FORBIDDEN ConvexError when the roles lack the permission. */
export function requirePermission(
  roles: readonly string[],
  permission: Permission,
  customRoles: Record<string, readonly string[]> = {},
): void {
  if (!can(roles, permission, customRoles)) {
    throw new ConvexError({ code: "FORBIDDEN", required: permission, roles: [...roles] });
  }
}
