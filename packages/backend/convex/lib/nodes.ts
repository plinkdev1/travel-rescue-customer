/**
 * Node & trust model rules (Addendum 1 §1) — pure + deterministic so they unit-test
 * offline and are shared by the backend, partner app and admin.
 *
 * Two trust tiers:
 *  - `trusted`     — may OPEN kit contents (assemble, seal, open, inspect, launder, reseal). Hubs.
 *  - `sealed_only` — may handle SEALED units only (dispense, receive, checkpoint). Never opens. Spots + lockers.
 *
 * The cardinal rule: a `sealed_only` node has **no path** to open contents.
 */

export type TrustTier = "trusted" | "sealed_only";

export type NodeRole =
  | "assembly_hub"
  | "qc_hub"
  | "dispense_point"
  | "return_point"
  | "locker"
  | "concierge";

export type Capability =
  | "assembler"
  | "qc_inspector"
  | "dispenser"
  | "receiver"
  | "courier"
  | "concierge"
  // legacy E10 capabilities (back-compat)
  | "handover"
  | "intake"
  | "delivery"
  | "pickup"
  | "storage";

/** Roles that involve OPENING contents — only allowed at `trusted` nodes. */
export const OPENING_ROLES: NodeRole[] = ["assembly_hub", "qc_hub", "concierge"];

/** Roles a `sealed_only` node may hold (handle sealed units only). */
export const SEALED_OK_ROLES: NodeRole[] = ["dispense_point", "return_point", "locker"];

/** Capability a staff member must hold to fulfil each node role. */
export const ROLE_CAPABILITY: Record<NodeRole, Capability> = {
  assembly_hub: "assembler",
  qc_hub: "qc_inspector",
  concierge: "concierge",
  dispense_point: "dispenser",
  return_point: "receiver",
  locker: "dispenser",
};

/** Only trusted nodes may open kit contents. */
export function canOpenContents(trustTier: TrustTier): boolean {
  return trustTier === "trusted";
}

export function hasRole(roles: readonly NodeRole[], role: NodeRole): boolean {
  return roles.includes(role);
}

export function isOpeningRole(role: NodeRole): boolean {
  return OPENING_ROLES.includes(role);
}

/**
 * A node's (trustTier, roles) combination is valid iff a `sealed_only` node holds
 * ONLY sealed-safe roles. A `trusted` node may hold any role.
 */
export function nodeConfigValid(trustTier: TrustTier, roles: readonly NodeRole[]): boolean {
  if (roles.length === 0) return false;
  if (trustTier === "trusted") return true;
  return roles.every((r) => SEALED_OK_ROLES.includes(r));
}

/** True if a node may hand over sealed kits (dispense). Any tier. */
export function canDispense(roles: readonly NodeRole[]): boolean {
  return hasRole(roles, "dispense_point") || hasRole(roles, "locker") || hasRole(roles, "concierge");
}

/** True if a node may receive sealed returns. Any tier. */
export function canReceiveReturn(roles: readonly NodeRole[]): boolean {
  return hasRole(roles, "return_point") || hasRole(roles, "locker") || hasRole(roles, "qc_hub") || hasRole(roles, "concierge");
}

/** Does a staff capability set permit acting in `role` at a node of `trustTier`? */
export function capabilityPermitsRole(
  capabilities: readonly Capability[],
  role: NodeRole,
  trustTier: TrustTier,
): boolean {
  if (isOpeningRole(role) && !canOpenContents(trustTier)) return false;
  return capabilities.includes(ROLE_CAPABILITY[role]);
}

/** Map a legacy spot type → node type (Addendum 1 §10 migration). */
export function spotTypeToNodeType(
  spotType: "cafe" | "shop" | "hotel" | "locker" | "operated" | "host",
): "cafe" | "shop" | "hotel" | "locker" | "warehouse" | "operated" | "host" {
  return spotType; // 1:1; "warehouse" is new and only used by operated hubs
}

/** Legacy spots become sealed_only dispense/return nodes (lockers keep the locker role). */
export function rolesForMigratedSpot(spotType: string): NodeRole[] {
  return spotType === "locker" ? ["locker"] : ["dispense_point", "return_point"];
}
