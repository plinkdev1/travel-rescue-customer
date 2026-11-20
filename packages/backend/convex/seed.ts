/**
 * Demo seed (PRD §13). Populates a fully-alive Travel Rescue tenant across two
 * regions — Lisbon (EUR) and London (GBP) — so every surface is clickable
 * without manual onboarding.
 *
 * Run live (once Convex egress is on): `npx convex run seed:run`
 * Verified offline by seed.test.ts via convex-test (in-memory backend).
 *
 * Brands are deliberately fictional stand-ins (PRD §13.2) — no real trademarks.
 */
import { ConvexError, v } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";
import type { Id, TableNames } from "./_generated/dataModel";
import { endAllSessions, forgetCredentials } from "./lib/identity";
import { encodeGeohash } from "./lib/geo";
import { computeQuote, DEFAULT_COMPONENT_PRICING } from "./lib/pricing";
import { resolveFeatureConfig } from "./lib/featureFlags";
import { rolesForMigratedSpot, spotTypeToNodeType, type NodeRole } from "./lib/nodes";
import { normalizePaymentConfig } from "./lib/payments";
import { computePayouts, type FeeConfig } from "./lib/fees";
import type { ReservationStatus } from "./lib/reservationStateMachine";

const DAY = 24 * 60 * 60 * 1000;

const SEEDED_TABLES: TableNames[] = [
  "tenants",
  "users",
  "addresses",
  "serviceRegions",
  "spots",
  "tiers",
  "kitItems",
  "tierItems",
  "brands",
  "physicalKits",
  "reservations",
  "payments",
  "reviews",
  "favorites",
  "chatThreads",
  "chatMessages",
  "agentLocations",
  "notifications",
  "integrations",
  "countries",
  "roles",
  "tours",
  "onboardingSlides",
  "subscriptions",
  "discountCodes",
  "referrals",
  "payouts",
  "serviceJobs",
  // Revision v2 tables
  "nodes",
  "kitSkus",
  "componentPricing",
  "brandDropItems",
  "protectionPlans",
  "protectionClaims",
  "custodyEvents",
  "assemblyJobs",
  "ugcShares",
  // Identity and access (workstream 1)
  "invitations",
  "files",
  "discountClaims",
  "emailOutbox",
  "blocks",
  "reports",
  "auditLogs",
  "errorLogs",
  "migrations",
];

const openHours = (open = "08:00", close = "20:00") => ({
  open24h: false,
  days: Array.from({ length: 7 }, (_, day) => ({ day, open, close })),
});
const OPEN_24H = { open24h: true, days: [] as { day: number; open?: string; close?: string }[] };

type TierDef = {
  level: number;
  name: string;
  summary: string;
  daily: number;
  deposit: number;
  pos: "basic" | "mid" | "premium" | "luxury";
};

type SpotTpl = {
  name: string;
  type: "cafe" | "shop" | "hotel" | "locker" | "operated";
  dLat: number;
  dLng: number;
  badges: Array<"travellers_choice" | "new" | "eco">;
  discountPct?: number;
  ratingAvg: number;
  ratingCount: number;
  open24h: boolean;
  priceFromMinor: number;
};

const LISBON_SPOTS: SpotTpl[] = [
  { name: "Near Praça do Comércio", type: "cafe", dLat: 0.001, dLng: 0.002, badges: ["travellers_choice"], ratingAvg: 5, ratingCount: 3120, open24h: true, priceFromMinor: 1995 },
  { name: "Cais do Sodré Café", type: "cafe", dLat: -0.004, dLng: -0.006, badges: [], discountPct: 10, ratingAvg: 4.8, ratingCount: 412, open24h: false, priceFromMinor: 1995 },
  { name: "Chiado Locker Point", type: "locker", dLat: 0.003, dLng: 0.001, badges: ["new"], ratingAvg: 4.9, ratingCount: 88, open24h: true, priceFromMinor: 2195 },
  { name: "Alfama Hostel Desk", type: "hotel", dLat: 0.006, dLng: 0.012, badges: [], ratingAvg: 4.7, ratingCount: 256, open24h: false, priceFromMinor: 2295 },
  { name: "Baixa Pharmacy Point", type: "shop", dLat: 0.002, dLng: -0.001, badges: ["eco"], ratingAvg: 4.6, ratingCount: 134, open24h: false, priceFromMinor: 1995 },
  { name: "Bairro Alto Shop", type: "shop", dLat: 0.005, dLng: -0.004, badges: ["travellers_choice"], discountPct: 15, ratingAvg: 5, ratingCount: 980, open24h: false, priceFromMinor: 2095 },
  { name: "Rossio Station Lockers", type: "locker", dLat: 0.008, dLng: -0.003, badges: [], ratingAvg: 4.5, ratingCount: 540, open24h: true, priceFromMinor: 1895 },
  { name: "Príncipe Real Boutique", type: "shop", dLat: 0.012, dLng: -0.006, badges: ["new"], ratingAvg: 4.9, ratingCount: 61, open24h: false, priceFromMinor: 2495 },
  { name: "Belém Visitor Point", type: "operated", dLat: -0.006, dLng: -0.06, badges: ["travellers_choice"], ratingAvg: 4.8, ratingCount: 720, open24h: false, priceFromMinor: 1995 },
  { name: "Marquês Hotel Concierge", type: "hotel", dLat: 0.02, dLng: -0.008, badges: [], ratingAvg: 4.7, ratingCount: 333, open24h: true, priceFromMinor: 2695 },
  { name: "Intendente Café", type: "cafe", dLat: 0.018, dLng: 0.004, badges: ["eco"], discountPct: 10, ratingAvg: 4.6, ratingCount: 190, open24h: false, priceFromMinor: 1895 },
  { name: "Time Out Market Kiosk", type: "operated", dLat: -0.003, dLng: -0.008, badges: ["travellers_choice"], ratingAvg: 5, ratingCount: 2100, open24h: false, priceFromMinor: 2095 },
];

const LONDON_SPOTS: SpotTpl[] = [
  { name: "Near King's Cross", type: "operated", dLat: 0.026, dLng: 0.005, badges: ["travellers_choice"], ratingAvg: 5, ratingCount: 4010, open24h: true, priceFromMinor: 1495 },
  { name: "Soho Locker Point", type: "locker", dLat: 0.004, dLng: -0.005, badges: ["new"], ratingAvg: 4.9, ratingCount: 102, open24h: true, priceFromMinor: 1595 },
  { name: "Covent Garden Café", type: "cafe", dLat: 0.005, dLng: 0.003, badges: [], discountPct: 10, ratingAvg: 4.8, ratingCount: 388, open24h: false, priceFromMinor: 1495 },
  { name: "Shoreditch Shop", type: "shop", dLat: 0.018, dLng: 0.05, badges: ["eco"], ratingAvg: 4.7, ratingCount: 271, open24h: false, priceFromMinor: 1595 },
  { name: "Victoria Station Point", type: "locker", dLat: -0.012, dLng: -0.014, badges: [], ratingAvg: 4.5, ratingCount: 610, open24h: true, priceFromMinor: 1395 },
  { name: "Camden Market Kiosk", type: "operated", dLat: 0.033, dLng: -0.013, badges: ["travellers_choice"], discountPct: 15, ratingAvg: 5, ratingCount: 1500, open24h: false, priceFromMinor: 1495 },
  { name: "South Bank Hotel Desk", type: "hotel", dLat: -0.006, dLng: 0.005, badges: [], ratingAvg: 4.8, ratingCount: 420, open24h: true, priceFromMinor: 1795 },
  { name: "Notting Hill Boutique", type: "shop", dLat: 0.008, dLng: -0.06, badges: ["new"], ratingAvg: 4.9, ratingCount: 74, open24h: false, priceFromMinor: 1895 },
  { name: "Liverpool Street Lockers", type: "locker", dLat: 0.013, dLng: 0.04, badges: [], ratingAvg: 4.6, ratingCount: 530, open24h: true, priceFromMinor: 1395 },
  { name: "Paddington Concierge", type: "hotel", dLat: 0.008, dLng: -0.045, badges: [], ratingAvg: 4.7, ratingCount: 298, open24h: true, priceFromMinor: 1695 },
  { name: "Greenwich Visitor Point", type: "operated", dLat: -0.02, dLng: 0.12, badges: ["eco"], ratingAvg: 4.8, ratingCount: 350, open24h: false, priceFromMinor: 1495 },
  { name: "Brixton Café", type: "cafe", dLat: -0.04, dLng: -0.012, badges: ["travellers_choice"], discountPct: 10, ratingAvg: 5, ratingCount: 870, open24h: false, priceFromMinor: 1450 },
];

async function clearAll(ctx: MutationCtx) {
  for (const table of SEEDED_TABLES) {
    const docs = await ctx.db.query(table).collect();
    await Promise.all(docs.map((d) => ctx.db.delete(d._id)));
  }
}

const ERASE = "ERASE_EVERYTHING";

/**
 * Seeding wipes the deployment. Refuse to do that to real accounts unless the
 * caller says so explicitly, and when accounts are removed release what the
 * sign-in components hold for them (sessions, verified e-mail addresses, social
 * links) — otherwise an address would stay tied to an account that no longer
 * exists and its owner could never sign up again.
 */
async function releaseAccounts(ctx: MutationCtx, confirm: string | undefined): Promise<void> {
  const users = await ctx.db.query("users").collect();
  const real = users.filter((u) => !u.isDemo && !u.isWalkIn && u.deletedAt === undefined);
  if (real.length > 0 && confirm !== ERASE) {
    throw new ConvexError({
      code: "REAL_ACCOUNTS_PRESENT",
      count: real.length,
      message: `This deployment has ${real.length} real account(s). Seeding deletes everything; pass {"confirm":"${ERASE}"} if that is what you want.`,
    });
  }
  for (const user of users) {
    if (user.isDemo) await endAllSessions(ctx, user._id);
    else if (user.authProviders.length > 0) await forgetCredentials(ctx, user._id);
  }
}

export const reset = internalMutation({
  args: { confirm: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await releaseAccounts(ctx, args.confirm);
    await clearAll(ctx);
    return { cleared: true };
  },
});

export const run = internalMutation({
  args: { confirm: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const t = Date.now();
    await releaseAccounts(ctx, args.confirm);
    await clearAll(ctx);

    // Multi-party payout schedule (E11) — editable in Admin "Fees & payouts".
    const tenantFeeConfig: FeeConfig = {
      platformCommissionBps: 2000, // 20%
      handlerFee: { kind: "bps", value: 1500 }, // 15% to whoever dispenses the sealed bag
      returnerFee: { kind: "bps", value: 1000 }, // 10% to whoever takes the used bag back
      deliveryFee: { kind: "fixed", value: 400 }, // per driver delivery leg
      pickupFee: { kind: "fixed", value: 400 }, // per driver return-pickup leg
      storageFeePerDay: { kind: "fixed", value: 100 },
      servicerFee: { kind: "bps", value: 1200 }, // 12% per service job
      brandShareBps: 500, // 5% sponsored-item share
      // Driver gig economics (full model, E11): base + €0.90/km + 20% urgency, floored
      // at €7/leg; customer pays €6 for delivery (funds the driver, margin intact).
      perKmMinor: 90,
      minDeliveryMinor: 700,
      urgencyPremiumBps: 2000,
      customerDeliveryFee: { kind: "fixed", value: 600 },
    };

    // --- Tenant -----------------------------------------------------------
    const tenantId = await ctx.db.insert("tenants", {
      name: "Travel Rescue",
      slug: "rebound",
      brandMode: "standalone",
      theme: {
        tokens: { "brand/primary": "#4F46E5", "brand/cta": "#5B52F0", "accent/plum": "#5C1A46" },
        typography: { fontFamily: "Hanken Grotesk", headingFontFamily: "Hanken Grotesk" },
        buttonStyle: "pill",
        logos: {
          wordmarkUrl: "https://picsum.photos/seed/rebound-wordmark/240/64",
          iconUrl: "https://picsum.photos/seed/rebound-icon/128/128",
          splashLogoUrl: "https://picsum.photos/seed/rebound-splash/256/256",
          faviconUrl: "https://picsum.photos/seed/rebound-favicon/64/64",
        },
      },
      defaultLocale: "en",
      supportedLocales: ["en", "pt-PT"],
      defaultCurrency: "EUR",
      featureFlags: {
        delivery: true,
        kitProtection: true,
        referrals: true,
        sponsoredItems: true,
        liveTracking: true,
        guidedTours: true,
      },
      fulfillmentModes: ["spot_pickup", "delivery", "locker"],
      verticalConfig: { catalogueNoun: "rescue kit", tierNoun: "tier" },
      paymentConfig: normalizePaymentConfig("lemonsqueezy"),
      enabledCountries: ["PT", "GB"],
      feeConfig: tenantFeeConfig,
      status: "active",
    });

    // --- Regions ----------------------------------------------------------
    const lisbon = { lat: 38.7223, lng: -9.1393 };
    const london = { lat: 51.5074, lng: -0.1278 };
    const lisbonId = await ctx.db.insert("serviceRegions", {
      tenantId,
      name: "Lisbon",
      cityName: "Lisbon",
      country: "PT",
      currency: "EUR",
      centerGeo: lisbon,
      bounds: { ne: { lat: 38.8, lng: -9.05 }, sw: { lat: 38.68, lng: -9.23 } },
      geofence: [
        { lat: 38.8, lng: -9.23 },
        { lat: 38.8, lng: -9.05 },
        { lat: 38.68, lng: -9.05 },
        { lat: 38.68, lng: -9.23 },
      ],
      locales: ["en", "pt-PT"],
      active: true,
    });
    const londonId = await ctx.db.insert("serviceRegions", {
      tenantId,
      name: "London",
      cityName: "London",
      country: "GB",
      currency: "GBP",
      centerGeo: london,
      bounds: { ne: { lat: 51.6, lng: -0.05 }, sw: { lat: 51.45, lng: -0.25 } },
      geofence: [
        { lat: 51.6, lng: -0.25 },
        { lat: 51.6, lng: -0.05 },
        { lat: 51.45, lng: -0.05 },
        { lat: 51.45, lng: -0.25 },
      ],
      locales: ["en"],
      active: true,
    });

    // --- Tiers ------------------------------------------------------------
    const tierDefs: TierDef[] = [
      { level: 1, name: "Essentials", summary: "Basic shoes · everyday outfit · hygiene kit · carry bag", daily: 1995, deposit: 5000, pos: "basic" },
      { level: 2, name: "Comfort", summary: "Better-brand outfit · footwear · full hygiene kit · bag", daily: 2995, deposit: 8000, pos: "mid" },
      { level: 3, name: "Premium", summary: "Premium apparel · quality footwear · premium care · bag", daily: 4995, deposit: 15000, pos: "premium" },
      { level: 4, name: "Luxury", summary: "Designer apparel · premium footwear · luxury care · bag", daily: 9995, deposit: 30000, pos: "luxury" },
    ];
    const tierIds: Id<"tiers">[] = [];
    for (const d of tierDefs) {
      tierIds.push(
        await ctx.db.insert("tiers", {
          tenantId,
          level: d.level,
          name: d.name,
          summary: d.summary,
          heroPhotoUrl: `https://picsum.photos/seed/rebound-tier${d.level}/600/400`,
          dailyPriceMinor: d.daily,
          depositMinor: d.deposit,
          includedCategories: ["bag", "clothing", "footwear", "hygiene"],
          brandPositioning: d.pos,
          active: true,
          sortOrder: d.level,
        }),
      );
    }

    // --- Demo users -------------------------------------------------------
    const mkUser = (
      roles: Array<"customer" | "admin" | "merchant" | "spot_owner" | "agent">,
      name: string,
      email: string,
      referralCode: string,
      walletCreditMinor = 0,
    ) =>
      ctx.db.insert("users", {
        tenantId,
        roles,
        name,
        email,
        emailVerified: true,
        phone: "+351000000000",
        phoneVerified: true,
        // Demo accounts have no credentials: they are opened only by the demo
        // switch (auth.signInDemo), and only while the deployment enables it.
        authProviders: ["demo"],
        locale: "en",
        marketingOptIn: false,
        referralCode,
        walletCreditMinor,
        pushTokens: [],
        isDemo: true,
        createdAt: t,
      });

    const customerId = await mkUser(["customer"], "Demo Traveller", "demo.customer@travelrescue.app", "REBOUND-CUSTOMER", 500);
    const adminId = await mkUser(["admin"], "Demo Admin", "demo.admin@travelrescue.app", "REBOUND-ADMIN");
    const merchantId = await mkUser(["merchant"], "Demo Merchant", "demo.merchant@travelrescue.app", "REBOUND-MERCHANT");
    const spotOwnerId = await mkUser(["spot_owner"], "Demo Spot Owner", "demo.spot@travelrescue.app", "REBOUND-SPOT");
    const agentId = await mkUser(["agent"], "Demo Agent", "demo.agent@travelrescue.app", "REBOUND-AGENT");
    // Driver (ride-hailing-style deliverer) + servicer (maintenance) providers — E10.
    const driverId = await ctx.db.insert("users", {
      tenantId, roles: ["driver"], name: "Demo Driver", email: "demo.driver@travelrescue.app",
      emailVerified: true, phone: "+351000000001", phoneVerified: true, authProviders: ["demo"],
      locale: "en", marketingOptIn: false, referralCode: "REBOUND-DRIVER", walletCreditMinor: 0, pushTokens: [], isDemo: true, createdAt: t,
      providerProfile: { type: "driver", capabilities: ["delivery", "pickup"], vehicle: "e-bike", ratingAvg: 4.9, ratingCount: 212, status: "active" },
    });
    const servicerId = await ctx.db.insert("users", {
      tenantId, roles: ["servicer"], name: "Lumina Laundry & Repair", email: "demo.servicer@travelrescue.app",
      emailVerified: true, phone: "+351000000002", phoneVerified: true, authProviders: ["demo"],
      locale: "en", marketingOptIn: false, referralCode: "REBOUND-SERVICER", walletCreditMinor: 0, pushTokens: [], isDemo: true, createdAt: t,
      providerProfile: { type: "servicer", capabilities: [], serviceTypes: ["laundry", "repair", "recycle"], ratingAvg: 4.8, ratingCount: 96, status: "active" },
    });
    // Renting-spot host partner (F) — a short-stay host whose place is a rescue point.
    const hostId = await ctx.db.insert("users", {
      tenantId, roles: ["host"], name: "Alfama Stay Host", email: "demo.host@travelrescue.app",
      emailVerified: true, phone: "+351000000003", phoneVerified: true, authProviders: ["demo"],
      locale: "en", marketingOptIn: false, referralCode: "TR-HOST", walletCreditMinor: 0, pushTokens: [], isDemo: true, createdAt: t,
      providerProfile: { type: "host", capabilities: ["handover", "intake", "storage"], ratingAvg: 4.9, ratingCount: 128, status: "active" },
    });

    // Partner provider profiles: a flexible agent + a fixed spot owner (E10).
    await ctx.db.patch(agentId, {
      providerProfile: { type: "agent", capabilities: ["handover", "intake", "delivery", "storage"], vehicle: "scooter", ratingAvg: 4.8, ratingCount: 341, status: "active" },
    });
    await ctx.db.patch(spotOwnerId, {
      providerProfile: { type: "spot", capabilities: ["handover", "intake", "storage"], ratingAvg: 4.9, ratingCount: 1280, status: "active" },
    });

    const addressId = await ctx.db.insert("addresses", {
      userId: customerId,
      label: "Hotel",
      formatted: "Rua Augusta 100, 1100-053 Lisboa",
      geo: { lat: lisbon.lat + 0.002, lng: lisbon.lng + 0.001 },
      isDefault: true,
    });

    // --- Brands (fictional stand-ins) -------------------------------------
    const nua = await ctx.db.insert("brands", { tenantId, name: "Núa Basics", partnershipType: "free_supply_for_marketing", tierLevelsAllowed: [1, 2], status: "active", analyticsOptIn: true });
    const vesta = await ctx.db.insert("brands", { tenantId, name: "Vesta", ownerUserId: merchantId, partnershipType: "paid_placement", tierLevelsAllowed: [2, 3], status: "active", analyticsOptIn: true });
    const lumen = await ctx.db.insert("brands", { tenantId, name: "Lumen Care", partnershipType: "free_supply_for_marketing", tierLevelsAllowed: [1, 2, 3], status: "active", analyticsOptIn: true });
    const atelier = await ctx.db.insert("brands", { tenantId, name: "Atelier Verre", partnershipType: "consignment", tierLevelsAllowed: [4], status: "active", analyticsOptIn: false });
    const stride = await ctx.db.insert("brands", { tenantId, name: "Stride&", partnershipType: "paid_placement", tierLevelsAllowed: [2, 3, 4], status: "active", analyticsOptIn: true });

    // --- Optional add-ons & seasonal packages (white-label authoring demo) ------
    await ctx.db.insert("addOns", { tenantId, name: "Airport fast-track delivery", description: "Skip the wait — your kit meets you on arrival.", kind: "addon", priceMinor: 900, currency: "EUR", active: true, sortOrder: 1 });
    await ctx.db.insert("addOns", { tenantId, name: "Baby rescue kit", description: "Nappies, wipes, a change of babygrows and travel essentials.", kind: "package", priceMinor: 2500, currency: "EUR", tierLevels: [2, 3, 4], active: true, sortOrder: 2 });
    await ctx.db.insert("addOns", { tenantId, name: "Ski week pack", description: "Thermal base layers, gloves and goggles.", kind: "seasonal", priceMinor: 4500, currency: "EUR", brandId: stride, isSponsored: true, availableFrom: Date.UTC(2026, 0, 1), availableUntil: Date.UTC(2026, 11, 31), active: true, sortOrder: 3 });

    // --- Kit items + tier composition ------------------------------------
    const sizeVar = [{ type: "size", options: ["S", "M", "L", "XL", "XXL"] }];
    const shoeVar = [{ type: "size", options: ["38", "39", "40", "41", "42", "43", "44", "45"] }];
    const mkItem = (
      category: "bag" | "clothing" | "footwear" | "hygiene" | "accessory" | "consumable",
      name: string,
      replacementCostMinor: number,
      opts: {
        brandId?: Id<"brands">;
        isSponsored?: boolean;
        isConsumable?: boolean;
        variations?: { type: string; options: string[] }[];
      } = {},
    ) =>
      ctx.db.insert("kitItems", {
        tenantId,
        category,
        name,
        description: `${name} — demo catalogue item.`,
        photoUrl: `https://picsum.photos/seed/${encodeURIComponent(name)}/300/300`,
        brandId: opts.brandId,
        isSponsored: opts.isSponsored ?? false,
        isConsumable: opts.isConsumable ?? false,
        variations: opts.variations ?? [],
        replacementCostMinor,
        active: true,
      });

    const bag = await mkItem("bag", "Rescue Carry Bag", 3000, { brandId: nua });
    const everydayOutfit = await mkItem("clothing", "Everyday Outfit", 4000, { brandId: nua, variations: sizeVar });
    const comfortOutfit = await mkItem("clothing", "Comfort Outfit", 7000, { brandId: vesta, isSponsored: true, variations: sizeVar });
    const premiumOutfit = await mkItem("clothing", "Premium Outfit", 14000, { brandId: vesta, isSponsored: true, variations: sizeVar });
    const designerOutfit = await mkItem("clothing", "Designer Outfit", 40000, { brandId: atelier, variations: sizeVar });
    const basicShoes = await mkItem("footwear", "Basic Shoes", 3500, { brandId: nua, variations: shoeVar });
    const comfortSneakers = await mkItem("footwear", "Comfort Sneakers", 8000, { brandId: stride, isSponsored: true, variations: shoeVar });
    const premiumBoots = await mkItem("footwear", "Premium Boots", 18000, { brandId: stride, variations: shoeVar });
    const hygieneKit = await mkItem("hygiene", "Hygiene Kit", 1500, { brandId: lumen, isSponsored: true });
    const premiumCareKit = await mkItem("hygiene", "Premium Care Kit", 4000, { brandId: lumen });
    const toiletries = await mkItem("consumable", "Toiletries Pack", 800, { brandId: lumen, isConsumable: true });

    const tierComposition: Array<[Id<"kitItems">, number, string[]]>[] = [
      [[bag, 1, []], [everydayOutfit, 1, ["size"]], [basicShoes, 1, ["size"]], [hygieneKit, 1, []], [toiletries, 1, []]],
      [[bag, 1, []], [comfortOutfit, 1, ["size"]], [comfortSneakers, 1, ["size"]], [hygieneKit, 1, []], [toiletries, 1, []]],
      [[bag, 1, []], [premiumOutfit, 1, ["size"]], [premiumBoots, 1, ["size"]], [premiumCareKit, 1, []], [toiletries, 1, []]],
      [[bag, 1, []], [designerOutfit, 1, ["size"]], [premiumBoots, 1, ["size"]], [premiumCareKit, 1, []], [toiletries, 1, []]],
    ];
    for (let i = 0; i < tierIds.length; i++) {
      for (const [kitItemId, quantity, requiredVariationTypes] of tierComposition[i]) {
        await ctx.db.insert("tierItems", { tierId: tierIds[i], kitItemId, quantity, requiredVariationTypes });
      }
    }

    // --- Spots ------------------------------------------------------------
    const mkSpots = async (
      regionId: Id<"serviceRegions">,
      center: { lat: number; lng: number },
      templates: SpotTpl[],
    ) => {
      const ids: Id<"spots">[] = [];
      for (let i = 0; i < templates.length; i++) {
        const s = templates[i];
        const geo = { lat: center.lat + s.dLat, lng: center.lng + s.dLng };
        ids.push(
          await ctx.db.insert("spots", {
            tenantId,
            serviceRegionId: regionId,
            ownerUserId: i % 3 === 0 ? spotOwnerId : undefined,
            name: s.name,
            type: s.type,
            description: `${s.name} — a Travel Rescue rescue-kit pickup & return point.`,
            photos: [],
            photoUrls: [`https://picsum.photos/seed/${encodeURIComponent(s.name)}/600/400`],
            geo,
            geohash: encodeGeohash(geo.lat, geo.lng),
            addressFormatted: `${s.name}, ${regionId === lisbonId ? "Lisbon" : "London"}`,
            hours: s.open24h ? OPEN_24H : openHours(),
            status: "active",
            onlineBookingRequired: true,
            capacity: tierIds.map((tierId, k) => ({ tierId, available: 2 + ((i + k) % 4) })),
            ratingAvg: s.ratingAvg,
            ratingCount: s.ratingCount,
            badges: s.badges,
            discountPct: s.discountPct,
            priceFromMinor: s.priceFromMinor,
          }),
        );
      }
      return ids;
    };

    const lisbonSpots = await mkSpots(lisbonId, lisbon, LISBON_SPOTS);
    const londonSpots = await mkSpots(londonId, london, LONDON_SPOTS);

    // Renting-spot host's place (F) — owned by the host, type "host", open 24h so a
    // phone-less walk-in can be rented a kit on the spot.
    await ctx.db.insert("spots", {
      tenantId, serviceRegionId: lisbonId, ownerUserId: hostId,
      name: "Alfama Stay (Host)", type: "host",
      description: "A short-stay host whose front desk doubles as a Travel Rescue rescue point — walk in even if you lost your phone.",
      photos: [], photoUrls: ["https://picsum.photos/seed/alfama-host/600/400"],
      geo: { lat: lisbon.lat + 0.007, lng: lisbon.lng + 0.009 },
      geohash: encodeGeohash(lisbon.lat + 0.007, lisbon.lng + 0.009),
      addressFormatted: "Alfama Stay, Lisbon",
      hours: OPEN_24H, status: "active", onlineBookingRequired: false,
      capacity: tierIds.map((tierId) => ({ tierId, available: 3 })),
      ratingAvg: 4.9, ratingCount: 128, badges: ["new"], priceFromMinor: 1995,
    });

    // --- Physical kit inventory ------------------------------------------
    const kitByTierLisbon: Record<number, Id<"physicalKits">[]> = {};
    const mkKits = async (regionCode: string, spotIds: Id<"spots">[], store: Record<number, Id<"physicalKits">[]>) => {
      for (let ti = 0; ti < tierIds.length; ti++) {
        store[ti] = [];
        for (let n = 1; n <= 3; n++) {
          store[ti].push(
            await ctx.db.insert("physicalKits", {
              tenantId,
              tierId: tierIds[ti],
              spotId: spotIds[(ti + n) % spotIds.length],
              qrCode: `RBND-${regionCode}-T${ti + 1}-${String(n).padStart(3, "0")}`,
              state: "available",
            }),
          );
        }
      }
    };
    await mkKits("LIS", lisbonSpots, kitByTierLisbon);
    const kitByTierLondon: Record<number, Id<"physicalKits">[]> = {};
    await mkKits("LDN", londonSpots, kitByTierLondon);

    // --- Reservations across states --------------------------------------
    const buildTimeline = (statuses: ReservationStatus[], baseAt: number) =>
      statuses.map((status, idx) => ({ status, at: baseAt + idx * 3600_000 }));

    const mkReservation = async (opts: {
      tierIdx: number;
      regionId: Id<"serviceRegions">;
      mode: "spot_pickup" | "delivery" | "locker";
      status: ReservationStatus;
      startAt: number;
      endAt: number;
      currency: string;
      spotId?: Id<"spots">;
      deliveryAddressId?: Id<"addresses">;
      agentId?: Id<"users">;
      kitId?: Id<"physicalKits">;
      qr: string;
      discountPct?: number;
      waiver?: boolean;
      timeline: ReservationStatus[];
    }) => {
      const tier = tierDefs[opts.tierIdx];
      const q = computeQuote({
        dailyPriceMinor: tier.daily,
        depositMinor: tier.deposit,
        startAt: opts.startAt,
        endAt: opts.endAt,
        quantity: 1,
        discountPct: opts.discountPct,
        waiver: opts.waiver,
        waiverPriceMinor: 1000,
      });
      const resId = await ctx.db.insert("reservations", {
        tenantId,
        userId: customerId,
        tierId: tierIds[opts.tierIdx],
        serviceRegionId: opts.regionId,
        fulfillmentMode: opts.mode,
        spotId: opts.spotId,
        deliveryAddressId: opts.deliveryAddressId,
        startAt: opts.startAt,
        endAt: opts.endAt,
        deliveryTime: "14:00",
        returnTime: "18:00",
        variationSelections: [],
        quantity: 1,
        rentalMinor: q.rentalMinor,
        depositMinor: q.depositMinor,
        waiverMinor: q.waiverMinor,
        discountMinor: q.discountMinor,
        creditAppliedMinor: q.creditAppliedMinor,
        totalMinor: q.totalMinor,
        currency: opts.currency,
        status: opts.status,
        physicalKitId: opts.kitId,
        qrCode: opts.qr,
        paymentIntentId: "pi_demo_" + opts.qr,
        agentId: opts.agentId,
        timeline: buildTimeline(opts.timeline, opts.startAt - DAY),
        createdAt: opts.startAt - DAY,
      });

      // Rental + deposit ledger entries.
      await ctx.db.insert("payments", { reservationId: resId, type: "rental", provider: "stripe", amountMinor: q.totalMinor, currency: opts.currency, providerRef: "ch_demo_" + opts.qr, status: "succeeded", createdAt: opts.startAt - DAY });
      const depositStatus = opts.status === "returned" || opts.status === "completed" ? "released" : "pending";
      await ctx.db.insert("payments", { reservationId: resId, type: depositStatus === "released" ? "deposit_release" : "deposit_hold", provider: "stripe", amountMinor: q.depositMinor, currency: opts.currency, providerRef: "pi_hold_" + opts.qr, status: depositStatus, createdAt: opts.startAt - DAY });

      if (opts.kitId) {
        const kitState = opts.status === "active" || opts.status === "picked_up" ? "out" : opts.status === "confirmed" ? "reserved" : "returned_dirty";
        await ctx.db.patch(opts.kitId, { state: kitState, assignedReservationId: resId });
      }
      return resId;
    };

    // 1) Confirmed delivery, Lisbon, Tier 2, upcoming — an open leg for a driver.
    await mkReservation({
      tierIdx: 1, regionId: lisbonId, mode: "delivery", status: "confirmed",
      startAt: t + DAY, endAt: t + 3 * DAY, currency: "EUR",
      deliveryAddressId: addressId, kitId: kitByTierLisbon[1][0], qr: "RES-LIS-CONF",
      discountPct: 10, timeline: ["pending_payment", "confirmed"],
    });

    // 2) Active delivery, Lisbon, Tier 3, in progress (live agent + chat).
    const activeRes = await mkReservation({
      tierIdx: 2, regionId: lisbonId, mode: "delivery", status: "active",
      startAt: t - DAY, endAt: t + 2 * DAY, currency: "EUR",
      deliveryAddressId: addressId, agentId, kitId: kitByTierLisbon[2][0], qr: "RES-LIS-ACTV",
      waiver: true, timeline: ["pending_payment", "confirmed", "dispatched", "picked_up", "active"],
    });

    // 3) Returned, London, Tier 1, recent (deposit released).
    const returnedRes = await mkReservation({
      tierIdx: 0, regionId: londonId, mode: "spot_pickup", status: "returned",
      startAt: t - 5 * DAY, endAt: t - 2 * DAY, currency: "GBP",
      spotId: londonSpots[0], kitId: kitByTierLondon[0][0], qr: "RES-LDN-RTN",
      timeline: ["pending_payment", "confirmed", "active", "return_initiated", "returned"],
    });

    // 4) Completed with review, Lisbon, Tier 2.
    const completedRes = await mkReservation({
      tierIdx: 1, regionId: lisbonId, mode: "spot_pickup", status: "completed",
      startAt: t - 10 * DAY, endAt: t - 7 * DAY, currency: "EUR",
      spotId: lisbonSpots[5], kitId: kitByTierLisbon[1][1], qr: "RES-LIS-DONE",
      timeline: ["pending_payment", "confirmed", "active", "return_initiated", "returned", "completed"],
    });

    // --- Multi-party economics (E10/E11): the completed journey was collected in
    // Lisbon (handler) and returned in London (returner, different city), then the
    // kit was serviced; payouts are split across the parties + platform.
    const doneServiceJob = await ctx.db.insert("serviceJobs", {
      physicalKitId: kitByTierLisbon[1][1],
      servicerUserId: servicerId,
      type: "laundry",
      status: "completed",
      qualityPassed: true,
      outcome: "laundered_returned",
      inspectionNotes: "Minor wear; laundered, inspected and re-bagged into circulation.",
      costMinor: 1500,
      createdAt: t - 6 * DAY,
      completedAt: t - 5 * DAY,
    });
    await ctx.db.patch(completedRes, {
      handlerUserId: spotOwnerId,
      handlerSpotId: lisbonSpots[5],
      returnRegionId: londonId,
      returnSpotId: londonSpots[0],
      returnerUserId: agentId,
      serviceJobId: doneServiceJob,
    });
    await ctx.db.patch(kitByTierLisbon[1][1], { state: "available", lastServicedAt: t - 5 * DAY });

    const insertPayouts = async (
      reservationId: Id<"reservations">,
      rentalMinor: number,
      currency: string,
      parties: Parameters<typeof computePayouts>[0]["parties"],
      payee: (role: string) => Id<"users"> | undefined,
      status: "pending" | "paid",
      at: number,
    ) => {
      const breakdown = computePayouts({ rentalMinor, currency, config: tenantFeeConfig, parties });
      for (const line of breakdown.lines) {
        await ctx.db.insert("payouts", {
          tenantId, reservationId, payeeUserId: payee(line.role), payeeRole: line.role,
          amountMinor: line.amountMinor, currency, status, createdAt: at,
        });
      }
    };

    const doneRes = (await ctx.db.get(completedRes))!;
    await insertPayouts(
      completedRes, doneRes.rentalMinor, doneRes.currency,
      { handler: true, returner: true, servicer: true, storageDays: 3 },
      (r) => (r === "handler" ? spotOwnerId : r === "returner" ? agentId : r === "servicer" ? servicerId : undefined),
      "paid", t - 5 * DAY,
    );

    // Active delivery: driver assigned, delivery + handler payouts pending.
    await ctx.db.patch(activeRes, { deliveryDriverId: driverId, handlerUserId: spotOwnerId });
    const activeResDoc = (await ctx.db.get(activeRes))!;
    await insertPayouts(
      activeRes, activeResDoc.rentalMinor, activeResDoc.currency,
      { handler: true, delivery: true },
      (r) => (r === "delivery" ? driverId : spotOwnerId),
      "pending", t,
    );

    // Driver + servicer reviews (rated separately from spots/agents — E12).
    await ctx.db.insert("reviews", { tenantId, reservationId: activeRes, userId: customerId, subjectType: "driver", subjectId: driverId, stars: 5, text: "Super fast delivery, lovely agent.", photos: [], createdAt: t - 300_000 });

    // A returned kit awaiting servicing — powers the Servicer app queue.
    await ctx.db.insert("serviceJobs", {
      physicalKitId: kitByTierLondon[0][0],
      reservationId: returnedRes,
      type: "laundry",
      status: "requested",
      costMinor: 1200,
      createdAt: t - 2 * DAY,
    });

    // --- Reviews ----------------------------------------------------------
    await ctx.db.insert("reviews", { tenantId, reservationId: completedRes, userId: customerId, subjectType: "experience", subjectId: completedRes, stars: 5, text: "Saved my trip after my bag was stolen. Kit was ready in minutes.", photos: [], createdAt: t - 6 * DAY });
    await ctx.db.insert("reviews", { tenantId, reservationId: completedRes, userId: customerId, subjectType: "spot", subjectId: lisbonSpots[5], stars: 5, text: "Friendly staff, super quick handover.", photos: [], createdAt: t - 6 * DAY });
    await ctx.db.insert("reviews", { tenantId, userId: customerId, subjectType: "spot", subjectId: lisbonSpots[0], stars: 5, text: "Perfect location right by the square.", photos: [], createdAt: t - 20 * DAY });

    // --- Favourite, live tracking, chat, notifications --------------------
    await ctx.db.insert("favorites", { userId: customerId, subjectType: "spot", subjectId: lisbonSpots[0] });

    await ctx.db.insert("agentLocations", { agentId, reservationId: activeRes, geo: { lat: lisbon.lat + 0.001, lng: lisbon.lng + 0.0005 }, heading: 95, updatedAt: t });

    const threadId = await ctx.db.insert("chatThreads", { tenantId, reservationId: activeRes, participantUserIds: [customerId, agentId], lastMessageAt: t, status: "open" });
    await ctx.db.insert("chatMessages", { threadId, senderUserId: agentId, body: "On my way with your Comfort kit — 2 minutes out.", attachments: [], readBy: [agentId], createdAt: t - 120_000 });
    await ctx.db.insert("chatMessages", { threadId, senderUserId: customerId, body: "Thank you! I'm in the lobby.", attachments: [], readBy: [customerId], createdAt: t - 60_000 });

    await ctx.db.insert("notifications", { userId: customerId, type: "reservation_confirmed", title: "Reservation confirmed", body: "Your Comfort kit is reserved at Near Praça do Comércio.", data: {}, channels: ["push", "inapp"], createdAt: t - DAY });
    await ctx.db.insert("notifications", { userId: customerId, type: "kit_dispatched", title: "Kit dispatched!", body: "Your agent is on the way. Track them live.", data: {}, channels: ["push", "inapp"], createdAt: t - 600_000 });

    // Provider notifications (partner / driver / servicer inboxes).
    await ctx.db.insert("notifications", { userId: agentId, type: "job_assigned", title: "New job nearby", body: "A Comfort kit delivery is waiting in Baixa — tap to accept.", data: {}, channels: ["push", "inapp"], createdAt: t - 480_000 });
    await ctx.db.insert("notifications", { userId: agentId, type: "payout_paid", title: "You earned €11.99", body: "Payout for your last completed job has been recorded.", data: {}, channels: ["inapp"], createdAt: t - 2 * DAY });
    await ctx.db.insert("notifications", { userId: driverId, type: "leg_available", title: "Delivery leg available", body: "Pick up a sealed kit near Praça do Comércio and deliver it now.", data: {}, channels: ["push", "inapp"], createdAt: t - 300_000 });
    await ctx.db.insert("notifications", { userId: driverId, type: "payout_paid", title: "Leg payout recorded", body: "Your delivery fee has been added to today's earnings.", data: {}, channels: ["inapp"], createdAt: t - DAY });
    await ctx.db.insert("notifications", { userId: servicerId, type: "service_requested", title: "Kit awaiting service", body: "A returned London kit needs inspection and laundering.", data: {}, channels: ["push", "inapp"], createdAt: t - 2 * DAY });

    // --- Countries (Admin-toggleable on demand) --------------------------
    await ctx.db.insert("countries", { tenantId, code: "PT", name: "Portugal", currency: "EUR", defaultLocale: "pt-PT", enabled: true });
    await ctx.db.insert("countries", { tenantId, code: "GB", name: "United Kingdom", currency: "GBP", defaultLocale: "en", enabled: true });
    await ctx.db.insert("countries", { tenantId, code: "ES", name: "Spain", currency: "EUR", defaultLocale: "es", enabled: false });
    await ctx.db.insert("countries", { tenantId, code: "FR", name: "France", currency: "EUR", defaultLocale: "fr", enabled: false });

    // --- Integrations (Admin "API keys" tab — placeholders, no real secrets) -
    const mkIntegration = (service: string, label: string, enabled: boolean) =>
      ctx.db.insert("integrations", { tenantId, service, label, enabled, mode: "test", updatedAt: t });
    await mkIntegration("lemonsqueezy", "Lemon Squeezy (Merchant of Record)", true);
    await mkIntegration("stripe", "Stripe", false);
    await mkIntegration("paypal", "PayPal", false);
    await mkIntegration("google_maps", "Google Maps & Places", true);
    await mkIntegration("resend", "Resend (email)", true);
    await mkIntegration("expo_push", "Expo Push Notifications", true);
    await mkIntegration("openai", "AI Assistant (LLM)", false);
    // Google and Apple sign-in credentials are deployment settings, not rows here
    // (docs/SIGN-IN.md): the sign-in components read them when the backend deploys.

    // A freshly seeded deployment references no files uploaded before the files
    // registry existed, so the daily orphan clean-up may run from the start.
    await ctx.db.insert("migrations", { name: "files.adoptExisting", completedAt: t, result: { adopted: 0 } });

    // --- Custom RBAC role example ----------------------------------------
    await ctx.db.insert("roles", { tenantId, key: "regional_manager", name: "Regional Manager", description: "Manages spots and regions for a market.", permissions: ["spots:manage", "regions:manage", "analytics:read_own"], isSystem: false });

    // --- Onboarding slides (customer) ------------------------------------
    const onboarding = [
      { title: "Lost your bags? Get back on your feet.", body: "Rent a ready-packed rescue kit from a spot near you — in minutes." },
      { title: "Pick your tier", body: "From Essentials to Luxury: clothes, footwear, hygiene and a bag to carry it all." },
      { title: "Pick up or get it delivered", body: "Grab it from a nearby spot, or track your agent live to your door." },
    ];
    for (let i = 0; i < onboarding.length; i++) {
      await ctx.db.insert("onboardingSlides", { tenantId, app: "customer", order: i, title: onboarding[i].title, body: onboarding[i].body, imageUrl: `https://picsum.photos/seed/onboard${i}/800/600`, ctaLabel: i === onboarding.length - 1 ? "Get started" : undefined, active: true });
    }

    // --- Guided tours (replayable, driver.js-style) ----------------------
    await ctx.db.insert("tours", {
      tenantId, app: "customer", key: "getting_started", title: "Getting started", description: "A quick tour of Travel Rescue.", repeatable: true, active: true, sortOrder: 0,
      steps: [
        { target: "home-search", title: "Find a spot", body: "Search a city or use your location to find nearby rescue-kit spots.", placement: "bottom", order: 0, route: "/home" },
        { target: "home-map", title: "Explore the map", body: "Tap a marker to preview a spot, its rating and price.", placement: "top", order: 1, route: "/home" },
        { target: "tier-cards", title: "Choose your kit", body: "Pick the tier that matches your need and budget.", placement: "top", order: 2, route: "/book" },
      ],
    });
    await ctx.db.insert("tours", {
      tenantId, app: "customer", key: "booking_walkthrough", title: "How booking works", description: "From dates to confirmation.", repeatable: true, active: true, sortOrder: 1,
      steps: [
        { target: "date-range", title: "Pick your dates", body: "Choose when you need the kit and when you'll return it.", placement: "bottom", order: 0, route: "/book" },
        { target: "fulfilment", title: "Pickup or delivery", body: "Collect from a spot or have it delivered to you.", placement: "top", order: 1, route: "/book" },
        { target: "reserve-cta", title: "Reserve", body: "Review the price breakdown and confirm. That's it!", placement: "top", order: 2, route: "/book" },
      ],
    });

    // --- Partner app onboarding + guided tour ----------------------------
    const partnerOnboarding = [
      { title: "Welcome, agent", body: "Accept nearby jobs and get rescue kits to travellers in minutes." },
      { title: "Scan to hand over", body: "Scan the kit QR at pickup and return so everything stays tracked." },
      { title: "Navigate & earn", body: "Open Google Maps or Waze to navigate, and watch your earnings per job." },
    ];
    for (let i = 0; i < partnerOnboarding.length; i++) {
      await ctx.db.insert("onboardingSlides", {
        tenantId, app: "partner", order: i, title: partnerOnboarding[i].title, body: partnerOnboarding[i].body,
        imageUrl: `https://picsum.photos/seed/partner-onboard${i}/800/600`,
        ctaLabel: i === partnerOnboarding.length - 1 ? "Start" : undefined, active: true,
      });
    }
    await ctx.db.insert("tours", {
      tenantId, app: "partner", key: "agent_basics", title: "Agent basics", description: "How to fulfil a job.", repeatable: true, active: true, sortOrder: 0,
      steps: [
        { target: "queue", title: "Your queue", body: "New and active jobs appear here, nearest first.", placement: "bottom", order: 0, route: "/queue" },
        { target: "accept", title: "Accept a job", body: "Open a job to see the customer, kit and destination, then accept.", placement: "top", order: 1, route: "/queue" },
        { target: "handover", title: "Hand over & return", body: "Scan the QR to mark pickup, then complete the return to release the deposit.", placement: "top", order: 2, route: "/queue" },
      ],
    });

    // --- Servicer + Driver app onboarding + tours -------------------------
    const mkOnboarding = async (app: "servicer" | "driver", slides: { title: string; body: string }[]) => {
      for (let i = 0; i < slides.length; i++) {
        await ctx.db.insert("onboardingSlides", {
          tenantId, app, order: i, title: slides[i].title, body: slides[i].body,
          imageUrl: `https://picsum.photos/seed/${app}-onboard${i}/800/600`,
          ctaLabel: i === slides.length - 1 ? "Start" : undefined, active: true,
        });
      }
    };
    await mkOnboarding("servicer", [
      { title: "Welcome to servicing", body: "Inspect returned kits and keep quality high for the next traveller." },
      { title: "Pass, recycle or return", body: "Launder & re-bag good kits; recycle worn ones or send them back to brands." },
      { title: "Earn per job", body: "Every completed service job pays your servicer fee automatically." },
    ]);
    await mkOnboarding("driver", [
      { title: "Drive & earn", body: "Collect sealed rescue kits and deliver them to travellers in minutes." },
      { title: "Navigate your way", body: "Open Google Maps or Waze and broadcast your live location en route." },
      { title: "Per-leg payouts", body: "Get paid for every delivery and pickup leg you complete." },
    ]);
    await ctx.db.insert("tours", {
      tenantId, app: "servicer", key: "servicer_basics", title: "Servicing basics", description: "From inspection to payout.", repeatable: true, active: true, sortOrder: 0,
      steps: [
        { target: "queue", title: "Your queue", body: "Returned kits awaiting servicing appear here.", order: 0, route: "/queue" },
        { target: "inspect", title: "Inspect", body: "Open a job, check quality and choose an outcome.", order: 1, route: "/queue" },
        { target: "complete", title: "Complete", body: "Completing the job pays your servicer fee.", order: 2, route: "/queue" },
      ],
    });
    await ctx.db.insert("tours", {
      tenantId, app: "driver", key: "driver_basics", title: "Driver basics", description: "Accept, deliver, earn.", repeatable: true, active: true, sortOrder: 0,
      steps: [
        { target: "queue", title: "Available legs", body: "Delivery and pickup legs near you, nearest first.", order: 0, route: "/queue" },
        { target: "navigate", title: "Navigate", body: "Open Maps or Waze and broadcast your live location.", order: 1, route: "/queue" },
        { target: "complete", title: "Complete the leg", body: "Mark delivered/collected to get paid.", order: 2, route: "/queue" },
      ],
    });

    // --- Discount code + referral ----------------------------------------
    await ctx.db.insert("discountCodes", { tenantId, code: "TRAVEL10", kind: "percent", value: 10, provider: "lemonsqueezy", maxRedemptions: 1000, redeemedCount: 42, active: true });
    await ctx.db.insert("referrals", { tenantId, referrerUserId: customerId, code: "REBOUND-CUSTOMER", rewardMinor: 500, currency: "EUR", status: "credited", provider: "lemonsqueezy", createdAt: t - 3 * DAY });
    // Extra monetisation data for the Admin "Monetization" tab (LS capabilities).
    await ctx.db.insert("discountCodes", { tenantId, code: "WELCOME15", kind: "percent", value: 15, provider: "lemonsqueezy", maxRedemptions: 500, redeemedCount: 118, active: true });
    await ctx.db.insert("discountCodes", { tenantId, code: "SUMMER5", kind: "fixed", value: 500, currency: "EUR", provider: "lemonsqueezy", maxRedemptions: 300, redeemedCount: 64, active: true });
    await ctx.db.insert("referrals", { tenantId, referrerUserId: customerId, refereeUserId: agentId, code: "REBOUND-CUSTOMER", rewardMinor: 500, currency: "EUR", status: "pending", provider: "lemonsqueezy", createdAt: t - DAY });
    await ctx.db.insert("subscriptions", { tenantId, userId: customerId, provider: "lemonsqueezy", plan: "Travel Rescue+ Monthly", status: "active", currentPeriodEnd: t + 20 * DAY, createdAt: t - 10 * DAY });
    await ctx.db.insert("subscriptions", { tenantId, userId: spotOwnerId, provider: "lemonsqueezy", plan: "Spot Partner Pro", status: "trialing", currentPeriodEnd: t + 5 * DAY, createdAt: t - 2 * DAY });

    // --- Revision v2 seed (R7): nodes, trusted hub, SKUs, component pricing, ---
    // --- brand drop, protection plan, feature config, pre-sealed stock kits.  ---
    const v2Spots = await ctx.db.query("spots").withIndex("by_tenant", (q) => q.eq("tenantId", tenantId)).collect();
    for (const s of v2Spots) {
      await ctx.db.insert("nodes", {
        tenantId, serviceRegionId: s.serviceRegionId, ownerUserId: s.ownerUserId, name: s.name,
        type: spotTypeToNodeType(s.type), trustTier: "sealed_only", roles: rolesForMigratedSpot(s.type) as NodeRole[],
        description: s.description, photoUrls: s.photoUrls, geo: s.geo, geohash: s.geohash, placeId: s.placeId,
        addressFormatted: s.addressFormatted, hours: s.hours, status: s.status, capacityBySku: {},
        lockerConfig: s.type === "locker" ? { bays: 12, accessType: "code" } : undefined,
        ratingAvg: s.ratingAvg, ratingCount: s.ratingCount, badges: s.badges, discountPct: s.discountPct,
        priceFromMinor: s.priceFromMinor, partnerStripeAccountId: s.stripeAccountId,
        isPlatformOwned: s.type === "operated", legacySpotId: s._id,
      });
    }
    const hubNodeId = await ctx.db.insert("nodes", {
      tenantId, serviceRegionId: lisbonId, name: "Lisbon Rescue Hub", type: "warehouse", trustTier: "trusted",
      roles: ["assembly_hub", "qc_hub", "concierge"], geo: lisbon, geohash: encodeGeohash(lisbon.lat, lisbon.lng),
      addressFormatted: "Operations Hub · Lisbon", hours: { open24h: true, days: [] }, status: "active",
      ratingAvg: 5, ratingCount: 0, badges: [], priceFromMinor: 1900, isPlatformOwned: true,
    });

    const v2Tiers = await ctx.db.query("tiers").withIndex("by_tenant", (q) => q.eq("tenantId", tenantId)).collect();
    // Per-tier component price book (bag/clothing/footwear). Tiers 1–3 use the
    // shared default book; the level-4 Luxury tier scales the level-3 numbers up
    // ~1.5× so the richer kit carries a richer per-component daily/buyout/deposit.
    type CompPrice = { dailyMinor: number; buyoutMinor: number; depositMinor: number; replacementMinor: number };
    const scaleCompPrice = (p: CompPrice, factor: number): CompPrice => ({
      dailyMinor: Math.round(p.dailyMinor * factor),
      buyoutMinor: Math.round(p.buyoutMinor * factor),
      depositMinor: Math.round(p.depositMinor * factor),
      replacementMinor: Math.round(p.replacementMinor * factor),
    });
    const componentPricingForLevel = (level: number, comp: "bag" | "clothing" | "footwear"): CompPrice =>
      level >= 4 ? scaleCompPrice(DEFAULT_COMPONENT_PRICING[comp], 1.5) : DEFAULT_COMPONENT_PRICING[comp];
    for (const tier of v2Tiers) {
      for (const comp of ["bag", "clothing", "footwear"] as const) {
        const p = componentPricingForLevel(tier.level, comp);
        await ctx.db.insert("componentPricing", { tenantId, tierId: tier._id, componentType: comp, dailyMinor: p.dailyMinor, buyoutMinor: p.buyoutMinor, depositMinor: p.depositMinor, replacementMinor: p.replacementMinor });
      }
      for (const size of ["S", "M", "L"] as const) {
        await ctx.db.insert("kitSkus", { tenantId, tierId: tier._id, sizeCode: size, variantKey: "default", displayName: `${tier.name} · ${size}`, componentRefs: {}, consumableItemIds: [], sealable: true, active: true, sortOrder: 0 });
      }
    }

    for (const dropName of ["Sticker pack", "Enamel pin", "Reusable bottle", "Snack sample"]) {
      await ctx.db.insert("brandDropItems", { tenantId, brandId: nua, name: dropName, isSample: dropName.toLowerCase().includes("sample"), costToPlatformMinor: 0, active: true });
    }
    await ctx.db.insert("protectionPlans", { tenantId, name: "Kit Protection", feeMinor: 200, coverageCapMinor: 1_000_000, isInsurance: false, terms: "Discretionary guarantee — not insurance.", active: true });
    await ctx.db.patch(tenantId, { featureConfig: resolveFeatureConfig({ deploymentShape: "A_owned_hub", fulfilmentModes: ["order_ahead", "instant", "concierge"], conciergeEnabled: true }) });

    // a few pre-sealed stock units staged at a sealed dispense node (instant-mode demo)
    const v2Nodes = await ctx.db.query("nodes").withIndex("by_tenant", (q) => q.eq("tenantId", tenantId)).collect();
    const dispenseNode = v2Nodes.find((n) => n.trustTier === "sealed_only" && n.roles.includes("dispense_point"));
    const v2Tier1 = v2Tiers[0];
    const seedSku = v2Tier1 ? await ctx.db.query("kitSkus").withIndex("by_tier", (q) => q.eq("tierId", v2Tier1._id)).first() : null;
    let firstSeedKitId: Id<"physicalKits"> | null = null;
    if (dispenseNode && v2Tier1) {
      for (let i = 0; i < 3; i++) {
        const kid = await ctx.db.insert("physicalKits", {
          tenantId, tierId: v2Tier1._id, skuId: seedSku?._id ?? undefined, currentNodeId: dispenseNode._id,
          qrCode: `KIT-SEED-${i}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`, state: "sealed_staged",
          outboundSeal: { number: `SEED-SEAL-${i}`, appliedAt: t }, manifestSnapshot: [{ name: `${v2Tier1.name} kit` }],
        });
        if (i === 0) firstSeedKitId = kid;
      }
    }

    // A v2 reservation already staged at the dispense node — gives the partner app's
    // node-operator station a real "to hand over" item to demo (instant fulfilment).
    if (dispenseNode && firstSeedKitId && v2Tier1) {
      const stagedResId = await ctx.db.insert("reservations", {
        tenantId, userId: customerId, tierId: v2Tier1._id, serviceRegionId: lisbonId,
        fulfillmentMode: "spot_pickup", startAt: t, endAt: t + 3 * DAY, variationSelections: [],
        quantity: 1, rentalMinor: 2400, depositMinor: 6000, waiverMinor: 0, discountMinor: 0, creditAppliedMinor: 0,
        totalMinor: 4500, currency: "EUR", status: "staged", physicalKitId: firstSeedKitId,
        qrCode: "RBND-STAGED", paymentIntentId: "pi_demo_staged",
        fulfilmentModeV2: "instant", skuId: seedSku?._id ?? undefined, dispenseNodeId: dispenseNode._id,
        timeline: buildTimeline(["confirmed", "staged"], t - DAY), createdAt: t - DAY,
      });
      await ctx.db.patch(firstSeedKitId, { assignedReservationId: stagedResId });
    }

    // Home the demo node-staff so the partner app resolves their station + role caps:
    // the agent at a sealed dispense/return point (never opens); the spot owner at the
    // trusted hub (assemble / QC). Capabilities must match the node role + trust tier.
    const agentDoc = await ctx.db.get(agentId);
    if (dispenseNode && agentDoc?.providerProfile) {
      await ctx.db.patch(agentId, {
        providerProfile: { ...agentDoc.providerProfile, capabilities: [...agentDoc.providerProfile.capabilities, "dispenser", "receiver"], homeNodeId: dispenseNode._id },
      });
    }
    const ownerDoc = await ctx.db.get(spotOwnerId);
    if (ownerDoc?.providerProfile) {
      await ctx.db.patch(spotOwnerId, {
        providerProfile: { ...ownerDoc.providerProfile, capabilities: [...ownerDoc.providerProfile.capabilities, "assembler", "qc_inspector"], homeNodeId: hubNodeId },
      });
    }
    // The servicer is the v2 QC inspector — home them at the trusted QC hub.
    const servicerDoc = await ctx.db.get(servicerId);
    if (servicerDoc?.providerProfile) {
      await ctx.db.patch(servicerId, {
        providerProfile: { ...servicerDoc.providerProfile, capabilities: [...servicerDoc.providerProfile.capabilities, "qc_inspector"], homeNodeId: hubNodeId },
      });
    }

    // A sealed return already received at the trusted hub — powers the servicer QC
    // queue + the admin custody audit with a short seal-evidence trail.
    if (v2Tier1) {
      const qcKitId = await ctx.db.insert("physicalKits", {
        tenantId, tierId: v2Tier1._id, skuId: seedSku?._id ?? undefined, currentNodeId: hubNodeId,
        qrCode: `KIT-QC-${Math.random().toString(36).slice(2, 6).toUpperCase()}`, state: "received_sealed",
        outboundSeal: { number: "SEED-OUT-9", appliedAt: t - 4 * DAY },
        returnSeal: { number: "SEED-RET-9", appliedByCustomer: true, appliedAt: t - DAY },
        manifestSnapshot: [{ name: `${v2Tier1.name} kit` }],
      });
      const qcResId = await ctx.db.insert("reservations", {
        tenantId, userId: customerId, tierId: v2Tier1._id, serviceRegionId: lisbonId,
        fulfillmentMode: "spot_pickup", startAt: t - 4 * DAY, endAt: t - DAY, variationSelections: [],
        quantity: 1, rentalMinor: 2400, depositMinor: 6000, waiverMinor: 0, discountMinor: 0, creditAppliedMinor: 0,
        totalMinor: 4500, currency: "EUR", status: "returned_sealed", physicalKitId: qcKitId,
        qrCode: "RBND-QC", paymentIntentId: "pi_demo_qc", fulfilmentModeV2: "order_ahead",
        skuId: seedSku?._id ?? undefined, returnNodeId: hubNodeId, returnCustodyOk: true,
        timeline: buildTimeline(["confirmed", "assigned_kit", "staged", "dispensed", "active", "return_initiated", "returned_sealed"], t - 4 * DAY),
        createdAt: t - 4 * DAY,
      });
      await ctx.db.patch(qcKitId, { assignedReservationId: qcResId });
      const ev = (hop: string, nodeId: Id<"nodes"> | undefined, seal: string, offsetDays: number) =>
        ctx.db.insert("custodyEvents", {
          tenantId, physicalKitId: qcKitId, reservationId: qcResId, hop: hop as never, nodeId,
          sealNumberSeen: seal, sealIntegrity: "ok", photoIds: [], createdAt: t - offsetDays * DAY,
        });
      await ev("hub_sealed", hubNodeId, "SEED-OUT-9", 4);
      if (dispenseNode) await ev("dispensed", dispenseNode._id, "SEED-OUT-9", 3.5);
      await ev("customer_resealed", undefined, "SEED-RET-9", 1.2);
      await ev("received_at_node", hubNodeId, "SEED-RET-9", 1);
    }

    // What was loaded, counted from the tables (so the numbers cannot drift from the data).
    const loaded = async (table: "users" | "reservations" | "physicalKits" | "serviceJobs" | "integrations" | "tours" | "discountCodes" | "countries") =>
      (await ctx.db.query(table).collect()).length;
    const seededUsers = await ctx.db.query("users").withIndex("by_tenant", (q) => q.eq("tenantId", tenantId)).collect();
    const seededSpots = await ctx.db.query("spots").withIndex("by_tenant", (q) => q.eq("tenantId", tenantId)).collect();
    return {
      tenantId,
      regions: { lisbon: lisbonId, london: londonId },
      counts: {
        tiers: tierIds.length,
        spots: seededSpots.length,
        spotsLisbon: seededSpots.filter((s) => s.serviceRegionId === lisbonId).length,
        spotsLondon: seededSpots.filter((s) => s.serviceRegionId === londonId).length,
        users: seededUsers.length,
        providers: seededUsers.filter((u) => u.providerProfile !== undefined).length,
        reservations: await loaded("reservations"),
        physicalKits: await loaded("physicalKits"),
        serviceJobs: await loaded("serviceJobs"),
        countries: await loaded("countries"),
        integrations: await loaded("integrations"),
        tours: await loaded("tours"),
        onboardingSlides: onboarding.length,
        discountCodes: await loaded("discountCodes"),
      },
    };
  },
});
