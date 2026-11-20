/**
 * Tenant resolution for customer/satellite requests. The PoC ships a single
 * live tenant ("rebound"), but every query accepts an explicit `tenantId`/`slug`
 * so the same backend serves many white-label tenants unchanged.
 *
 * This helper takes a Convex `ctx` (it is not a pure function like the other
 * lib/* engines) but holds no business logic beyond lookup + a client-safe
 * projection — secrets never leave the server (they live in `integrations`).
 */
import { ConvexError } from "convex/values";
import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";

export type TenantSelector = { tenantId?: Id<"tenants">; slug?: string };

export const DEFAULT_TENANT_SLUG = "rebound";

/**
 * Resolve a tenant for PUBLIC data (catalogue, theme, content).
 *
 *   - an explicit id or slug must exist — an unknown one is TENANT_NOT_FOUND,
 *     never "some other tenant";
 *   - with no selector, the deployment's primary tenant: the one with the default
 *     slug, or the only/first tenant of a single-brand deployment.
 *
 * Private data never goes through here: its tenant is the caller's own
 * (`ctx.user.tenantId`).
 */
export async function resolveTenant(
  ctx: QueryCtx,
  sel: TenantSelector = {},
): Promise<Doc<"tenants">> {
  if (sel.tenantId !== undefined) {
    const t = await ctx.db.get(sel.tenantId);
    if (t === null) throw new ConvexError({ code: "TENANT_NOT_FOUND" });
    return t;
  }
  const slug = sel.slug ?? DEFAULT_TENANT_SLUG;
  const bySlug = await ctx.db
    .query("tenants")
    .withIndex("by_slug", (q) => q.eq("slug", slug))
    .unique();
  if (bySlug !== null) return bySlug;
  if (sel.slug !== undefined) throw new ConvexError({ code: "TENANT_NOT_FOUND" });
  const first = await ctx.db.query("tenants").first();
  if (first === null) throw new ConvexError({ code: "NO_TENANT_CONFIGURED" });
  return first;
}

/** Client-safe projection of a tenant. No secrets — those live in `integrations`. */
export function publicTenant(t: Doc<"tenants">) {
  return {
    _id: t._id,
    name: t.name,
    slug: t.slug,
    brandMode: t.brandMode,
    theme: t.theme ?? null,
    defaultLocale: t.defaultLocale,
    supportedLocales: t.supportedLocales,
    defaultCurrency: t.defaultCurrency,
    featureFlags: t.featureFlags,
    fulfillmentModes: t.fulfillmentModes,
    enabledCountries: t.enabledCountries,
    // Provider *selection* + capability flags only (never keys); MoR is derived.
    payments: {
      activeProvider: t.paymentConfig.activeProvider,
      merchantOfRecord: t.paymentConfig.merchantOfRecord,
      subscriptionsEnabled: t.paymentConfig.subscriptionsEnabled,
      discountCodesEnabled: t.paymentConfig.discountCodesEnabled,
      referralsEnabled: t.paymentConfig.referralsEnabled,
    },
    status: t.status,
  };
}
