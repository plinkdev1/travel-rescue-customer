/**
 * Who is calling — derived from the session, and from nothing else.
 *
 * No function may take the caller's identity as an argument. The access token a
 * client presents names a *session*; Convex verifies its signature, the auth
 * component resolves the session to a user id, and this module loads that user.
 * A session that was revoked (sign-out, password reset, an administrator ending
 * it) stops resolving immediately, even while its token has not expired.
 *
 * Use the builders in `lib/functions.ts` (`userQuery`, `staffMutation`, …) rather
 * than calling these helpers by hand, so a guard cannot be forgotten.
 */
import { ConvexError } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { can, permissionsForRoles, requirePermission, WILDCARD, type Permission } from "./rbac";

export type Viewer = Doc<"users">;

/** An account that may not act: erased, or disabled by an administrator. */
function isInactive(user: Doc<"users">): boolean {
  return user.deletedAt !== undefined || user.disabledAt !== undefined;
}

/**
 * The signed-in user, or `null` (signed out, session ended, account erased or
 * disabled). For public queries whose answer merely *varies* with the viewer.
 */
export async function getViewer(ctx: QueryCtx): Promise<Viewer | null> {
  const userId = await getAuthUserId(ctx);
  if (userId === null) return null;
  const user = await ctx.db.get(userId);
  if (user === null || isInactive(user)) return null;
  return user;
}

/** The signed-in user. Throws UNAUTHENTICATED / ACCOUNT_DISABLED. */
export async function requireUser(ctx: QueryCtx): Promise<Viewer> {
  const userId = await getAuthUserId(ctx);
  if (userId === null) throw new ConvexError({ code: "UNAUTHENTICATED" });
  const user = await ctx.db.get(userId);
  if (user === null || user.deletedAt !== undefined) throw new ConvexError({ code: "UNAUTHENTICATED" });
  if (user.disabledAt !== undefined) throw new ConvexError({ code: "ACCOUNT_DISABLED" });
  return user;
}

/** The tenant's custom roles as `key → permissions` (system keys are ignored by rbac). */
export async function customRolesOf(
  ctx: QueryCtx,
  tenantId: Id<"tenants">,
): Promise<Record<string, string[]>> {
  const docs = await ctx.db
    .query("roles")
    .withIndex("by_tenant", (q) => q.eq("tenantId", tenantId))
    .collect();
  const out: Record<string, string[]> = {};
  for (const role of docs) out[role.key] = role.permissions;
  return out;
}

/** Every role key a user holds: system roles plus assigned custom roles. */
export function roleKeysOf(user: Doc<"users">): string[] {
  return [...user.roles, ...(user.customRoleKeys ?? [])];
}

/** The signed-in user, who must hold `permission` in their own tenant. Throws FORBIDDEN. */
export async function requireStaff(ctx: QueryCtx, permission: Permission): Promise<Viewer> {
  const user = await requireUser(ctx);
  requirePermission(roleKeysOf(user), permission, await customRolesOf(ctx, user.tenantId));
  return user;
}

/** Does the user hold `permission` in their own tenant? */
export async function userCan(ctx: QueryCtx, user: Doc<"users">, permission: Permission): Promise<boolean> {
  return can(roleKeysOf(user), permission, await customRolesOf(ctx, user.tenantId));
}

/** The permission list a client may use to shape its navigation. The server still enforces every call. */
export async function permissionsOf(ctx: QueryCtx, user: Doc<"users">): Promise<string[]> {
  const set = permissionsForRoles(roleKeysOf(user), await customRolesOf(ctx, user.tenantId));
  return set.has(WILDCARD) ? [WILDCARD] : [...set].sort();
}

/**
 * Platform staff: the only callers allowed to read across tenants. Checked by
 * role, not by permission, so a tenant's owner or a custom role can never pass.
 */
export async function requirePlatformStaff(ctx: QueryCtx): Promise<Viewer> {
  const user = await requireUser(ctx);
  if (!user.roles.includes("platform_admin")) throw new ConvexError({ code: "FORBIDDEN", required: "platform" });
  return user;
}

/**
 * Refuse a demo account. Demo accounts exist so anyone can click through the
 * product; they must not be able to store API keys, move money, invite real
 * people (an e-mail relay) or change who may do what.
 */
export function requireNotDemo(user: Doc<"users">): void {
  if (user.isDemo) throw new ConvexError({ code: "DEMO_ACCOUNT_RESTRICTED" });
}
