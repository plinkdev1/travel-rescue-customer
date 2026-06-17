/**
 * Observability — record an operational error/warn into `errorLogs` for the admin
 * Diagnostics feed. **Best-effort: never throws** (observability must not break the
 * caller). Read back via `admin.listErrorsWindowed` (windowed on by_creation_time).
 */
export async function logError(
  ctx: { db: { insert: (table: string, doc: any) => Promise<any> } },
  e: { scope: string; message: string; level?: "error" | "warn"; tenantId?: any; meta?: Record<string, any> },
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
