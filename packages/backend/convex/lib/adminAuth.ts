/**
 * Server-side actor resolution + permission guard for privileged (Admin)
 * functions. Until Convex Auth lands, the actor is passed explicitly as
 * `actorUserId`; the guard still enforces RBAC for real (system roles +
 * tenant custom roles from the `roles` table) via lib/rbac.ts. Swapping in
 * `ctx.auth` later changes only how the actor is resolved.
 */
import { ConvexError } from "convex/values";
import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { requirePermission, type Permission } from "./rbac";

export async function loadActor(
  ctx: QueryCtx,
  actorUserId: Id<"users">,
): Promise<{ user: Doc<"users">; customRoles: Record<string, string[]> }> {
  const user = await ctx.db.get(actorUserId);
  if (!user) throw new ConvexError({ code: "ACTOR_NOT_FOUND" });
  const roleDocs = await ctx.db
    .query("roles")
    .withIndex("by_tenant", (q) => q.eq("tenantId", user.tenantId))
    .collect();
  const customRoles: Record<string, string[]> = {};
  for (const r of roleDocs) customRoles[r.key] = r.permissions;
  return { user, customRoles };
}

export async function requireActor(
  ctx: QueryCtx,
  actorUserId: Id<"users">,
  permission: Permission,
): Promise<Doc<"users">> {
  const { user, customRoles } = await loadActor(ctx, actorUserId);
  const allRoles = [...user.roles, ...(user.customRoleKeys ?? [])];
  requirePermission(allRoles, permission, customRoles);
  return user;
}
