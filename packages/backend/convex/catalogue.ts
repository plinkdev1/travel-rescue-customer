/**
 * Catalogue read API — rescue-kit tiers and their composition. Tiers are the
 * core merchandising unit (Essentials → Luxury); `getTierContents` resolves the
 * tierItems join into a display-ready list with brand + sponsorship flags.
 */
import { ConvexError, v } from "convex/values";
import { publicQuery } from "./lib/functions";
import { resolveTenant } from "./lib/tenant";

export const listTiers = publicQuery({
  args: {
    tenantId: v.optional(v.id("tenants")),
    slug: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const tiers = await ctx.db
      .query("tiers")
      .withIndex("by_tenant_active", (q) => q.eq("tenantId", t._id).eq("active", true))
      .collect();
    return tiers.sort((a, b) => a.sortOrder - b.sortOrder);
  },
});

export const getTierContents = publicQuery({
  args: { tierId: v.id("tiers") },
  handler: async (ctx, { tierId }) => {
    const tier = await ctx.db.get(tierId);
    // A tier that has been switched off is not part of the public catalogue.
    if (tier === null || !tier.active) throw new ConvexError({ code: "TIER_NOT_FOUND", tierId });

    const links = await ctx.db
      .query("tierItems")
      .withIndex("by_tier", (q) => q.eq("tierId", tierId))
      .collect();

    const items = [];
    for (const link of links) {
      const item = await ctx.db.get(link.kitItemId);
      if (!item || !item.active) continue;
      let brand: { _id: string; name: string; logoUrl: string | null } | null = null;
      if (item.brandId) {
        const b = await ctx.db.get(item.brandId);
        if (b) brand = { _id: b._id, name: b.name, logoUrl: b.logoUrl ?? null };
      }
      items.push({
        _id: item._id,
        name: item.name,
        category: item.category,
        description: item.description ?? null,
        photoUrl: item.photoUrl ?? null,
        isSponsored: item.isSponsored,
        isConsumable: item.isConsumable,
        variations: item.variations,
        quantity: link.quantity,
        requiredVariationTypes: link.requiredVariationTypes,
        brand,
      });
    }

    const categoryOrder = ["clothing", "footwear", "hygiene", "accessory", "consumable", "bag"];
    items.sort(
      (a, b) => categoryOrder.indexOf(a.category) - categoryOrder.indexOf(b.category),
    );
    return { tier, items };
  },
});
