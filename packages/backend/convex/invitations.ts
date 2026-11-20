/**
 * Invitations — the only way an account gains a staff or provider role.
 *
 * An administrator invites an e-mail address with the roles it should receive.
 * The invited person creates their own account (or signs in to the one they
 * have), which proves they own that address, and then accepts. Nothing is
 * granted until they accept, and nothing can be accepted by an account that has
 * not proven the invited address — so there is no link to steal and no account
 * to hijack before its owner arrives.
 *
 * Who may invite whom is decided by `lib/rbac` (`assertCanGrantRoles`): nobody
 * can hand out a role above their own.
 */
import { ConvexError, v } from "convex/values";
import { internalMutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { deliver, emailBrand } from "./email";
import { appUrl, type AppKey } from "./lib/env";
import { describeRoles, renderInvitationEmail } from "./lib/emailTemplates";
import { staffMutation, staffQuery, userMutation, userQuery, writeAudit } from "./lib/functions";
import { enforceRateLimit } from "./lib/rateLimits";
import { assertCanGrantRoles, isSystemRole, PERMISSIONS } from "./lib/rbac";
import { customRolesOf, requireNotDemo, roleKeysOf } from "./lib/session";
import { boundedList, emailAddress, optionalText } from "./lib/validators";
import { providerProfile, userRole } from "./schema";

const INVITATION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_SENDS = 5;

/** The app an invited person should open, by the most privileged role they are given. */
function appForRoles(roles: readonly string[]): AppKey {
  if (roles.includes("platform_admin")) return "ops";
  if (roles.some((r) => r === "owner" || r === "admin" || r === "merchant")) return "admin";
  if (roles.includes("driver")) return "driver";
  if (roles.includes("servicer")) return "servicer";
  if (roles.some((r) => r === "agent" || r === "spot_owner" || r === "host")) return "partner";
  return "customer";
}

function signInUrl(invitation: { email: string; roles: readonly string[] }): string {
  const url = new URL(appUrl(appForRoles(invitation.roles)) + "/signin");
  url.searchParams.set("invited", "1");
  url.searchParams.set("email", invitation.email);
  return url.toString();
}

async function sendInvitation(
  ctx: MutationCtx,
  tenant: Doc<"tenants">,
  invitation: Doc<"invitations">,
  inviter: Doc<"users"> | null,
): Promise<void> {
  const customRoleNames: Record<string, string> = {};
  for (const role of await ctx.db.query("roles").withIndex("by_tenant", (q) => q.eq("tenantId", tenant._id)).collect()) {
    customRoleNames[role.key] = role.name;
  }
  const email = renderInvitationEmail(
    emailBrand(tenant),
    {
      email: invitation.email,
      roles: describeRoles([...invitation.roles, ...(invitation.customRoleKeys ?? [])], customRoleNames),
      inviterName: inviter?.name,
      url: signInUrl(invitation),
      expiresAt: invitation.expiresAt,
    },
    tenant.defaultLocale,
  );
  await deliver(ctx, tenant, { to: invitation.email, email });
}

/** Ids named in an invitation must belong to the inviter's tenant. */
async function assertInTenant(
  ctx: QueryCtx,
  tenantId: Id<"tenants">,
  refs: { ownsSpotIds?: Id<"spots">[]; ownsNodeIds?: Id<"nodes">[]; brandId?: Id<"brands">; homeNodeId?: Id<"nodes"> },
): Promise<void> {
  const check = (doc: { tenantId: Id<"tenants"> } | null) => {
    if (doc === null || doc.tenantId !== tenantId) throw new ConvexError({ code: "NOT_FOUND" });
  };
  for (const id of refs.ownsSpotIds ?? []) check(await ctx.db.get(id));
  for (const id of refs.ownsNodeIds ?? []) check(await ctx.db.get(id));
  if (refs.brandId !== undefined) check(await ctx.db.get(refs.brandId));
  if (refs.homeNodeId !== undefined) check(await ctx.db.get(refs.homeNodeId));
}

const invitationArgs = {
  email: v.string(),
  name: v.optional(v.string()),
  roles: v.array(userRole),
  customRoleKeys: v.optional(v.array(v.string())),
  providerProfile: v.optional(providerProfile),
  ownsSpotIds: v.optional(v.array(v.id("spots"))),
  ownsNodeIds: v.optional(v.array(v.id("nodes"))),
  brandId: v.optional(v.id("brands")),
};

export const create = staffMutation({
  permission: PERMISSIONS.USERS_MANAGE,
  audit: "invitation.create",
  args: invitationArgs,
  handler: async (ctx, args) => {
    const actor = ctx.user;
    requireNotDemo(actor); // an open demo must not be an e-mail relay
    const email = emailAddress(args.email);
    const roles = boundedList([...new Set(args.roles)], { field: "roles", max: 6 });
    const customRoleKeys = boundedList([...new Set(args.customRoleKeys ?? [])], { field: "customRoleKeys", max: 10 });
    if (roles.length + customRoleKeys.length === 0) throw new ConvexError({ code: "ROLE_REQUIRED" });

    const customRoles = await customRolesOf(ctx, actor.tenantId);
    for (const key of customRoleKeys) {
      if (isSystemRole(key) || !(key in customRoles)) throw new ConvexError({ code: "ROLE_NOT_FOUND", role: key });
    }
    assertCanGrantRoles(roleKeysOf(actor), [...roles, ...customRoleKeys], customRoles);
    await assertInTenant(ctx, actor.tenantId, {
      ownsSpotIds: args.ownsSpotIds,
      ownsNodeIds: args.ownsNodeIds,
      brandId: args.brandId,
      homeNodeId: args.providerProfile?.homeNodeId,
    });
    await enforceRateLimit(ctx, "invitation", { userId: actor._id });

    const tenant = (await ctx.db.get(actor.tenantId))!;
    const now = Date.now();
    const fields = {
      name: optionalText(args.name, { field: "name", max: 80 }),
      roles,
      customRoleKeys: customRoleKeys.length > 0 ? customRoleKeys : undefined,
      providerProfile: args.providerProfile,
      ownsSpotIds: args.ownsSpotIds,
      ownsNodeIds: args.ownsNodeIds,
      brandId: args.brandId,
      invitedByUserId: actor._id,
      expiresAt: now + INVITATION_TTL_MS,
      lastSentAt: now,
    };

    // One open invitation per address and tenant: inviting again replaces it.
    const open = (
      await ctx.db
        .query("invitations")
        .withIndex("by_email_status", (q) => q.eq("email", email).eq("status", "pending"))
        .collect()
    ).find((i) => i.tenantId === actor.tenantId);
    let invitationId: Id<"invitations">;
    if (open !== undefined) {
      if (open.sentCount >= MAX_SENDS) throw new ConvexError({ code: "INVITATION_SEND_LIMIT" });
      await ctx.db.patch(open._id, { ...fields, sentCount: open.sentCount + 1 });
      invitationId = open._id;
    } else {
      invitationId = await ctx.db.insert("invitations", {
        tenantId: actor.tenantId,
        email,
        ...fields,
        status: "pending",
        sentCount: 1,
        createdAt: now,
      });
    }
    await sendInvitation(ctx, tenant, (await ctx.db.get(invitationId))!, actor);
    // The audit entry names the invitation, not the address: an audit trail
    // outlives the person's right to be forgotten, so it holds no contact detail.
    await ctx.audit({ entityType: "invitations", entityId: invitationId, metadata: { roles, customRoleKeys } });
    return { invitationId };
  },
});

export const list = staffQuery({
  permission: PERMISSIONS.USERS_MANAGE,
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const out = [];
    for (const status of ["pending", "accepted", "revoked"] as const) {
      const rows = await ctx.db
        .query("invitations")
        .withIndex("by_tenant_status", (q) => q.eq("tenantId", ctx.user.tenantId).eq("status", status))
        .order("desc")
        .take(200);
      for (const i of rows) {
        const inviter = i.invitedByUserId !== undefined ? await ctx.db.get(i.invitedByUserId) : null;
        out.push({
          _id: i._id,
          email: i.email,
          name: i.name ?? null,
          roles: i.roles,
          customRoleKeys: i.customRoleKeys ?? [],
          status: i.status === "pending" && i.expiresAt <= now ? ("expired" as const) : i.status,
          invitedBy: inviter?.name ?? null,
          createdAt: i.createdAt,
          expiresAt: i.expiresAt,
          sentCount: i.sentCount,
          acceptedAt: i.acceptedAt ?? null,
        });
      }
    }
    return out;
  },
});

async function ownInvitation(ctx: QueryCtx, user: Doc<"users">, invitationId: Id<"invitations">): Promise<Doc<"invitations">> {
  const invitation = await ctx.db.get(invitationId);
  if (invitation === null || invitation.tenantId !== user.tenantId) throw new ConvexError({ code: "NOT_FOUND" });
  return invitation;
}

export const resend = staffMutation({
  permission: PERMISSIONS.USERS_MANAGE,
  audit: "invitation.resend",
  args: { invitationId: v.id("invitations") },
  handler: async (ctx, { invitationId }) => {
    requireNotDemo(ctx.user);
    const invitation = await ownInvitation(ctx, ctx.user, invitationId);
    if (invitation.status !== "pending") throw new ConvexError({ code: "INVITATION_NOT_PENDING" });
    if (invitation.sentCount >= MAX_SENDS) throw new ConvexError({ code: "INVITATION_SEND_LIMIT" });
    await enforceRateLimit(ctx, "invitation", { userId: ctx.user._id });
    const now = Date.now();
    await ctx.db.patch(invitationId, { sentCount: invitation.sentCount + 1, lastSentAt: now, expiresAt: now + INVITATION_TTL_MS });
    const tenant = (await ctx.db.get(ctx.user.tenantId))!;
    await sendInvitation(ctx, tenant, (await ctx.db.get(invitationId))!, ctx.user);
    await ctx.audit({ entityType: "invitations", entityId: invitationId });
    return { ok: true };
  },
});

export const revoke = staffMutation({
  permission: PERMISSIONS.USERS_MANAGE,
  audit: "invitation.revoke",
  args: { invitationId: v.id("invitations") },
  handler: async (ctx, { invitationId }) => {
    const invitation = await ownInvitation(ctx, ctx.user, invitationId);
    if (invitation.status !== "pending") throw new ConvexError({ code: "INVITATION_NOT_PENDING" });
    await ctx.db.patch(invitationId, { status: "revoked", revokedAt: Date.now() });
    await ctx.audit({ entityType: "invitations", entityId: invitationId });
    return { ok: true };
  },
});

// --- the invited person ----------------------------------------------------------

/** Why an invitation cannot be accepted by this account, or `null` if it can. */
async function blockedReason(ctx: QueryCtx, user: Doc<"users">, invitation: Doc<"invitations">): Promise<string | null> {
  if (invitation.status !== "pending" || invitation.expiresAt <= Date.now()) return "INVITATION_EXPIRED";
  if (!user.emailVerified || user.email !== invitation.email) return "EMAIL_MISMATCH";
  if (user.isDemo) return "DEMO_ACCOUNT_RESTRICTED";
  if (user.tenantId !== invitation.tenantId) {
    // Crossing tenants is allowed only for an account with nothing in it.
    const plain = user.roles.length === 1 && user.roles[0] === "customer" && (user.customRoleKeys ?? []).length === 0;
    const used =
      (await ctx.db.query("reservations").withIndex("by_user", (q) => q.eq("userId", user._id)).first()) !== null ||
      user.walletCreditMinor !== 0;
    if (!plain || used) return "ACCOUNT_BELONGS_TO_ANOTHER_TENANT";
  }
  return null;
}

/** Invitations waiting for the caller's proven e-mail address. */
export const mine = userQuery({
  args: {},
  handler: async (ctx) => {
    const user = ctx.user;
    if (user.email === undefined || !user.emailVerified) return [];
    const now = Date.now();
    const rows = await ctx.db
      .query("invitations")
      .withIndex("by_email_status", (q) => q.eq("email", user.email!).eq("status", "pending"))
      .collect();
    const out = [];
    for (const i of rows) {
      if (i.expiresAt <= now) continue;
      const tenant = await ctx.db.get(i.tenantId);
      const inviter = i.invitedByUserId !== undefined ? await ctx.db.get(i.invitedByUserId) : null;
      out.push({
        _id: i._id,
        tenantName: tenant?.name ?? "",
        roles: i.roles,
        customRoleKeys: i.customRoleKeys ?? [],
        invitedBy: inviter?.name ?? null,
        expiresAt: i.expiresAt,
        app: appForRoles(i.roles),
        blocked: await blockedReason(ctx, user, i),
      });
    }
    return out;
  },
});

export const accept = userMutation({
  args: { invitationId: v.id("invitations") },
  handler: async (ctx, { invitationId }) => {
    const user = ctx.user;
    const invitation = await ctx.db.get(invitationId);
    // An invitation for someone else is indistinguishable from one that does not exist.
    if (invitation === null || user.email !== invitation.email || !user.emailVerified) {
      throw new ConvexError({ code: "NOT_FOUND" });
    }
    const blocked = await blockedReason(ctx, user, invitation);
    if (blocked !== null) throw new ConvexError({ code: blocked });

    const tenant = await ctx.db.get(invitation.tenantId);
    if (tenant === null) throw new ConvexError({ code: "NOT_FOUND" });
    const roles = [...new Set([...user.roles, ...invitation.roles])];
    const customRoleKeys = [...new Set([...(user.customRoleKeys ?? []), ...(invitation.customRoleKeys ?? [])])];
    await ctx.db.patch(user._id, {
      tenantId: invitation.tenantId,
      roles,
      customRoleKeys: customRoleKeys.length > 0 ? customRoleKeys : undefined,
      providerProfile: invitation.providerProfile ?? user.providerProfile,
      name: user.name ?? invitation.name,
      locale: tenant.supportedLocales.includes(user.locale) ? user.locale : tenant.defaultLocale,
    });
    for (const spotId of invitation.ownsSpotIds ?? []) {
      const spot = await ctx.db.get(spotId);
      if (spot !== null && spot.tenantId === invitation.tenantId) await ctx.db.patch(spotId, { ownerUserId: user._id });
    }
    for (const nodeId of invitation.ownsNodeIds ?? []) {
      const node = await ctx.db.get(nodeId);
      if (node !== null && node.tenantId === invitation.tenantId) await ctx.db.patch(nodeId, { ownerUserId: user._id });
    }
    if (invitation.brandId !== undefined) {
      const brand = await ctx.db.get(invitation.brandId);
      if (brand !== null && brand.tenantId === invitation.tenantId) await ctx.db.patch(invitation.brandId, { ownerUserId: user._id });
    }
    await ctx.db.patch(invitationId, { status: "accepted", acceptedByUserId: user._id, acceptedAt: Date.now() });
    await writeAudit(ctx, user, "invitation.accept", {
      tenantId: invitation.tenantId,
      entityType: "invitations",
      entityId: invitationId,
      metadata: { roles: invitation.roles, customRoleKeys: invitation.customRoleKeys ?? [] },
    });
    return { ok: true, app: appForRoles(invitation.roles) };
  },
});

export const decline = userMutation({
  args: { invitationId: v.id("invitations") },
  handler: async (ctx, { invitationId }) => {
    const invitation = await ctx.db.get(invitationId);
    if (invitation === null || ctx.user.email !== invitation.email || !ctx.user.emailVerified) {
      throw new ConvexError({ code: "NOT_FOUND" });
    }
    if (invitation.status === "pending") await ctx.db.patch(invitationId, { status: "revoked", revokedAt: Date.now() });
    return { ok: true };
  },
});

// --- command line ------------------------------------------------------------------

/**
 * Create an invitation without a signed-in inviter — how the very first owner of
 * a tenant, and platform staff, get in (see bootstrap.ts). Internal: only someone
 * with access to the deployment can run it.
 */
export const createFromCommandLine = internalMutation({
  args: {
    email: v.string(),
    roles: v.array(userRole),
    tenantId: v.id("tenants"),
    name: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const tenant = await ctx.db.get(args.tenantId);
    if (tenant === null) throw new ConvexError({ code: "TENANT_NOT_FOUND" });
    const email = emailAddress(args.email);
    const now = Date.now();
    const open = (
      await ctx.db
        .query("invitations")
        .withIndex("by_email_status", (q) => q.eq("email", email).eq("status", "pending"))
        .collect()
    ).find((i) => i.tenantId === tenant._id);
    if (open !== undefined) await ctx.db.patch(open._id, { status: "revoked", revokedAt: now });
    const invitationId = await ctx.db.insert("invitations", {
      tenantId: tenant._id,
      email,
      name: optionalText(args.name, { field: "name", max: 80 }),
      roles: [...new Set(args.roles)],
      status: "pending",
      expiresAt: now + INVITATION_TTL_MS,
      sentCount: 1,
      lastSentAt: now,
      createdAt: now,
    });
    const invitation = (await ctx.db.get(invitationId))!;
    let emailed = true;
    try {
      await sendInvitation(ctx, tenant, invitation, null);
    } catch {
      emailed = false; // e-mail is not set up yet — the invitation still waits for that address
    }
    return { invitationId, emailed, signInUrl: signInUrl(invitation) };
  },
});
