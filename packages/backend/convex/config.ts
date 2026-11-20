/**
 * Tenant deployment config (Addendum 1 §7). `effective` returns the resolved
 * feature config (defaults + tenant overrides + invariants); `setFeatureConfig`
 * lets an admin reconfigure modes/shape/flags WITHOUT code changes — flipping the
 * deployment shape reconfigures which fulfilment modes are available.
 */
import { ConvexError, v } from "convex/values";
import { publicQuery, staffMutation } from "./lib/functions";
import { PERMISSIONS } from "./lib/rbac";
import { resolveTenant } from "./lib/tenant";
import { resolveFeatureConfig, type FeatureConfig } from "./lib/featureFlags";

const selector = { tenantId: v.optional(v.id("tenants")), slug: v.optional(v.string()) };

export const effective = publicQuery({
  args: { ...selector },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    return resolveFeatureConfig(t.featureConfig ?? null);
  },
});

const patchArg = v.object({
  deploymentShape: v.optional(v.union(v.literal("A_owned_hub"), v.literal("B_partner_hub"), v.literal("C_central_sealed"))),
  trustedHubOwnership: v.optional(v.union(v.literal("platform"), v.literal("partner"), v.literal("mixed"))),
  fulfilmentModes: v.optional(v.array(v.union(v.literal("order_ahead"), v.literal("instant"), v.literal("concierge")))),
  lockersEnabled: v.optional(v.boolean()),
  conciergeEnabled: v.optional(v.boolean()),
  deliveryEnabled: v.optional(v.boolean()),
  protectionEnabled: v.optional(v.boolean()),
  protectionIsInsurance: v.optional(v.boolean()),
  brandDropEnabled: v.optional(v.boolean()),
  ugcEngineEnabled: v.optional(v.boolean()),
  componentKeepEnabled: v.optional(v.boolean()),
  sizingModel: v.optional(v.union(v.literal("tiered_sizes"), v.literal("generous_unisex"))),
});

export const setFeatureConfig = staffMutation({
  permission: PERMISSIONS.THEME_MANAGE,
  audit: "config.set_features",
  args: { patch: patchArg },
  handler: async (ctx, args) => {
    const tenant = await ctx.db.get(ctx.user.tenantId);
    if (tenant === null) throw new ConvexError({ code: "TENANT_NOT_FOUND" });
    // Merge requested over current-effective, then resolve (applies invariants + shape∩modes).
    const current = resolveFeatureConfig(tenant.featureConfig ?? null);
    const merged: FeatureConfig = resolveFeatureConfig({ ...current, ...args.patch });
    await ctx.db.patch(tenant._id, { featureConfig: merged });
    await ctx.audit({ entityType: "tenants", entityId: tenant._id, metadata: { changed: Object.keys(args.patch) } });
    return merged;
  },
});
