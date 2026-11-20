/**
 * Tenant + white-label theme read API. The apps call `getTheme` at boot to drive
 * the runtime ThemeProvider (colours / type / button shape / logos) so a tenant
 * reskins all three apps with zero code edits (epic E1).
 */
import { v } from "convex/values";
import { publicQuery } from "./lib/functions";
import { resolveTenant, publicTenant } from "./lib/tenant";

const selector = {
  tenantId: v.optional(v.id("tenants")),
  slug: v.optional(v.string()),
};

/** Full client-safe tenant config (branding, feature flags, fulfillment, payments selection). */
export const getCurrent = publicQuery({
  args: selector,
  handler: async (ctx, args) => publicTenant(await resolveTenant(ctx, args)),
});

/** Just the theming payload — small + cacheable, read on every app launch. */
export const getTheme = publicQuery({
  args: selector,
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    return {
      tenantId: t._id,
      brandName: t.name,
      theme: t.theme ?? null,
      buttonStyle: t.theme?.buttonStyle ?? "pill",
      defaultLocale: t.defaultLocale,
      supportedLocales: t.supportedLocales,
      defaultCurrency: t.defaultCurrency,
    };
  },
});
