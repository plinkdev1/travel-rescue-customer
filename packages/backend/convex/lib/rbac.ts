/**
 * RBAC — permission catalogue + role resolution (PRD addendum: "full professional
 * RBAC in Admin"). Permissions are checked server-side (least privilege). System
 * roles are defined here; tenants may define additional custom roles in the
 * `roles` table whose permission lists are merged in via `customRoles`.
 */
import { ConvexError } from "convex/values";

export const PERMISSIONS = {
  // Read the reservations one is party to (assigned work). Providers hold this.
  RESERVATIONS_READ: "reservations:read",
  // Read every reservation of the tenant (back office). Not held by providers.
  RESERVATIONS_READ_ALL: "reservations:read_all",
  RESERVATIONS_WRITE: "reservations:write",
  RESERVATIONS_REFUND: "reservations:refund",
  DEPOSIT_MANAGE: "deposit:manage",
  ORDERS_FULFIL: "orders:fulfil",
  // Act on ANY spot, node and job of the tenant, not only one's own (back office).
  // Providers do not hold this: an agent works at their node, an owner manages
  // their spot, a driver or servicer works the jobs they accepted.
  OPERATIONS_ALL: "operations:all",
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
export type Role =
  | "platform_admin"
  | "owner"
  | "admin"
  | "merchant"
  | "spot_owner"
  | "agent"
  | "driver"
  | "servicer"
  | "host"
  | "customer";

export const SYSTEM_ROLE_PERMISSIONS: Record<Role, readonly (Permission | typeof WILDCARD)[]> = {
  // Platform staff — operates the deployment across tenants. Within a tenant it
  // behaves like an owner; the cross-tenant functions check the role itself
  // (lib/session `requirePlatformStaff`), never a permission, so no tenant role
  // or custom role can reach them.
  platform_admin: [WILDCARD],
  // Tenant/client owner — superadmin. Like admin, holds every permission, and is
  // the persona that invites staff (nobody can give themselves a role).
  owner: [WILDCARD],
  admin: [WILDCARD],
  // An external brand partner: sees their own brand's portal and figures. They
  // do not edit the operator's catalogue or prices (that needs catalogue:manage).
  merchant: [PERMISSIONS.BRAND_PORTAL, PERMISSIONS.ANALYTICS_READ_OWN],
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

export const SYSTEM_ROLES = Object.keys(SYSTEM_ROLE_PERMISSIONS) as Role[];
const ALL_PERMISSIONS: ReadonlySet<string> = new Set(Object.values(PERMISSIONS));

export function isSystemRole(key: string): key is Role {
  return Object.prototype.hasOwnProperty.call(SYSTEM_ROLE_PERMISSIONS, key);
}

/**
 * All permissions granted to a set of role keys (system + tenant custom roles).
 *
 * A custom role can never widen a system role: a custom role stored under a
 * system role's key is ignored, and a custom role can never carry the wildcard or
 * a permission that is not in the catalogue.
 */
export function permissionsForRoles(
  roles: readonly string[],
  customRoles: Record<string, readonly string[]> = {},
): Set<string> {
  const out = new Set<string>();
  for (const role of roles) {
    if (isSystemRole(role)) {
      for (const p of SYSTEM_ROLE_PERMISSIONS[role]) out.add(p);
      continue;
    }
    for (const p of customRoles[role] ?? []) {
      if (ALL_PERMISSIONS.has(p)) out.add(p);
    }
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

/**
 * Throws a typed FORBIDDEN ConvexError when the roles lack the permission. The
 * error says what is missing and nothing about who was asked.
 */
export function requirePermission(
  roles: readonly string[],
  permission: Permission,
  customRoles: Record<string, readonly string[]> = {},
): void {
  if (!can(roles, permission, customRoles)) {
    throw new ConvexError({ code: "FORBIDDEN", required: permission });
  }
}

// ---------------------------------------------------------------------------
// Role governance — who may hand out which role
// ---------------------------------------------------------------------------

/** Keys a tenant may not use for a custom role. */
export function isReservedRoleKey(key: string): boolean {
  return isSystemRole(key) || key === WILDCARD;
}

/** A custom role's key: lower-case letters, digits and underscores, 3–40 characters. */
export function isValidCustomRoleKey(key: string): boolean {
  return /^[a-z][a-z0-9_]{2,39}$/.test(key) && !isReservedRoleKey(key);
}

/** The permissions in `permissions` that a custom role may not contain. */
export function invalidCustomRolePermissions(permissions: readonly string[]): string[] {
  return permissions.filter((p) => !ALL_PERMISSIONS.has(p));
}

/**
 * May someone holding `granterRoles` give `role` to another account?
 *
 * - `platform_admin` is never granted from an app (command line only).
 * - `owner` is granted only by an owner (or platform staff).
 * - `admin` is granted by an owner or an admin (or platform staff).
 * - Any other role — system or custom — needs the granter to hold every
 *   permission the role confers, so nobody can hand out more than they have.
 */
export function canGrantRole(
  granterRoles: readonly string[],
  role: string,
  customRoles: Record<string, readonly string[]> = {},
): boolean {
  if (role === "platform_admin") return false;
  const isPlatform = granterRoles.includes("platform_admin");
  if (role === "owner") return isPlatform || granterRoles.includes("owner");
  if (role === "admin") return isPlatform || granterRoles.includes("owner") || granterRoles.includes("admin");
  if (!isSystemRole(role) && !(role in customRoles)) return false; // unknown role
  const held = permissionsForRoles(granterRoles, customRoles);
  if (held.has(WILDCARD)) return true;
  for (const p of permissionsForRoles([role], customRoles)) {
    if (!held.has(p)) return false;
  }
  return true;
}

/** Throws ROLE_NOT_GRANTABLE naming the first role the granter may not give. */
export function assertCanGrantRoles(
  granterRoles: readonly string[],
  roles: readonly string[],
  customRoles: Record<string, readonly string[]> = {},
): void {
  for (const role of roles) {
    if (!canGrantRole(granterRoles, role, customRoles)) {
      throw new ConvexError({ code: "ROLE_NOT_GRANTABLE", role });
    }
  }
}

/** Throws PERMISSION_NOT_GRANTABLE unless the editor holds every permission listed. */
export function assertCanDelegatePermissions(
  editorRoles: readonly string[],
  permissions: readonly string[],
  customRoles: Record<string, readonly string[]> = {},
): void {
  const invalid = invalidCustomRolePermissions(permissions);
  if (invalid.length > 0) throw new ConvexError({ code: "UNKNOWN_PERMISSION", permissions: invalid });
  const held = permissionsForRoles(editorRoles, customRoles);
  if (held.has(WILDCARD)) return;
  const missing = permissions.filter((p) => !held.has(p));
  if (missing.length > 0) throw new ConvexError({ code: "PERMISSION_NOT_GRANTABLE", permissions: missing });
}
