/**
 * Content-driven onboarding + guided tours (epics E2/E3). Public by nature: this
 * is the brand's own copy, shown before anyone signs in.
 * All content is authored in Admin and stored per-app, so each surface shows
 * branded onboarding on first launch and replayable tours from a dedicated page,
 * and new tours/slides appear without an app release.
 */
import { v } from "convex/values";
import { publicQuery } from "./lib/functions";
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

export const onboarding = publicQuery({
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

export const tours = publicQuery({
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
