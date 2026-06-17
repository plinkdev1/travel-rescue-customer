/**
 * Catalogue authoring API (white-label, E-catalogue). Lets an operator build and
 * evolve their own catalogue from Admin instead of editing the seed: create/edit
 * tiers, compose them from kit items, register partner brands, and sell optional
 * paid **add-ons** & special / **seasonal packages**. Every write is RBAC-guarded
 * server-side (`tiers:manage` / `catalogue:manage` / `brands:manage`) and scoped
 * to the actor's tenant — so a second white-label tenant gets a fully independent
 * catalogue. Reads for the customer app (`listAddOns`) are public + tenant-scoped.
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireActor } from "./lib/adminAuth";
import { PERMISSIONS } from "./lib/rbac";
import { resolveTenant } from "./lib/tenant";

const positioning = v.union(
  v.literal("basic"),
  v.literal("mid"),
  v.literal("premium"),
  v.literal("luxury"),
);
const itemCategory = v.union(
  v.literal("bag"),
  v.literal("clothing"),
  v.literal("footwear"),
  v.literal("hygiene"),
  v.literal("accessory"),
  v.literal("consumable"),
);

// --- Tiers -----------------------------------------------------------------

export const createTier = mutation({
  args: {
    actorUserId: v.id("users"),
    level: v.number(),
    name: v.string(),
    summary: v.string(),
    dailyPriceMinor: v.number(),
    depositMinor: v.number(),
    brandPositioning: positioning,
    includedCategories: v.optional(v.array(v.string())),
    heroPhotoUrl: v.optional(v.string()),
    sortOrder: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.TIERS_MANAGE);
    const tierId = await ctx.db.insert("tiers", {
      tenantId: actor.tenantId,
      level: args.level,
      name: args.name,
      summary: args.summary,
      heroPhotoUrl: args.heroPhotoUrl,
      dailyPriceMinor: Math.max(0, Math.round(args.dailyPriceMinor)),
      depositMinor: Math.max(0, Math.round(args.depositMinor)),
      includedCategories: args.includedCategories ?? [],
      brandPositioning: args.brandPositioning,
      active: true,
      sortOrder: args.sortOrder ?? args.level,
    });
    return { tierId };
  },
});

export const updateTier = mutation({
  args: {
    actorUserId: v.id("users"),
    tierId: v.id("tiers"),
    patch: v.object({
      name: v.optional(v.string()),
      summary: v.optional(v.string()),
      dailyPriceMinor: v.optional(v.number()),
      depositMinor: v.optional(v.number()),
      brandPositioning: v.optional(positioning),
      includedCategories: v.optional(v.array(v.string())),
      heroPhotoUrl: v.optional(v.string()),
      sortOrder: v.optional(v.number()),
      active: v.optional(v.boolean()),
    }),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.TIERS_MANAGE);
    const tier = await ctx.db.get(args.tierId);
    if (!tier || tier.tenantId !== actor.tenantId) throw new ConvexError({ code: "TIER_NOT_FOUND" });
    await ctx.db.patch(args.tierId, args.patch);
    return { ok: true };
  },
});

export const setTierActive = mutation({
  args: { actorUserId: v.id("users"), tierId: v.id("tiers"), active: v.boolean() },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.TIERS_MANAGE);
    const tier = await ctx.db.get(args.tierId);
    if (!tier || tier.tenantId !== actor.tenantId) throw new ConvexError({ code: "TIER_NOT_FOUND" });
    await ctx.db.patch(args.tierId, { active: args.active });
    return { ok: true };
  },
});

/** Every tier (incl. inactive) for the authoring UI. */
export const listTiersAdmin = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.TIERS_MANAGE);
    const tiers = await ctx.db
      .query("tiers")
      .withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId))
      .collect();
    return tiers.sort((a, b) => a.sortOrder - b.sortOrder);
  },
});

// --- Kit items + composition ----------------------------------------------

export const createKitItem = mutation({
  args: {
    actorUserId: v.id("users"),
    category: itemCategory,
    name: v.string(),
    replacementCostMinor: v.number(),
    description: v.optional(v.string()),
    photoUrl: v.optional(v.string()),
    brandId: v.optional(v.id("brands")),
    isSponsored: v.optional(v.boolean()),
    isConsumable: v.optional(v.boolean()),
    variations: v.optional(v.array(v.object({ type: v.string(), options: v.array(v.string()) }))),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.CATALOGUE_MANAGE);
    const kitItemId = await ctx.db.insert("kitItems", {
      tenantId: actor.tenantId,
      category: args.category,
      name: args.name,
      description: args.description,
      photoUrl: args.photoUrl,
      brandId: args.brandId,
      isSponsored: args.isSponsored ?? false,
      isConsumable: args.isConsumable ?? false,
      variations: args.variations ?? [],
      replacementCostMinor: Math.max(0, Math.round(args.replacementCostMinor)),
      active: true,
    });
    return { kitItemId };
  },
});

export const addTierItem = mutation({
  args: {
    actorUserId: v.id("users"),
    tierId: v.id("tiers"),
    kitItemId: v.id("kitItems"),
    quantity: v.optional(v.number()),
    requiredVariationTypes: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.CATALOGUE_MANAGE);
    const tier = await ctx.db.get(args.tierId);
    const item = await ctx.db.get(args.kitItemId);
    if (!tier || tier.tenantId !== actor.tenantId) throw new ConvexError({ code: "TIER_NOT_FOUND" });
    if (!item || item.tenantId !== actor.tenantId) throw new ConvexError({ code: "ITEM_NOT_FOUND" });
    const id = await ctx.db.insert("tierItems", {
      tierId: args.tierId,
      kitItemId: args.kitItemId,
      quantity: Math.max(1, Math.floor(args.quantity ?? 1)),
      requiredVariationTypes: args.requiredVariationTypes ?? [],
    });
    return { tierItemId: id };
  },
});

// --- Brands ----------------------------------------------------------------

export const createBrand = mutation({
  args: {
    actorUserId: v.id("users"),
    name: v.string(),
    partnershipType: v.union(
      v.literal("paid_placement"),
      v.literal("free_supply_for_marketing"),
      v.literal("consignment"),
    ),
    tierLevelsAllowed: v.array(v.number()),
    logoUrl: v.optional(v.string()),
    ownerUserId: v.optional(v.id("users")),
    status: v.optional(v.union(v.literal("active"), v.literal("pending"), v.literal("paused"))),
    analyticsOptIn: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.BRANDS_MANAGE);
    const brandId = await ctx.db.insert("brands", {
      tenantId: actor.tenantId,
      name: args.name,
      logoUrl: args.logoUrl,
      ownerUserId: args.ownerUserId,
      partnershipType: args.partnershipType,
      tierLevelsAllowed: args.tierLevelsAllowed,
      status: args.status ?? "active",
      analyticsOptIn: args.analyticsOptIn ?? true,
    });
    return { brandId };
  },
});

// --- Optional add-ons & seasonal packages ----------------------------------

export const createAddOn = mutation({
  args: {
    actorUserId: v.id("users"),
    name: v.string(),
    kind: v.union(v.literal("addon"), v.literal("package"), v.literal("seasonal")),
    priceMinor: v.number(),
    currency: v.optional(v.string()),
    description: v.optional(v.string()),
    depositMinor: v.optional(v.number()),
    imageUrl: v.optional(v.string()),
    tierLevels: v.optional(v.array(v.number())),
    availableFrom: v.optional(v.number()),
    availableUntil: v.optional(v.number()),
    brandId: v.optional(v.id("brands")),
    isSponsored: v.optional(v.boolean()),
    sortOrder: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.CATALOGUE_MANAGE);
    const tenant = await ctx.db.get(actor.tenantId);
    const addOnId = await ctx.db.insert("addOns", {
      tenantId: actor.tenantId,
      name: args.name,
      description: args.description,
      kind: args.kind,
      priceMinor: Math.max(0, Math.round(args.priceMinor)),
      depositMinor: args.depositMinor,
      currency: args.currency ?? tenant?.defaultCurrency ?? "EUR",
      imageUrl: args.imageUrl,
      tierLevels: args.tierLevels,
      availableFrom: args.availableFrom,
      availableUntil: args.availableUntil,
      brandId: args.brandId,
      isSponsored: args.isSponsored,
      active: true,
      sortOrder: args.sortOrder ?? 0,
    });
    return { addOnId };
  },
});

export const updateAddOn = mutation({
  args: {
    actorUserId: v.id("users"),
    addOnId: v.id("addOns"),
    patch: v.object({
      name: v.optional(v.string()),
      description: v.optional(v.string()),
      priceMinor: v.optional(v.number()),
      depositMinor: v.optional(v.number()),
      imageUrl: v.optional(v.string()),
      tierLevels: v.optional(v.array(v.number())),
      availableFrom: v.optional(v.number()),
      availableUntil: v.optional(v.number()),
      isSponsored: v.optional(v.boolean()),
      sortOrder: v.optional(v.number()),
      active: v.optional(v.boolean()),
    }),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.CATALOGUE_MANAGE);
    const addOn = await ctx.db.get(args.addOnId);
    if (!addOn || addOn.tenantId !== actor.tenantId) throw new ConvexError({ code: "ADDON_NOT_FOUND" });
    await ctx.db.patch(args.addOnId, args.patch);
    return { ok: true };
  },
});

/** Customer-facing add-ons: active, in their seasonal window, and valid for the tier. */
export const listAddOns = query({
  args: { tenantId: v.optional(v.id("tenants")), slug: v.optional(v.string()), tierLevel: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const now = Date.now();
    const rows = await ctx.db
      .query("addOns")
      .withIndex("by_tenant_active", (q) => q.eq("tenantId", t._id).eq("active", true))
      .collect();
    return rows
      .filter((a) => (a.availableFrom == null || a.availableFrom <= now) && (a.availableUntil == null || a.availableUntil >= now))
      .filter((a) => args.tierLevel == null || a.tierLevels == null || a.tierLevels.length === 0 || a.tierLevels.includes(args.tierLevel))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  },
});

/** Every add-on (incl. inactive / out-of-window) for the authoring UI. */
export const listAddOnsAdmin = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.CATALOGUE_MANAGE);
    const rows = await ctx.db
      .query("addOns")
      .withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId))
      .collect();
    return rows.sort((a, b) => a.sortOrder - b.sortOrder);
  },
});
