/**
 * First-owner bootstrap — **internal-only** (run from the CLI:
 * `npx convex run bootstrap:owner '{"tenantId":"…","email":"…"}'`). Creates the
 * tenant's superadmin owner ONLY if none exists, so admin privilege can never be
 * self-granted from a client. Idempotent.
 */
import { ConvexError, v } from "convex/values";
import { internalMutation } from "./_generated/server";

export const owner = internalMutation({
  args: { tenantId: v.id("tenants"), email: v.string(), name: v.optional(v.string()) },
  handler: async (ctx, { tenantId, email, name }) => {
    const tenant = await ctx.db.get(tenantId);
    if (!tenant) throw new ConvexError({ code: "TENANT_NOT_FOUND" });
    const existing = (
      await ctx.db.query("users").withIndex("by_tenant", (q) => q.eq("tenantId", tenantId)).collect()
    ).find((u) => u.roles.includes("owner"));
    if (existing) return { ok: true, created: false, userId: existing._id };

    const userId = await ctx.db.insert("users", {
      tenantId,
      roles: ["owner"],
      name: name ?? "Owner",
      email: email.trim().toLowerCase(),
      emailVerified: true,
      phoneVerified: false,
      authProviders: ["bootstrap"],
      locale: tenant.defaultLocale,
      marketingOptIn: false,
      referralCode: `OWNER${Date.now().toString(36).toUpperCase()}`,
      walletCreditMinor: 0,
      pushTokens: [],
      createdAt: Date.now(),
    });
    return { ok: true, created: true, userId };
  },
});
