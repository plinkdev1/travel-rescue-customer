/**
 * Content-driven onboarding + guided tours + discount validation (epics E2/E3/E5).
 * All content is authored in Admin and stored per-app, so each surface shows
 * branded onboarding on first launch and replayable tours from a dedicated page,
 * and new tours/slides appear without an app release.
 */
import { v } from "convex/values";
import { query } from "./_generated/server";
import { resolveTenant } from "./lib/tenant";

const appValidator = v.union(
  v.literal("customer"),
  v.literal("partner"),
  v.literal("admin"),
  v.literal("servicer"),
  v.literal("driver"),
);

const selector = {
  tenantId: v.optional(v.id("tenants")),
  slug: v.optional(v.string()),
};

export const onboarding = query({
  args: { app: appValidator, ...selector },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const slides = await ctx.db
      .query("onboardingSlides")
      .withIndex("by_tenant_app", (q) => q.eq("tenantId", t._id).eq("app", args.app))
      .collect();
    return slides
      .filter((s) => s.active)
      .sort((a, b) => a.order - b.order)
      .map((s) => ({
        _id: s._id,
        order: s.order,
        title: s.title,
        body: s.body,
        imageUrl: s.imageUrl ?? null,
        ctaLabel: s.ctaLabel ?? null,
      }));
  },
});

export const tours = query({
  args: { app: appValidator, ...selector },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const rows = await ctx.db
      .query("tours")
      .withIndex("by_tenant_app", (q) => q.eq("tenantId", t._id).eq("app", args.app))
      .collect();
    return rows
      .filter((tour) => tour.active)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((tour) => ({
        _id: tour._id,
        key: tour.key,
        title: tour.title,
        description: tour.description ?? null,
        repeatable: tour.repeatable,
        steps: [...tour.steps].sort((a, b) => a.order - b.order),
      }));
  },
});

/** Validate a discount code for the funnel (does not redeem; redemption is at checkout). */
export const validateDiscount = query({
  args: { code: v.string(), ...selector },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    if (!t.paymentConfig.discountCodesEnabled) {
      return { valid: false as const, reason: "DISABLED" as const };
    }
    const code = await ctx.db
      .query("discountCodes")
      .withIndex("by_tenant_code", (q) => q.eq("tenantId", t._id).eq("code", args.code))
      .unique();
    if (!code || !code.active) return { valid: false as const, reason: "NOT_FOUND" as const };
    if (code.expiresAt != null && code.expiresAt <= Date.now()) {
      return { valid: false as const, reason: "EXPIRED" as const };
    }
    if (code.maxRedemptions != null && code.redeemedCount >= code.maxRedemptions) {
      return { valid: false as const, reason: "EXHAUSTED" as const };
    }
    return {
      valid: true as const,
      code: code.code,
      kind: code.kind,
      value: code.value,
      currency: code.currency ?? null,
    };
  },
});
