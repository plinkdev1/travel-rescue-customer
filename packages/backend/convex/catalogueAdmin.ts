/**
 * Catalogue authoring (white-label). Lets an operator build and evolve their own
 * catalogue from Admin instead of editing the seed: create and edit tiers,
 * compose them from kit items, register partner brands, and sell optional paid
 * add-ons and seasonal packages.
 *
 * Every write needs the matching permission (`tiers:manage` / `catalogue:manage`
 * / `brands:manage`), is scoped to the caller's tenant — a second tenant has a
 * fully independent catalogue — is validated field by field, and is recorded in
 * the audit trail. `listAddOns` is the public, customer-facing read.
 */
import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { getInTenant } from "./lib/access";
import { publicQuery, staffMutation, staffQuery } from "./lib/functions";
import { PERMISSIONS } from "./lib/rbac";
import { resolveTenant } from "./lib/tenant";
import {
  boundedList,
  boundedText,
  count,
  currencyCode,
  minorAmount,
  optionalText,
  timestamp,
  webUrl,
} from "./lib/validators";

const positioning = v.union(v.literal("basic"), v.literal("mid"), v.literal("premium"), v.literal("luxury"));
const itemCategory = v.union(
  v.literal("bag"),
  v.literal("clothing"),
  v.literal("footwear"),
  v.literal("hygiene"),
  v.literal("accessory"),
  v.literal("consumable"),
);

const tierLevel = (value: number, field = "level") => count(value, { field, min: 1, max: 10 });
const tierLevels = (value: number[], field: string) =>
  [...new Set(boundedList(value, { field, max: 10 }).map((level) => tierLevel(level, field)))];
const categories = (value: string[]) =>
  boundedList(value, { field: "includedCategories", max: 20 }).map((c) => boundedText(c, { field: "includedCategories", min: 1, max: 40 }));
const optionalUrl = (value: string | undefined, field: string) => (value === undefined || value.trim() === "" ? undefined : webUrl(value, field));

// --- Tiers -----------------------------------------------------------------

export const createTier = staffMutation({
  permission: PERMISSIONS.TIERS_MANAGE,
  audit: "catalogue.tier_create",
  args: {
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
    const level = tierLevel(args.level);
    const tierId = await ctx.db.insert("tiers", {
      tenantId: ctx.user.tenantId,
      level,
      name: boundedText(args.name, { field: "name", min: 1, max: 60 }),
      summary: boundedText(args.summary, { field: "summary", min: 1, max: 300 }),
      heroPhotoUrl: optionalUrl(args.heroPhotoUrl, "heroPhotoUrl"),
      dailyPriceMinor: minorAmount(args.dailyPriceMinor, { field: "dailyPriceMinor" }),
      depositMinor: minorAmount(args.depositMinor, { field: "depositMinor" }),
      includedCategories: categories(args.includedCategories ?? []),
      brandPositioning: args.brandPositioning,
      active: true,
      sortOrder: args.sortOrder === undefined ? level : count(args.sortOrder, { field: "sortOrder", max: 10_000 }),
    });
    await ctx.audit({ entityType: "tiers", entityId: tierId, metadata: { level, dailyPriceMinor: args.dailyPriceMinor, depositMinor: args.depositMinor } });
    return { tierId };
  },
});

export const updateTier = staffMutation({
  permission: PERMISSIONS.TIERS_MANAGE,
  audit: "catalogue.tier_update",
  args: {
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
  handler: async (ctx, { tierId, patch }) => {
    const tier = await getInTenant(ctx, ctx.user.tenantId, tierId);
    const clean: Partial<Doc<"tiers">> = {};
    if (patch.name !== undefined) clean.name = boundedText(patch.name, { field: "name", min: 1, max: 60 });
    if (patch.summary !== undefined) clean.summary = boundedText(patch.summary, { field: "summary", min: 1, max: 300 });
    if (patch.dailyPriceMinor !== undefined) clean.dailyPriceMinor = minorAmount(patch.dailyPriceMinor, { field: "dailyPriceMinor" });
    if (patch.depositMinor !== undefined) clean.depositMinor = minorAmount(patch.depositMinor, { field: "depositMinor" });
    if (patch.brandPositioning !== undefined) clean.brandPositioning = patch.brandPositioning;
    if (patch.includedCategories !== undefined) clean.includedCategories = categories(patch.includedCategories);
    if (patch.heroPhotoUrl !== undefined) clean.heroPhotoUrl = optionalUrl(patch.heroPhotoUrl, "heroPhotoUrl");
    if (patch.sortOrder !== undefined) clean.sortOrder = count(patch.sortOrder, { field: "sortOrder", max: 10_000 });
    if (patch.active !== undefined) clean.active = patch.active;
    await ctx.db.patch(tier._id, clean);
    await ctx.audit({ entityType: "tiers", entityId: tier._id, metadata: { changed: Object.keys(clean) } });
    return { ok: true };
  },
});

export const setTierActive = staffMutation({
  permission: PERMISSIONS.TIERS_MANAGE,
  audit: "catalogue.tier_set_active",
  args: { tierId: v.id("tiers"), active: v.boolean() },
  handler: async (ctx, args) => {
    const tier = await getInTenant(ctx, ctx.user.tenantId, args.tierId);
    await ctx.db.patch(tier._id, { active: args.active });
    await ctx.audit({ entityType: "tiers", entityId: tier._id, metadata: { active: args.active } });
    return { ok: true };
  },
});

/** Every tier (incl. inactive) for the authoring UI. */
export const listTiersAdmin = staffQuery({
  permission: PERMISSIONS.TIERS_MANAGE,
  args: {},
  handler: async (ctx) => {
    const tiers = await ctx.db
      .query("tiers")
      .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId))
      .collect();
    return tiers.sort((a, b) => a.sortOrder - b.sortOrder);
  },
});

// --- Kit items + composition ----------------------------------------------

export const createKitItem = staffMutation({
  permission: PERMISSIONS.CATALOGUE_MANAGE,
  audit: "catalogue.item_create",
  args: {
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
    if (args.brandId !== undefined) await getInTenant(ctx, ctx.user.tenantId, args.brandId);
    const variations = boundedList(args.variations ?? [], { field: "variations", max: 10 }).map((variation) => ({
      type: boundedText(variation.type, { field: "variations.type", min: 1, max: 40 }),
      options: boundedList(variation.options, { field: "variations.options", min: 1, max: 30 }).map((o) =>
        boundedText(o, { field: "variations.options", min: 1, max: 40 }),
      ),
    }));
    const kitItemId = await ctx.db.insert("kitItems", {
      tenantId: ctx.user.tenantId,
      category: args.category,
      name: boundedText(args.name, { field: "name", min: 1, max: 120 }),
      description: optionalText(args.description, { field: "description", max: 600, multiline: true }),
      photoUrl: optionalUrl(args.photoUrl, "photoUrl"),
      brandId: args.brandId,
      isSponsored: args.isSponsored ?? false,
      isConsumable: args.isConsumable ?? false,
      variations,
      replacementCostMinor: minorAmount(args.replacementCostMinor, { field: "replacementCostMinor" }),
      active: true,
    });
    await ctx.audit({ entityType: "kitItems", entityId: kitItemId, metadata: { category: args.category, brandId: args.brandId ?? null } });
    return { kitItemId };
  },
});

export const addTierItem = staffMutation({
  permission: PERMISSIONS.CATALOGUE_MANAGE,
  audit: "catalogue.tier_item_add",
  args: {
    tierId: v.id("tiers"),
    kitItemId: v.id("kitItems"),
    quantity: v.optional(v.number()),
    requiredVariationTypes: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const tier = await getInTenant(ctx, ctx.user.tenantId, args.tierId);
    const item = await getInTenant(ctx, ctx.user.tenantId, args.kitItemId);
    const quantity = count(args.quantity ?? 1, { field: "quantity", min: 1, max: 50 });
    const requiredVariationTypes = boundedList(args.requiredVariationTypes ?? [], { field: "requiredVariationTypes", max: 10 }).map((t) =>
      boundedText(t, { field: "requiredVariationTypes", min: 1, max: 40 }),
    );
    // One line per item in a tier: adding it again updates the line.
    const existing = (await ctx.db.query("tierItems").withIndex("by_tier", (q) => q.eq("tierId", tier._id)).collect()).find(
      (line) => line.kitItemId === item._id,
    );
    let tierItemId = existing?._id;
    if (existing !== undefined) await ctx.db.patch(existing._id, { quantity, requiredVariationTypes });
    else tierItemId = await ctx.db.insert("tierItems", { tierId: tier._id, kitItemId: item._id, quantity, requiredVariationTypes });
    await ctx.audit({ entityType: "tiers", entityId: tier._id, metadata: { kitItemId: item._id, quantity } });
    return { tierItemId: tierItemId! };
  },
});

// --- Brands ----------------------------------------------------------------

export const createBrand = staffMutation({
  permission: PERMISSIONS.BRANDS_MANAGE,
  audit: "catalogue.brand_create",
  args: {
    name: v.string(),
    partnershipType: v.union(v.literal("paid_placement"), v.literal("free_supply_for_marketing"), v.literal("consignment")),
    tierLevelsAllowed: v.array(v.number()),
    logoUrl: v.optional(v.string()),
    ownerUserId: v.optional(v.id("users")),
    status: v.optional(v.union(v.literal("active"), v.literal("pending"), v.literal("paused"))),
    analyticsOptIn: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    if (args.ownerUserId !== undefined) {
      // The brand's owner must be an account of this tenant (a merchant is invited first).
      const owner = await ctx.db.get(args.ownerUserId);
      if (owner === null || owner.tenantId !== ctx.user.tenantId || owner.deletedAt !== undefined) throw new ConvexError({ code: "NOT_FOUND" });
    }
    const brandId = await ctx.db.insert("brands", {
      tenantId: ctx.user.tenantId,
      name: boundedText(args.name, { field: "name", min: 1, max: 80 }),
      logoUrl: optionalUrl(args.logoUrl, "logoUrl"),
      ownerUserId: args.ownerUserId,
      partnershipType: args.partnershipType,
      tierLevelsAllowed: tierLevels(args.tierLevelsAllowed, "tierLevelsAllowed"),
      status: args.status ?? "active",
      analyticsOptIn: args.analyticsOptIn ?? true,
    });
    await ctx.audit({ entityType: "brands", entityId: brandId, metadata: { partnershipType: args.partnershipType, ownerUserId: args.ownerUserId ?? null } });
    return { brandId };
  },
});

// --- Optional add-ons & seasonal packages ----------------------------------

/** `from` must not be after `until`. */
function window(from: number | undefined, until: number | undefined): { availableFrom?: number; availableUntil?: number } {
  const availableFrom = from === undefined ? undefined : timestamp(from, { field: "availableFrom" });
  const availableUntil = until === undefined ? undefined : timestamp(until, { field: "availableUntil", min: availableFrom });
  return { availableFrom, availableUntil };
}

export const createAddOn = staffMutation({
  permission: PERMISSIONS.CATALOGUE_MANAGE,
  audit: "catalogue.addon_create",
  args: {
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
    if (args.brandId !== undefined) await getInTenant(ctx, ctx.user.tenantId, args.brandId);
    const tenant = (await ctx.db.get(ctx.user.tenantId))!;
    const addOnId = await ctx.db.insert("addOns", {
      tenantId: ctx.user.tenantId,
      name: boundedText(args.name, { field: "name", min: 1, max: 80 }),
      description: optionalText(args.description, { field: "description", max: 600, multiline: true }),
      kind: args.kind,
      priceMinor: minorAmount(args.priceMinor, { field: "priceMinor" }),
      depositMinor: args.depositMinor === undefined ? undefined : minorAmount(args.depositMinor, { field: "depositMinor" }),
      currency: args.currency === undefined ? tenant.defaultCurrency : currencyCode(args.currency),
      imageUrl: optionalUrl(args.imageUrl, "imageUrl"),
      tierLevels: args.tierLevels === undefined ? undefined : tierLevels(args.tierLevels, "tierLevels"),
      ...window(args.availableFrom, args.availableUntil),
      brandId: args.brandId,
      isSponsored: args.isSponsored,
      active: true,
      sortOrder: args.sortOrder === undefined ? 0 : count(args.sortOrder, { field: "sortOrder", max: 10_000 }),
    });
    await ctx.audit({ entityType: "addOns", entityId: addOnId, metadata: { kind: args.kind, priceMinor: args.priceMinor } });
    return { addOnId };
  },
});

export const updateAddOn = staffMutation({
  permission: PERMISSIONS.CATALOGUE_MANAGE,
  audit: "catalogue.addon_update",
  args: {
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
  handler: async (ctx, { addOnId, patch }) => {
    const addOn = await getInTenant(ctx, ctx.user.tenantId, addOnId);
    const clean: Partial<Doc<"addOns">> = {};
    if (patch.name !== undefined) clean.name = boundedText(patch.name, { field: "name", min: 1, max: 80 });
    if (patch.description !== undefined) clean.description = optionalText(patch.description, { field: "description", max: 600, multiline: true });
    if (patch.priceMinor !== undefined) clean.priceMinor = minorAmount(patch.priceMinor, { field: "priceMinor" });
    if (patch.depositMinor !== undefined) clean.depositMinor = minorAmount(patch.depositMinor, { field: "depositMinor" });
    if (patch.imageUrl !== undefined) clean.imageUrl = optionalUrl(patch.imageUrl, "imageUrl");
    if (patch.tierLevels !== undefined) clean.tierLevels = tierLevels(patch.tierLevels, "tierLevels");
    if (patch.availableFrom !== undefined || patch.availableUntil !== undefined) {
      Object.assign(clean, window(patch.availableFrom ?? addOn.availableFrom, patch.availableUntil ?? addOn.availableUntil));
    }
    if (patch.isSponsored !== undefined) clean.isSponsored = patch.isSponsored;
    if (patch.sortOrder !== undefined) clean.sortOrder = count(patch.sortOrder, { field: "sortOrder", max: 10_000 });
    if (patch.active !== undefined) clean.active = patch.active;
    await ctx.db.patch(addOn._id, clean);
    await ctx.audit({ entityType: "addOns", entityId: addOn._id, metadata: { changed: Object.keys(clean) } });
    return { ok: true };
  },
});

/** Customer-facing add-ons: active, in their seasonal window, and valid for the tier. */
export const listAddOns = publicQuery({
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
export const listAddOnsAdmin = staffQuery({
  permission: PERMISSIONS.CATALOGUE_MANAGE,
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("addOns")
      .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId))
      .collect();
    return rows.sort((a, b) => a.sortOrder - b.sortOrder);
  },
});
