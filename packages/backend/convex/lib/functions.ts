/**
 * The only way to define a function a client can call.
 *
 * Every public function states who may call it by the builder it is made with:
 *
 *   publicQuery / publicMutation   no session — data that is public by nature
 *                                  (catalogue, spots, theme, content, price quotes)
 *   viewerQuery                    works signed out; `ctx.viewer` is the caller or
 *                                  null and only the caller's own data is added
 *   userQuery / userMutation       any signed-in, active account → `ctx.user`
 *   staffQuery / staffMutation     a signed-in account holding `permission` in its
 *                                  own tenant → `ctx.user`; mutations also get
 *                                  `ctx.audit()` and always leave an audit entry
 *   platformQuery / platformMutation   platform staff only (cross-tenant)
 *
 * The caller is always `ctx.user`, resolved from the session (lib/session.ts).
 * No builder accepts an identity argument, and none should be added to `args`.
 *
 * Each function is tagged with its access class; `access.test.ts` fails the build
 * if any public function is untagged (defined with the raw `query`/`mutation`) or
 * if a function becomes public that is not on the reviewed list.
 */
import { customMutation, customQuery } from "convex-helpers/server/customFunctions";
import { mutation, query, type MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { Permission } from "./rbac";
import { getViewer, requirePlatformStaff, requireStaff, requireUser } from "./session";

export const ACCESS_TAG = "__access";

/** Mark a registered function with its access class (read by access.test.ts and the API reference). */
function tag<Builder extends (definition: any) => any>(
  builder: Builder,
  access: (definition: any) => string,
): Builder {
  return ((definition: any) => {
    const fn = builder(definition);
    Object.defineProperty(fn, ACCESS_TAG, { value: access(definition), enumerable: false });
    return fn;
  }) as Builder;
}

// --- public ---------------------------------------------------------------

/** No session required. The handler must return nothing personal. */
export const publicQuery = tag(query, () => "public");

/** No session required. Reserve for writes that are safe from anyone (there are almost none). */
export const publicMutation = tag(mutation, () => "public");

// --- optional session -------------------------------------------------------

/**
 * Works signed out, and may add the caller's own details when signed in:
 * `ctx.viewer` is the account or `null`. Never returns anyone else's data.
 */
export const viewerQuery = tag(
  customQuery(query, {
    args: {},
    input: async (ctx) => ({ ctx: { viewer: await getViewer(ctx) }, args: {} }),
  }),
  () => "viewer",
);

// --- signed-in ------------------------------------------------------------

export const userQuery = tag(
  customQuery(query, {
    args: {},
    input: async (ctx) => ({ ctx: { user: await requireUser(ctx) }, args: {} }),
  }),
  () => "user",
);

export const userMutation = tag(
  customMutation(mutation, {
    args: {},
    input: async (ctx) => ({ ctx: { user: await requireUser(ctx) }, args: {} }),
  }),
  () => "user",
);

// --- staff ----------------------------------------------------------------

export type AuditEntry = {
  /** Defaults to the function's declared `audit` action. */
  action?: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
  /** Defaults to the caller's tenant. Pass the target's tenant for platform-level writes. */
  tenantId?: Id<"tenants">;
};

/** Append one audit entry attributed to `actor`. The single writer of `auditLogs`. */
export async function writeAudit(
  ctx: MutationCtx,
  actor: Doc<"users">,
  action: string,
  entry: Omit<AuditEntry, "action">,
): Promise<void> {
  await ctx.db.insert("auditLogs", {
    tenantId: entry.tenantId ?? actor.tenantId,
    actorUserId: actor._id,
    action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    metadata: entry.metadata,
    createdAt: Date.now(),
  });
}

export const staffQuery = tag(
  customQuery(query, {
    args: {},
    input: async (ctx, _args, options: { permission: Permission }) => ({
      ctx: { user: await requireStaff(ctx, options.permission) },
      args: {},
    }),
  }),
  (definition) => `staff:${definition.permission}`,
);

/**
 * A privileged write. `audit` names the action (e.g. `"reservation.refund"`).
 * The handler should call `ctx.audit({ entityType, entityId, metadata })` with
 * the record it changed; if it does not, a generic entry is written on success,
 * so no privileged write can go unrecorded. `audit: null` is reserved for
 * high-frequency telemetry (a courier's location pings), which is not an
 * administrative act and would bury the entries that are.
 */
export const staffMutation = tag(
  customMutation(mutation, {
    args: {},
    input: async (ctx, _args, options: { permission: Permission; audit: string | null }) => {
      const user = await requireStaff(ctx, options.permission);
      let recorded = false;
      const audit = async (entry: AuditEntry) => {
        recorded = true;
        await writeAudit(ctx, user, entry.action ?? options.audit ?? "unnamed", entry);
      };
      return {
        ctx: { user, audit },
        args: {},
        onSuccess: async () => {
          if (!recorded && options.audit !== null) {
            await writeAudit(ctx, user, options.audit, { entityType: "tenant", entityId: user.tenantId });
          }
        },
      };
    },
  }),
  (definition) => `staff:${definition.permission}`,
);

// --- platform staff (cross-tenant) ------------------------------------------

export const platformQuery = tag(
  customQuery(query, {
    args: {},
    input: async (ctx) => ({ ctx: { user: await requirePlatformStaff(ctx) }, args: {} }),
  }),
  () => "platform",
);

export const platformMutation = tag(
  customMutation(mutation, {
    args: {},
    input: async (ctx, _args, options: { audit: string }) => {
      const user = await requirePlatformStaff(ctx);
      let recorded = false;
      const audit = async (entry: AuditEntry) => {
        recorded = true;
        await writeAudit(ctx, user, entry.action ?? options.audit, entry);
      };
      return {
        ctx: { user, audit },
        args: {},
        onSuccess: async () => {
          if (!recorded) {
            await writeAudit(ctx, user, options.audit, { entityType: "platform", entityId: "deployment" });
          }
        },
      };
    },
  }),
  () => "platform",
);
