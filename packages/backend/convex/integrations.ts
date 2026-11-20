/**
 * Server-only secret resolution for the integrations key-store. `getSecret` is an
 * **internalQuery** — NOT callable from any client — so a tenant's decrypted API
 * keys are read only by server-side actions (payments, email, …). The client-facing
 * read (`admin.listIntegrations`) only ever returns a mask, never the value.
 */
import { v } from "convex/values";
import { internalQuery } from "./_generated/server";
import { decryptSecret, integrationContext } from "./lib/secret";

export const getSecret = internalQuery({
  args: { tenantId: v.id("tenants"), service: v.string() },
  handler: async (ctx, { tenantId, service }) => {
    const row = await ctx.db
      .query("integrations")
      .withIndex("by_tenant_service", (q) => q.eq("tenantId", tenantId).eq("service", service))
      .unique();
    if (!row || !row.secretCiphertext) return null;
    return {
      service: row.service,
      enabled: row.enabled,
      mode: row.mode,
      publicKey: row.publicKey ?? null,
      secret: await decryptSecret(row.secretCiphertext, integrationContext(tenantId, service)),
    };
  },
});
