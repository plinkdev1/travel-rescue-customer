/**
 * Observability — record an operational error/warn into `errorLogs` for the admin
 * Diagnostics feed. **Best-effort: never throws** (observability must not break the
 * caller). Read back via `admin.listErrorsWindowed` (windowed on by_creation_time).
 */
import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

export async function logError(
  ctx: MutationCtx,
  e: { scope: string; message: string; level?: "error" | "warn"; tenantId?: Id<"tenants">; meta?: Record<string, unknown> },
): Promise<void> {
  try {
    await ctx.db.insert("errorLogs", {
      tenantId: e.tenantId,
      scope: e.scope,
      level: e.level ?? "error",
      message: e.message,
      meta: e.meta,
      createdAt: Date.now(),
    });
  } catch {
    /* swallow — observability is best-effort */
  }
}
