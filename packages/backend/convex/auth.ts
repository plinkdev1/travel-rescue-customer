/**
 * Auth surface (Phase 0/2 groundfloor, white-label). The apps render the sign-in
 * screen from this: one-tap demo + email always work with no keys; the OAuth
 * buttons (Google/Apple/Facebook) are **active only when the tenant has
 * configured that provider's keys in Admin → Integrations** (`auth_<provider>`).
 * No secrets are returned — only whether each provider is ready.
 *
 * Real session issuance (Convex Auth: Password + OAuth + a one-tap demo
 * provider) drops in here once keys exist; the client UX below is already shaped
 * for it.
 */
import { v } from "convex/values";
import { query } from "./_generated/server";
import { resolveTenant } from "./lib/tenant";

export const providers = query({
  args: { tenantId: v.optional(v.id("tenants")), slug: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const integrations = await ctx.db
      .query("integrations")
      .withIndex("by_tenant", (q) => q.eq("tenantId", t._id))
      .collect();
    const isReady = (service: string) => {
      const i = integrations.find((x) => x.service === service);
      return !!(i && i.enabled && (i.secretCiphertext || i.publicKey));
    };
    return {
      brandName: t.name,
      demoEnabled: true,
      emailEnabled: true,
      oauth: [
        { id: "google", label: "Google", configured: isReady("auth_google") },
        { id: "apple", label: "Apple", configured: isReady("auth_apple") },
        { id: "facebook", label: "Facebook", configured: isReady("auth_facebook") },
      ],
    };
  },
});
