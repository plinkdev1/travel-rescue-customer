import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * Travel Rescue — canonical Convex schema (PRD §6).
 *
 * Conventions (PRD §4.1 / §6):
 * - Money is stored as integer **minor units** (cents) in fields suffixed
 *   `Minor`, always paired with an explicit `currency` where it can vary.
 * - Geo is `{ lat, lng }` plus a coarse `geohash` string for nearby queries.
 * - Timestamps are `number` (epoch ms). Convex also provides `_creationTime`.
 * - Every field used in a `withIndex` lookup has a matching index.
 * - The model is multi-tenant + vertical-configurable from day one: variability
 *   is gated behind `tenants.featureFlags` / `fulfillmentModes` / `verticalConfig`
 *   rather than over-abstracting the concrete rescue domain.
 */

// ---------------------------------------------------------------------------
// Reusable value validators
// ---------------------------------------------------------------------------

const geo = v.object({ lat: v.number(), lng: v.number() });

const money = (currencyRequired = false) =>
  currencyRequired
    ? { amountMinor: v.number(), currency: v.string() }
    : { amountMinor: v.number(), currency: v.optional(v.string()) };

const weeklyHours = v.object({
  open24h: v.boolean(),
  // 0 = Monday … 6 = Sunday. Each entry may be closed or carry open/close "HH:mm".
  days: v.array(
    v.object({
      day: v.number(),
      closed: v.optional(v.boolean()),
      open: v.optional(v.string()),
      close: v.optional(v.string()),
    }),
  ),
});

// Canonical reservation lifecycle (PRD §6.3). Kept as a literal union so the
// pure state machine in lib/reservationStateMachine.ts is the single source of
// truth for *transitions*, while the schema enforces the set of valid values.
export const reservationStatusValidator = v.union(
  v.literal("pending_payment"),
  v.literal("confirmed"),
  // v2 sealed-custody lifecycle (Addendum 1 §4.1)
  v.literal("assigned_kit"),
  v.literal("staged"),
  v.literal("dispensed"),
  // legacy delivery-leg states (back-compat — kept until apps fully adopt v2)
  v.literal("dispatched"),
  v.literal("picked_up"),
  v.literal("active"),
  v.literal("return_initiated"),
  v.literal("returned_sealed"),
  v.literal("qc"),
  v.literal("returned"),
  v.literal("completed"),
  v.literal("cancelled"),
  v.literal("disputed"),
);

const fulfillmentMode = v.union(
  v.literal("spot_pickup"),
  v.literal("delivery"),
  v.literal("locker"),
);

// v2 fulfilment axis (Addendum 1 §2): how/when the kit is sealed. Combined with an
// `isDelivery` flag. Plus the per-component rent/keep choice for modular pricing.
const fulfilmentModeV2 = v.union(v.literal("order_ahead"), v.literal("instant"), v.literal("concierge"));
const componentChoice = v.union(v.literal("rent"), v.literal("keep"));
const componentTypeLit = v.union(v.literal("bag"), v.literal("clothing"), v.literal("footwear"));

export const userRole = v.union(
  // Platform staff: operates the whole deployment (every tenant). Granted only from
  // the command line (`bootstrap:invitePlatformStaff`), never from an app.
  v.literal("platform_admin"),
  v.literal("owner"), // tenant/client owner — superadmin (invites all staff)
  v.literal("customer"),
  v.literal("admin"),
  v.literal("merchant"),
  v.literal("spot_owner"),
  v.literal("agent"),
  v.literal("driver"), // ride-hailing-style delivery/pickup of kits (E10)
  v.literal("servicer"), // laundry / repair / recycle of returned kits (E10)
  v.literal("host"), // renting-spot host partner — rents to walk-ins (F)
);

// Configurable fee rule: basis points of rental, or a fixed minor-unit amount.
const feeRule = v.object({
  kind: v.union(v.literal("bps"), v.literal("fixed")),
  value: v.number(),
});

// Tenant-editable multi-party payout schedule (Admin "Fees & payouts" tab — E11).
const feeConfig = v.object({
  platformCommissionBps: v.number(),
  handlerFee: feeRule, // dispenses the sealed bag
  returnerFee: feeRule, // takes in the used bag (different city/partner)
  deliveryFee: feeRule, // driver delivers to customer
  pickupFee: feeRule, // driver collects the return
  storageFeePerDay: feeRule, // partner holding inventory
  servicerFee: feeRule, // per completed service job
  brandShareBps: v.number(), // sponsored-item revenue share
  // Driver gig economics (full model, E11) — additive/optional; absent ⇒ flat legacy pay.
  perKmMinor: v.optional(v.number()), // distance pay per km on driver legs
  minDeliveryMinor: v.optional(v.number()), // minimum guaranteed earning per leg
  urgencyPremiumBps: v.optional(v.number()), // surge premium on delivery legs (rescue urgency)
  customerDeliveryFee: v.optional(feeRule), // what the CUSTOMER pays for delivery (funds the driver)
});

// Provider taxonomy (partner / driver / servicer signup — E10). One record per
// provider; capabilities gate which fees they can earn.
export const providerProfile = v.object({
  // "host" = a short-stay / renting-spot host whose place doubles as a rescue
  // point — can rent a kit to a walk-in traveller who has lost their phone (F).
  type: v.union(v.literal("spot"), v.literal("agent"), v.literal("driver"), v.literal("servicer"), v.literal("host")),
  capabilities: v.array(
    v.union(
      // legacy (E10) capabilities — kept for back-compat
      v.literal("handover"),
      v.literal("intake"),
      v.literal("delivery"),
      v.literal("pickup"),
      v.literal("storage"),
      // v2 node-staff capabilities (Addendum 1 §1.4) — must match the node's role + trust tier
      v.literal("assembler"),
      v.literal("qc_inspector"),
      v.literal("dispenser"),
      v.literal("receiver"),
      v.literal("courier"),
      v.literal("concierge"),
    ),
  ),
  // What the operator has approved this provider to do. A provider may switch
  // their own capabilities on and off, but only within this set (absent ⇒ the
  // capabilities they had when the rule was introduced).
  approvedCapabilities: v.optional(v.array(v.string())),
  serviceTypes: v.optional(
    v.array(v.union(v.literal("laundry"), v.literal("repair"), v.literal("replace"), v.literal("recycle"))),
  ),
  vehicle: v.optional(v.string()),
  // v2: the trusted/sealed node this staff member operates at (their capabilities
  // must be compatible with the node's role + trust tier).
  homeNodeId: v.optional(v.id("nodes")),
  payoutAccountId: v.optional(v.string()),
  // The average is derived from the stored sum (ratingSum / ratingCount); it is
  // kept only so lists can sort on it. See reviews.ts.
  ratingAvg: v.number(),
  ratingCount: v.number(),
  ratingSum: v.optional(v.number()),
  status: v.union(v.literal("active"), v.literal("pending"), v.literal("paused")),
  // Set when the operator paused this provider (a suspension): they cannot
  // resume by themself. Absent when the provider paused themself (off duty).
  pausedByOperator: v.optional(v.boolean()),
});

// Exactly one is active per tenant (mutual exclusion). Lemon Squeezy = MoR.
const paymentProvider = v.union(
  v.literal("lemonsqueezy"),
  v.literal("stripe"),
  v.literal("paypal"),
);

const appSurface = v.union(
  v.literal("customer"),
  v.literal("partner"),
  v.literal("admin"),
  v.literal("servicer"),
  v.literal("driver"),
);

// v2 node & trust model (Addendum 1 §1). Every physical location is a `node` with
// a trust tier and one or more roles. Only `trusted` nodes may OPEN kit contents
// (assemble/seal/inspect/launder); `sealed_only` nodes (3rd-party spots + lockers)
// handle sealed units only and never open. See lib/nodes.ts for the rules.
const trustTier = v.union(v.literal("trusted"), v.literal("sealed_only"));
const nodeRole = v.union(
  v.literal("assembly_hub"), // assemble + outbound seal (trusted only)
  v.literal("qc_hub"), // open returns + inspect + launder + repack + reseal (trusted only)
  v.literal("dispense_point"), // hand over sealed kits (any tier)
  v.literal("return_point"), // receive sealed returns (any tier)
  v.literal("locker"), // self-service sealed dispense/return (sealed_only)
  v.literal("concierge"), // staffed show-and-seal (trusted only)
);
const nodeType = v.union(
  v.literal("cafe"),
  v.literal("shop"),
  v.literal("hotel"),
  v.literal("locker"),
  v.literal("warehouse"),
  v.literal("operated"),
  v.literal("host"),
);

export default defineSchema({
  // -------------------------------------------------------------------------
  // Tenancy, identity & addresses
  // -------------------------------------------------------------------------

  /** A brand / white-label instance. Standalone = Travel Rescue; whitelabel = re-skinned per partner. */
  tenants: defineTable({
    name: v.string(),
    slug: v.string(),
    brandMode: v.union(v.literal("standalone"), v.literal("whitelabel")),
    // Complete white-label theming — colour tokens, type, button shape, and brand
    // assets (logo/icon/splash/favicon). Consumed by all three apps so a client
    // can fork + rebrand fast without touching code.
    theme: v.optional(
      v.object({
        tokens: v.optional(v.record(v.string(), v.string())),
        typography: v.optional(
          v.object({
            fontFamily: v.optional(v.string()),
            headingFontFamily: v.optional(v.string()),
          }),
        ),
        buttonStyle: v.optional(
          v.union(v.literal("pill"), v.literal("rounded"), v.literal("square")),
        ),
        logos: v.optional(
          v.object({
            wordmarkUrl: v.optional(v.string()),
            iconUrl: v.optional(v.string()),
            splashLogoUrl: v.optional(v.string()),
            faviconUrl: v.optional(v.string()),
            wordmarkStorageId: v.optional(v.id("_storage")),
            iconStorageId: v.optional(v.id("_storage")),
            splashLogoStorageId: v.optional(v.id("_storage")),
          }),
        ),
      }),
    ),
    defaultLocale: v.string(),
    supportedLocales: v.array(v.string()),
    defaultCurrency: v.string(),
    featureFlags: v.record(v.string(), v.boolean()),
    fulfillmentModes: v.array(fulfillmentMode),
    // Free-form, forward-compatible description of catalogue semantics per vertical.
    verticalConfig: v.optional(v.record(v.string(), v.any())),
    // v2 deployment config (Addendum 1 §7) — the per-tenant switches that let the same
    // code serve owned-hub / partner-hub / pure-sealed-locker deployments + gate features.
    featureConfig: v.optional(
      v.object({
        deploymentShape: v.union(v.literal("A_owned_hub"), v.literal("B_partner_hub"), v.literal("C_central_sealed")),
        trustedHubOwnership: v.union(v.literal("platform"), v.literal("partner"), v.literal("mixed")),
        fulfilmentModes: v.array(fulfilmentModeV2),
        lockersEnabled: v.boolean(),
        conciergeEnabled: v.boolean(),
        deliveryEnabled: v.boolean(),
        protectionEnabled: v.boolean(),
        protectionIsInsurance: v.boolean(), // false by invariant
        brandDropEnabled: v.boolean(),
        ugcEngineEnabled: v.boolean(),
        componentKeepEnabled: v.boolean(),
        sizingModel: v.union(v.literal("tiered_sizes"), v.literal("generous_unisex")),
      }),
    ),
    // Exactly one active payment processor (mutual exclusion); LS = Merchant of Record.
    // See lib/payments.ts — validated by assertSinglePaymentProvider.
    paymentConfig: v.object({
      activeProvider: paymentProvider,
      merchantOfRecord: v.boolean(),
      subscriptionsEnabled: v.boolean(),
      discountCodesEnabled: v.boolean(),
      referralsEnabled: v.boolean(),
      fraudPreventionEnabled: v.boolean(),
    }),
    // ISO country codes this tenant operates in (Admin toggles on/off by demand).
    enabledCountries: v.array(v.string()),
    // Multi-party payout schedule (E11). Optional for back-compat; engine defaults apply.
    feeConfig: v.optional(feeConfig),
    status: v.union(v.literal("active"), v.literal("paused")),
  }).index("by_slug", ["slug"]),

  /** End customers and staff. Roles drive capabilities; one record can hold several. */
  users: defineTable({
    tenantId: v.id("tenants"),
    roles: v.array(userRole),
    // Tenant-defined custom role keys (resolved against the `roles` table) — E4.
    customRoleKeys: v.optional(v.array(v.string())),
    // Provider details when this user is a spot/agent/driver/servicer (E10).
    providerProfile: v.optional(providerProfile),
    name: v.optional(v.string()),
    email: v.optional(v.string()),
    emailVerified: v.boolean(),
    phone: v.optional(v.string()),
    phoneVerified: v.boolean(),
    authProviders: v.array(v.string()),
    avatarStorageId: v.optional(v.id("_storage")),
    locale: v.string(),
    marketingOptIn: v.boolean(),
    referralCode: v.string(),
    referredBy: v.optional(v.id("users")),
    walletCreditMinor: v.number(),
    pushTokens: v.array(v.string()),
    defaultPaymentMethodId: v.optional(v.string()),
    stripeCustomerId: v.optional(v.string()),
    // Picture URL from a social sign-in; an uploaded avatar (`avatarStorageId`) wins.
    avatarUrl: v.optional(v.string()),
    isDemo: v.optional(v.boolean()),
    // An account whose owner has not yet proven an e-mail address: created when
    // someone starts signing up, cleared at their first sign-in, and deleted by a
    // daily job if they never finish (crons.ts). It holds nothing and can do nothing.
    unverifiedSince: v.optional(v.number()),
    // A guest record a host created for a walk-in traveller with no phone (host.ts).
    // It has no credentials and can never be signed in to.
    isWalkIn: v.optional(v.boolean()),
    // Set by an administrator (users.manage). A disabled account cannot sign in and
    // every function refuses it; its sessions are ended when it is disabled.
    disabledAt: v.optional(v.number()),
    disabledReason: v.optional(v.string()),
    disabledByUserId: v.optional(v.id("users")),
    lastSignInAt: v.optional(v.number()),
    // Set by the daily sweep once the sessions of a dormant account have been
    // deleted; cleared at the next sign-in (maintenance.ts).
    sessionsPurgedAt: v.optional(v.number()),
    // Set when the account is erased via privacy.deleteMyAccount (GDPR). The row is
    // kept as an anonymised tombstone so financial reservations/payments stay intact.
    deletedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_email", ["email"])
    .index("by_tenant_email", ["tenantId", "email"])
    .index("by_tenant_demo", ["tenantId", "isDemo"])
    .index("by_unverified", ["unverifiedSince"])
    .index("by_session_purge", ["sessionsPurgedAt", "lastSignInAt"])
    .index("by_referralCode", ["referralCode"]),

  /** Saved addresses (Google Places backed). */
  addresses: defineTable({
    userId: v.id("users"),
    label: v.string(),
    formatted: v.string(),
    placeId: v.optional(v.string()),
    geo,
    components: v.optional(v.record(v.string(), v.string())),
    isDefault: v.boolean(),
  }).index("by_user", ["userId"]),

  // -------------------------------------------------------------------------
  // Supply: regions & spots
  // -------------------------------------------------------------------------

  /** Operational cities/zones (Lisbon, London…). Admin-creatable on demand. */
  serviceRegions: defineTable({
    tenantId: v.id("tenants"),
    name: v.string(),
    cityName: v.optional(v.string()),
    country: v.string(), // ISO 3166-1 alpha-2
    currency: v.string(),
    centerGeo: geo,
    bounds: v.object({ ne: geo, sw: geo }),
    // Optional polygonal geofence (ordered ring of points) for precise coverage.
    geofence: v.optional(v.array(geo)),
    locales: v.array(v.string()),
    active: v.boolean(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_tenant_active", ["tenantId", "active"]),

  /** Dispensing/return points (café/shop/hotel/locker/operated) — the marketplace supply. */
  spots: defineTable({
    tenantId: v.id("tenants"),
    serviceRegionId: v.id("serviceRegions"),
    ownerUserId: v.optional(v.id("users")),
    name: v.string(),
    type: v.union(
      v.literal("cafe"),
      v.literal("shop"),
      v.literal("hotel"),
      v.literal("locker"),
      v.literal("operated"),
      v.literal("host"), // a renting-spot host's place (short-stay host partner) — F
    ),
    description: v.optional(v.string()),
    photos: v.array(v.id("_storage")),
    photoUrls: v.optional(v.array(v.string())), // seed/demo placeholder imagery
    geo,
    geohash: v.string(),
    placeId: v.optional(v.string()),
    addressFormatted: v.string(),
    hours: weeklyHours,
    status: v.union(v.literal("active"), v.literal("paused"), v.literal("pending")),
    onlineBookingRequired: v.boolean(),
    // Kits physically on hand, by tier.
    capacity: v.array(v.object({ tierId: v.id("tiers"), available: v.number() })),
    ratingAvg: v.number(),
    ratingCount: v.number(),
    ratingSum: v.optional(v.number()), // source of truth for ratingAvg (reviews.ts)
    badges: v.array(
      v.union(v.literal("travellers_choice"), v.literal("new"), v.literal("eco")),
    ),
    discountPct: v.optional(v.number()),
    priceFromMinor: v.number(),
    walkMinutesCache: v.optional(v.number()),
    stripeAccountId: v.optional(v.string()),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_tenant_status", ["tenantId", "status"])
    .index("by_region", ["serviceRegionId"])
    .index("by_region_status", ["serviceRegionId", "status"])
    .index("by_geohash", ["geohash"])
    .index("by_tenant_geohash", ["tenantId", "geohash"])
    .index("by_owner", ["ownerUserId"]),

  /**
   * Nodes (Addendum 1 §1) — the v2 supply model that supersedes `spots`. Every
   * physical location is a node with a `trustTier` + `roles[]`. Legacy `spots`
   * are migrated 1:1 (see nodes.migrateFromSpots) as `sealed_only`
   * dispense/return points; `spots` stays readable until the apps adopt nodes.
   */
  nodes: defineTable({
    tenantId: v.id("tenants"),
    serviceRegionId: v.id("serviceRegions"),
    ownerUserId: v.optional(v.id("users")),
    name: v.string(),
    type: nodeType,
    trustTier,
    roles: v.array(nodeRole),
    description: v.optional(v.string()),
    photoUrls: v.optional(v.array(v.string())),
    geo,
    geohash: v.string(),
    placeId: v.optional(v.string()),
    addressFormatted: v.string(),
    hours: weeklyHours,
    status: v.union(v.literal("active"), v.literal("paused"), v.literal("pending")),
    // Sealed units on hand by SKU (kitSkus arrive in R2; keyed by skuId string).
    capacityBySku: v.optional(v.record(v.string(), v.number())),
    lockerConfig: v.optional(
      v.object({ bays: v.number(), accessType: v.union(v.literal("code"), v.literal("qr")) }),
    ),
    ratingAvg: v.number(),
    ratingCount: v.number(),
    badges: v.array(
      v.union(v.literal("travellers_choice"), v.literal("new"), v.literal("eco")),
    ),
    discountPct: v.optional(v.number()),
    priceFromMinor: v.number(),
    partnerStripeAccountId: v.optional(v.string()),
    isPlatformOwned: v.boolean(),
    // Back-reference to the legacy spot this node was migrated from (idempotent migration).
    legacySpotId: v.optional(v.id("spots")),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_tenant_status", ["tenantId", "status"])
    .index("by_region", ["serviceRegionId"])
    .index("by_region_status", ["serviceRegionId", "status"])
    .index("by_geohash", ["geohash"])
    .index("by_owner", ["ownerUserId"])
    .index("by_trustTier", ["tenantId", "trustTier"])
    .index("by_legacy_spot", ["legacySpotId"]),

  // -------------------------------------------------------------------------
  // Catalogue: tiers, items, brands
  // -------------------------------------------------------------------------

  /** Rescue bundle tiers (1–4). Configurable per tenant. */
  tiers: defineTable({
    tenantId: v.id("tenants"),
    level: v.number(), // 1..4
    name: v.string(), // Essentials / Comfort / Premium / Luxury
    summary: v.string(),
    heroPhotoUrl: v.optional(v.string()),
    heroPhotoStorageId: v.optional(v.id("_storage")),
    dailyPriceMinor: v.number(),
    depositMinor: v.number(),
    includedCategories: v.array(v.string()),
    sizes: v.optional(v.array(v.string())), // offered size codes (S|M|L|XL…) — v2
    brandPositioning: v.union(
      v.literal("basic"),
      v.literal("mid"),
      v.literal("premium"),
      v.literal("luxury"),
    ),
    active: v.boolean(),
    sortOrder: v.number(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_tenant_level", ["tenantId", "level"])
    .index("by_tenant_active", ["tenantId", "active"]),

  /** Catalogue of items that compose tiers (clothes, shoes, hygiene, bag…). */
  kitItems: defineTable({
    tenantId: v.id("tenants"),
    category: v.union(
      v.literal("bag"),
      v.literal("clothing"),
      v.literal("footwear"),
      v.literal("hygiene"),
      v.literal("accessory"),
      v.literal("consumable"),
    ),
    name: v.string(),
    description: v.optional(v.string()),
    photoUrl: v.optional(v.string()),
    photoStorageId: v.optional(v.id("_storage")),
    brandId: v.optional(v.id("brands")),
    isSponsored: v.boolean(),
    isConsumable: v.boolean(),
    // v2 modular components: which durable component this item is (if any), whether
    // it's returned (vs kept/consumed), and its size variations.
    isReturnable: v.optional(v.boolean()),
    componentType: v.optional(v.union(v.literal("bag"), v.literal("clothing"), v.literal("footwear"))),
    sizeVariations: v.optional(v.array(v.string())),
    variations: v.array(v.object({ type: v.string(), options: v.array(v.string()) })),
    replacementCostMinor: v.number(),
    active: v.boolean(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_tenant_category", ["tenantId", "category"])
    .index("by_brand", ["brandId"]),

  /** Join: which items (and default variations) make up a tier. */
  tierItems: defineTable({
    tierId: v.id("tiers"),
    kitItemId: v.id("kitItems"),
    quantity: v.number(),
    requiredVariationTypes: v.array(v.string()),
  })
    .index("by_tier", ["tierId"])
    .index("by_kitItem", ["kitItemId"]),

  /**
   * Kit SKUs (Addendum 1 §2/§3.2) — a sealable kit configuration = tier × size ×
   * variant. Pre-sealed `physicalKits` are instances of a SKU.
   */
  kitSkus: defineTable({
    tenantId: v.id("tenants"),
    tierId: v.id("tiers"),
    sizeCode: v.string(), // S|M|L|XL…
    variantKey: v.string(), // brand set / contents option
    displayName: v.string(),
    componentRefs: v.object({
      bagItemId: v.optional(v.id("kitItems")),
      clothingItemId: v.optional(v.id("kitItems")),
      footwearItemId: v.optional(v.id("kitItems")),
    }),
    consumableItemIds: v.array(v.id("kitItems")),
    brandSetId: v.optional(v.id("brands")), // brand-selectable variants (Tier 3+)
    brandDropItemIds: v.optional(v.array(v.id("brandDropItems"))), // free Brand Drop merch (R5)
    sealable: v.boolean(),
    active: v.boolean(),
    sortOrder: v.number(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_tier", ["tierId"])
    .index("by_tier_size", ["tierId", "sizeCode"]),

  /**
   * Per-component pricing (Addendum 1 §3.3) — each durable component (bag /
   * clothing / footwear) is independently rent-or-keep with a buyout ceiling.
   */
  componentPricing: defineTable({
    tenantId: v.id("tenants"),
    tierId: v.id("tiers"),
    componentType: v.union(v.literal("bag"), v.literal("clothing"), v.literal("footwear")),
    dailyMinor: v.number(),
    buyoutMinor: v.number(), // accrued daily ≥ buyout → auto-convert to "kept"
    depositMinor: v.number(), // refundable hold while rented
    replacementMinor: v.number(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_tier", ["tierId"])
    .index("by_tier_component", ["tierId", "componentType"]),

  /** Partner brands supplying/sponsoring items (Merchant persona). */
  brands: defineTable({
    tenantId: v.id("tenants"),
    name: v.string(),
    logoUrl: v.optional(v.string()),
    logoStorageId: v.optional(v.id("_storage")),
    ownerUserId: v.optional(v.id("users")),
    partnershipType: v.union(
      v.literal("paid_placement"),
      v.literal("free_supply_for_marketing"),
      v.literal("consignment"),
    ),
    tierLevelsAllowed: v.array(v.number()),
    contractTermsRef: v.optional(v.string()),
    payoutAccountId: v.optional(v.string()),
    status: v.union(v.literal("active"), v.literal("pending"), v.literal("paused")),
    analyticsOptIn: v.boolean(),
    ugcOptIn: v.optional(v.boolean()), // brand opts into the rescue-moment UGC engine (R5)
  })
    .index("by_tenant", ["tenantId"])
    .index("by_tenant_status", ["tenantId", "status"])
    .index("by_owner", ["ownerUserId"]),

  /** Optional paid add-ons & special / seasonal packages a tenant can sell on top
   *  of a rental (E-catalogue). Authored from Admin (catalogueAdmin.ts), surfaced
   *  to the customer (listAddOns), and attached to a reservation at booking. */
  addOns: defineTable({
    tenantId: v.id("tenants"),
    name: v.string(),
    description: v.optional(v.string()),
    kind: v.union(v.literal("addon"), v.literal("package"), v.literal("seasonal")),
    priceMinor: v.number(),
    depositMinor: v.optional(v.number()),
    currency: v.string(),
    imageUrl: v.optional(v.string()),
    tierLevels: v.optional(v.array(v.number())), // which tiers can attach this (empty/absent ⇒ all)
    availableFrom: v.optional(v.number()), // seasonal window start (epoch ms)
    availableUntil: v.optional(v.number()), // seasonal window end (epoch ms)
    brandId: v.optional(v.id("brands")), // partner brand behind the package
    isSponsored: v.optional(v.boolean()),
    active: v.boolean(),
    sortOrder: v.number(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_tenant_active", ["tenantId", "active"]),

  /** Free brand-supplied merch in the consumable layer — the Brand Drop (Addendum 1 §3.4). */
  brandDropItems: defineTable({
    tenantId: v.id("tenants"),
    brandId: v.optional(v.id("brands")),
    name: v.string(),
    photoUrl: v.optional(v.string()),
    isSample: v.boolean(),
    costToPlatformMinor: v.number(), // ≈ 0 — brand-funded for exposure/sampling
    active: v.boolean(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_brand", ["brandId"]),

  /** Individual trackable kit-bag inventory units (seal/custody lifecycle). */
  physicalKits: defineTable({
    tenantId: v.id("tenants"),
    tierId: v.id("tiers"),
    skuId: v.optional(v.id("kitSkus")), // v2 — which SKU this unit instantiates
    spotId: v.optional(v.id("spots")), // legacy location (back-compat)
    currentNodeId: v.optional(v.id("nodes")), // v2 current location
    qrCode: v.string(),
    state: v.union(
      // legacy states (back-compat)
      v.literal("available"),
      v.literal("reserved"),
      v.literal("out"),
      v.literal("returned_dirty"),
      // v2 seal lifecycle (Addendum 1 §4.2)
      v.literal("in_stock"),
      v.literal("assembling"),
      v.literal("sealed_staged"),
      v.literal("dispensed"),
      v.literal("in_use"),
      v.literal("returning"),
      v.literal("received_sealed"),
      v.literal("in_qc"),
      // shared
      v.literal("servicing"),
      v.literal("retired"),
    ),
    // Tamper-evident seals (Addendum 1 §3.5): outbound applied by a hub, return by the customer.
    outboundSeal: v.optional(
      v.object({
        number: v.string(),
        appliedByUserId: v.optional(v.id("users")),
        appliedAt: v.number(),
        photoId: v.optional(v.string()),
      }),
    ),
    returnSeal: v.optional(
      v.object({
        number: v.string(),
        appliedByCustomer: v.boolean(),
        appliedAt: v.number(),
        photoId: v.optional(v.string()),
      }),
    ),
    // Exactly what was sealed in (item + variation) — the evidence baseline for disputes.
    manifestSnapshot: v.optional(
      v.array(v.object({ name: v.string(), kitItemId: v.optional(v.id("kitItems")), variation: v.optional(v.string()) })),
    ),
    conditionNotes: v.optional(v.string()),
    lastServicedAt: v.optional(v.number()),
    lastQcAt: v.optional(v.number()),
    assignedReservationId: v.optional(v.id("reservations")),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_spot", ["spotId"])
    .index("by_node", ["currentNodeId"])
    .index("by_tier", ["tierId"])
    .index("by_sku", ["skuId"])
    .index("by_state", ["state"])
    .index("by_qr", ["qrCode"])
    .index("by_reservation", ["assignedReservationId"]),

  /**
   * Custody events (Addendum 1 §3.6) — the trust/evidence chain. Every sealed hop
   * logs the actor + node + seal number seen + integrity + photo + timestamp. This
   * chain is the single source of truth for disputes, deposit decisions, protection
   * claims and the audit dashboard. A `broken|mismatch|missing` integrity auto-flags.
   */
  custodyEvents: defineTable({
    tenantId: v.id("tenants"),
    physicalKitId: v.id("physicalKits"),
    reservationId: v.optional(v.id("reservations")),
    hop: v.union(
      v.literal("hub_sealed"),
      v.literal("staged"),
      v.literal("dispensed"),
      v.literal("opened_by_customer"),
      v.literal("customer_resealed"),
      v.literal("received_at_node"),
      v.literal("opened_at_qc"),
    ),
    actorUserId: v.optional(v.id("users")),
    nodeId: v.optional(v.id("nodes")),
    sealNumberSeen: v.optional(v.string()),
    sealIntegrity: v.union(v.literal("ok"), v.literal("broken"), v.literal("mismatch"), v.literal("missing")),
    photoIds: v.array(v.string()), // photo refs/URLs (PoC) — swap to _storage ids when uploads are wired

    note: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_kit", ["physicalKitId"])
    .index("by_reservation", ["reservationId"])
    .index("by_node", ["nodeId"])
    .index("by_tenant_created", ["tenantId", "createdAt"]),

  // -------------------------------------------------------------------------
  // Core order object & money
  // -------------------------------------------------------------------------

  /** The core order object. */
  reservations: defineTable({
    tenantId: v.id("tenants"),
    userId: v.id("users"),
    tierId: v.id("tiers"),
    serviceRegionId: v.id("serviceRegions"),
    fulfillmentMode,
    spotId: v.optional(v.id("spots")),
    deliveryAddressId: v.optional(v.id("addresses")),
    startAt: v.number(),
    endAt: v.number(),
    deliveryTime: v.optional(v.string()),
    returnTime: v.optional(v.string()),
    variationSelections: v.array(
      v.object({
        kitItemId: v.id("kitItems"),
        selections: v.record(v.string(), v.string()),
      }),
    ),
    notes: v.optional(v.string()),
    quantity: v.number(),

    // Pricing (all integer minor units, single currency per reservation).
    rentalMinor: v.number(),
    depositMinor: v.number(),
    waiverMinor: v.number(),
    discountMinor: v.number(),
    creditAppliedMinor: v.number(),
    totalMinor: v.number(),
    currency: v.string(),
    // Delivery economics (E11 gig model) — additive/optional.
    deliveryFeeMinor: v.optional(v.number()), // customer delivery fee (funds the driver)
    tipMinor: v.optional(v.number()), // customer tip to the delivery driver
    deliveryDistanceKm: v.optional(v.number()),
    addOnIds: v.optional(v.array(v.id("addOns"))), // selected optional / seasonal packages
    addOnsMinor: v.optional(v.number()), // total add-on charge added to the order

    status: reservationStatusValidator,
    physicalKitId: v.optional(v.id("physicalKits")),
    qrCode: v.optional(v.string()),
    paymentIntentId: v.optional(v.string()),
    depositHoldId: v.optional(v.string()),
    agentId: v.optional(v.id("users")),
    // Multi-party fulfilment (E10): the handler (dispenses the sealed bag) is
    // typically NOT the returner (takes the used bag back, often another city).
    returnRegionId: v.optional(v.id("serviceRegions")),
    handlerUserId: v.optional(v.id("users")),
    handlerSpotId: v.optional(v.id("spots")),
    returnerUserId: v.optional(v.id("users")),
    returnSpotId: v.optional(v.id("spots")),
    deliveryDriverId: v.optional(v.id("users")),
    returnDriverId: v.optional(v.id("users")),
    serviceJobId: v.optional(v.id("serviceJobs")),
    // --- v2 sealed-custody + modular fields (Addendum 1 §3.7), additive/optional ---
    fulfilmentModeV2: v.optional(fulfilmentModeV2),
    isDelivery: v.optional(v.boolean()),
    skuId: v.optional(v.id("kitSkus")),
    sizeCode: v.optional(v.string()),
    variantKey: v.optional(v.string()),
    componentChoices: v.optional(
      v.object({
        bag: v.optional(componentChoice),
        clothing: v.optional(componentChoice),
        footwear: v.optional(componentChoice),
      }),
    ),
    buyoutAutoConverted: v.optional(v.array(componentTypeLit)),
    pricingV2: v.optional(
      v.object({
        kitFeeMinor: v.number(),
        protectionMinor: v.number(),
        componentChargeMinor: v.number(),
        depositMinor: v.number(),
        totalMinor: v.number(),
        currency: v.string(),
      }),
    ),
    protectionOptIn: v.optional(v.boolean()),
    outboundCustodyOk: v.optional(v.boolean()),
    returnCustodyOk: v.optional(v.boolean()),
    dispenseNodeId: v.optional(v.id("nodes")),
    returnNodeId: v.optional(v.id("nodes")),
    lockerAccessCode: v.optional(v.string()),
    timeline: v.array(
      v.object({
        status: reservationStatusValidator,
        at: v.number(),
        note: v.optional(v.string()),
        byUserId: v.optional(v.id("users")),
      }),
    ),
    // Chosen by the app for one booking attempt: sending the same request twice
    // (a double tap, a retry after a lost response) returns the first booking.
    clientRequestId: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_request", ["userId", "clientRequestId"])
    .index("by_delivery_driver", ["deliveryDriverId"])
    .index("by_return_driver", ["returnDriverId"])
    .index("by_handler", ["handlerUserId"])
    .index("by_returner", ["returnerUserId"])
    .index("by_spot", ["spotId"])
    .index("by_agent", ["agentId"])
    .index("by_status", ["status"])
    .index("by_tenant", ["tenantId"])
    .index("by_tenant_status", ["tenantId", "status"])
    .index("by_tenant_region", ["tenantId", "serviceRegionId"])
    .index("by_qr", ["qrCode"]),

  /** Ledger of charges/refunds/holds/payouts. */
  payments: defineTable({
    reservationId: v.id("reservations"),
    type: v.union(
      v.literal("rental"),
      v.literal("deposit_hold"),
      v.literal("deposit_capture"),
      v.literal("deposit_release"),
      v.literal("waiver"),
      v.literal("refund"),
      v.literal("payout"),
      v.literal("credit"),
      v.literal("tip"), // customer tip routed to the delivery driver
    ),
    provider: v.union(
      v.literal("lemonsqueezy"),
      v.literal("stripe"),
      v.literal("paypal"),
      v.literal("wallet"),
      v.literal("cash"), // host-collected walk-in payment (F) — platform still nets commission
    ),
    amountMinor: v.number(),
    currency: v.string(),
    providerRef: v.optional(v.string()),
    status: v.union(
      v.literal("pending"),
      v.literal("succeeded"),
      v.literal("failed"),
      v.literal("released"),
      v.literal("captured"),
    ),
    createdAt: v.number(),
  })
    .index("by_reservation", ["reservationId"])
    .index("by_provider_ref", ["providerRef"])
    .index("by_type", ["type"]),

  /** Provider payouts ledger — who earns what per reservation (E11). */
  payouts: defineTable({
    tenantId: v.id("tenants"),
    reservationId: v.id("reservations"),
    payeeUserId: v.optional(v.id("users")),
    payeeRole: v.string(), // handler | returner | delivery | pickup | storage | servicer | brand
    amountMinor: v.number(),
    currency: v.string(),
    status: v.union(v.literal("pending"), v.literal("paid"), v.literal("failed")),
    createdAt: v.number(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_reservation", ["reservationId"])
    .index("by_payee", ["payeeUserId"]),

  /**
   * Kit Protection (Addendum 1 §3.9, Pricing v2 §5) — a self-funded **discretionary
   * guarantee**, explicitly NOT insurance (`isInsurance: false`), capping customer
   * liability. Claims are adjudicated at the operator's discretion.
   */
  protectionPlans: defineTable({
    tenantId: v.id("tenants"),
    name: v.string(),
    feeMinor: v.number(),
    coverageCapMinor: v.number(),
    isInsurance: v.boolean(), // always false — discretionary guarantee, no insurance licence
    terms: v.optional(v.string()),
    active: v.boolean(),
  }).index("by_tenant", ["tenantId"]),

  protectionClaims: defineTable({
    tenantId: v.id("tenants"),
    reservationId: v.id("reservations"),
    userId: v.id("users"),
    type: v.union(v.literal("lost"), v.literal("stolen"), v.literal("damaged")),
    amountClaimedMinor: v.number(),
    evidencePhotoIds: v.array(v.string()),
    status: v.union(v.literal("open"), v.literal("approved"), v.literal("denied")),
    payoutMinor: v.optional(v.number()),
    decidedByUserId: v.optional(v.id("users")),
    decidedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_reservation", ["reservationId"])
    .index("by_user", ["userId"])
    .index("by_status", ["status"]),

  // -------------------------------------------------------------------------
  // Social: reviews & favourites
  // -------------------------------------------------------------------------

  reviews: defineTable({
    tenantId: v.id("tenants"),
    reservationId: v.optional(v.id("reservations")),
    userId: v.id("users"),
    subjectType: v.union(
      v.literal("spot"),
      v.literal("agent"),
      v.literal("experience"),
      v.literal("driver"), // deliverers rated separately from spots/agents (E12)
      v.literal("servicer"),
    ),
    subjectId: v.string(),
    stars: v.number(), // 1..5
    text: v.optional(v.string()),
    photos: v.array(v.id("_storage")),
    agentResponse: v.optional(v.string()),
    // Set by moderation (RBAC reviews:moderate); hidden reviews are excluded from
    // customer-facing reads but kept for audit.
    hidden: v.optional(v.boolean()),
    createdAt: v.number(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_subject", ["subjectType", "subjectId"])
    .index("by_reservation", ["reservationId"])
    .index("by_user", ["userId"]),

  favorites: defineTable({
    userId: v.id("users"),
    subjectType: v.union(
      v.literal("spot"),
      v.literal("brand"),
      v.literal("agent"),
    ),
    subjectId: v.string(),
  })
    .index("by_user", ["userId"])
    .index("by_user_subject", ["userId", "subjectType", "subjectId"]),

  // -------------------------------------------------------------------------
  // Real-time: chat, tracking, notifications
  // -------------------------------------------------------------------------

  chatThreads: defineTable({
    tenantId: v.id("tenants"),
    reservationId: v.optional(v.id("reservations")),
    participantUserIds: v.array(v.id("users")),
    lastMessageAt: v.number(),
    status: v.union(v.literal("open"), v.literal("closed")),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_reservation", ["reservationId"]),

  chatMessages: defineTable({
    threadId: v.id("chatThreads"),
    senderUserId: v.id("users"),
    body: v.string(),
    attachments: v.array(v.id("_storage")),
    readBy: v.array(v.id("users")),
    // Moderation: a hidden message's body is withheld from participants (staff still see it).
    hidden: v.optional(v.boolean()),
    createdAt: v.number(),
  })
    .index("by_thread", ["threadId"])
    .index("by_thread_created", ["threadId", "createdAt"]),

  /** Live tracking for delivery mode (high-frequency; subscribe per active reservation). */
  agentLocations: defineTable({
    agentId: v.id("users"),
    reservationId: v.id("reservations"),
    geo,
    heading: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_reservation", ["reservationId"])
    .index("by_agent", ["agentId"]),

  notifications: defineTable({
    userId: v.id("users"),
    type: v.string(),
    title: v.string(),
    body: v.string(),
    data: v.optional(v.record(v.string(), v.any())),
    channels: v.array(
      v.union(v.literal("push"), v.literal("email"), v.literal("inapp")),
    ),
    readAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_created", ["userId", "createdAt"]),

  // -------------------------------------------------------------------------
  // Servicing & audit
  // -------------------------------------------------------------------------

  servicePartners: defineTable({
    tenantId: v.id("tenants"),
    name: v.string(),
    services: v.array(
      v.union(v.literal("laundry"), v.literal("repair"), v.literal("replace")),
    ),
    serviceRegionIds: v.array(v.id("serviceRegions")),
    payoutAccountId: v.optional(v.string()),
    status: v.union(v.literal("active"), v.literal("paused")),
  }).index("by_tenant", ["tenantId"]),

  serviceJobs: defineTable({
    physicalKitId: v.id("physicalKits"),
    servicePartnerId: v.optional(v.id("servicePartners")),
    servicerUserId: v.optional(v.id("users")), // servicer provider (E10)
    reservationId: v.optional(v.id("reservations")), // origin order (for fee basis)
    type: v.union(
      v.literal("laundry"),
      v.literal("repair"),
      v.literal("replace"),
      v.literal("recycle"),
      v.literal("qc_return"), // v2 — QC inspection of a sealed return at a qc_hub
    ),
    status: v.union(
      v.literal("requested"),
      v.literal("in_progress"),
      v.literal("completed"),
    ),
    // Quality gate (E10): does the returned kit pass inspection, and what happens to it.
    qualityPassed: v.optional(v.boolean()),
    outcome: v.optional(
      v.union(
        v.literal("laundered_returned"), // cleaned → back into circulation
        v.literal("recycled"),
        v.literal("disposed"),
        v.literal("returned_to_brand"),
      ),
    ),
    inspectionNotes: v.optional(v.string()),
    custodyEventIds: v.optional(v.array(v.id("custodyEvents"))), // v2 — QC evidence chain
    costMinor: v.number(),
    createdAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index("by_kit", ["physicalKitId"])
    .index("by_partner", ["servicePartnerId"])
    .index("by_servicer", ["servicerUserId"])
    .index("by_status", ["status"]),

  /**
   * Assembly jobs (Addendum 1 §3.8) — a hub assembles a kit to-order (for a
   * reservation) or to-stock (replenish a SKU), then applies the outbound seal.
   * Runs only at a `trusted` assembly_hub node.
   */
  assemblyJobs: defineTable({
    tenantId: v.id("tenants"),
    reservationId: v.optional(v.id("reservations")),
    skuId: v.id("kitSkus"),
    hubNodeId: v.id("nodes"),
    assignedUserId: v.optional(v.id("users")),
    physicalKitId: v.optional(v.id("physicalKits")),
    type: v.union(v.literal("to_order"), v.literal("to_stock")),
    status: v.union(v.literal("queued"), v.literal("assembling"), v.literal("sealed"), v.literal("staged")),
    sealNumber: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_hub", ["hubNodeId"])
    .index("by_reservation", ["reservationId"])
    .index("by_status", ["status"]),

  /** Admin actions, money events, status overrides. */
  auditLogs: defineTable({
    tenantId: v.id("tenants"),
    actorUserId: v.optional(v.id("users")),
    action: v.string(),
    entityType: v.string(),
    entityId: v.string(),
    metadata: v.optional(v.record(v.string(), v.any())),
    createdAt: v.number(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_actor", ["actorUserId"])
    .index("by_entity", ["entityType", "entityId"]),

  /** Operational error/warn log (observability). Windowed reads via the built-in
   *  by_creation_time index; surfaced in Admin → Diagnostics. Best-effort writes. */
  errorLogs: defineTable({
    tenantId: v.optional(v.id("tenants")),
    scope: v.string(), // module/function where it occurred
    level: v.union(v.literal("error"), v.literal("warn")),
    message: v.string(),
    meta: v.optional(v.record(v.string(), v.any())),
    createdAt: v.number(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_scope", ["scope"]),

  // -------------------------------------------------------------------------
  // White-label config: integrations (API keys), countries, RBAC, content
  // -------------------------------------------------------------------------

  /**
   * Tenant-scoped third-party credentials/config — the Admin "Integrations" tab
   * backing store, so B2B clients fill in their own keys without touching code.
   * Covers payments (lemonsqueezy/stripe/paypal), maps, email, push, AI agents…
   * Secrets are stored encrypted (`secretCiphertext`) and only read server-side.
   */
  integrations: defineTable({
    tenantId: v.id("tenants"),
    service: v.string(),
    label: v.string(),
    enabled: v.boolean(),
    mode: v.union(v.literal("test"), v.literal("live")),
    publicKey: v.optional(v.string()),
    secretCiphertext: v.optional(v.string()),
    config: v.optional(v.record(v.string(), v.string())),
    updatedByUserId: v.optional(v.id("users")),
    updatedAt: v.number(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_tenant_service", ["tenantId", "service"]),

  /** Countries available to a tenant; Admin toggles `enabled` on demand. */
  countries: defineTable({
    tenantId: v.id("tenants"),
    code: v.string(), // ISO 3166-1 alpha-2
    name: v.string(),
    currency: v.string(),
    defaultLocale: v.string(),
    enabled: v.boolean(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_tenant_code", ["tenantId", "code"]),

  /** Custom RBAC roles (system roles live in lib/rbac.ts; these extend them per tenant). */
  roles: defineTable({
    tenantId: v.id("tenants"),
    key: v.string(),
    name: v.string(),
    description: v.optional(v.string()),
    permissions: v.array(v.string()),
    isSystem: v.boolean(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_tenant_key", ["tenantId", "key"]),

  /**
   * Guided tours (driver.js-style). Content-driven so Admin can author/edit
   * tours per app, and users can replay them any number of times from a
   * dedicated "Guided tours" page.
   */
  tours: defineTable({
    tenantId: v.id("tenants"),
    app: appSurface,
    key: v.string(),
    title: v.string(),
    description: v.optional(v.string()),
    repeatable: v.boolean(),
    active: v.boolean(),
    sortOrder: v.number(),
    steps: v.array(
      v.object({
        target: v.string(),
        title: v.string(),
        body: v.string(),
        placement: v.optional(v.string()),
        order: v.number(),
        route: v.optional(v.string()),
      }),
    ),
  })
    .index("by_tenant_app", ["tenantId", "app"])
    .index("by_tenant_key", ["tenantId", "key"]),

  /** Onboarding carousel slides, per app — content-driven + brandable. */
  onboardingSlides: defineTable({
    tenantId: v.id("tenants"),
    app: appSurface,
    order: v.number(),
    title: v.string(),
    body: v.string(),
    imageUrl: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
    ctaLabel: v.optional(v.string()),
    active: v.boolean(),
  }).index("by_tenant_app", ["tenantId", "app"]),

  // -------------------------------------------------------------------------
  // Monetisation: subscriptions, discount codes, referrals
  // -------------------------------------------------------------------------

  subscriptions: defineTable({
    tenantId: v.id("tenants"),
    userId: v.id("users"),
    provider: paymentProvider,
    providerSubscriptionId: v.optional(v.string()),
    plan: v.string(),
    status: v.union(
      v.literal("active"),
      v.literal("trialing"),
      v.literal("past_due"),
      v.literal("cancelled"),
    ),
    currentPeriodEnd: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_user", ["userId"]),

  discountCodes: defineTable({
    tenantId: v.id("tenants"),
    code: v.string(),
    kind: v.union(v.literal("percent"), v.literal("fixed")),
    value: v.number(), // percent (0–100) or minor units
    currency: v.optional(v.string()),
    provider: v.optional(paymentProvider),
    maxRedemptions: v.optional(v.number()),
    redeemedCount: v.number(),
    expiresAt: v.optional(v.number()),
    active: v.boolean(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_tenant_code", ["tenantId", "code"]),

  /**
   * A discount code a customer has entered and the server has accepted. Quotes
   * and bookings apply only a claimed code, so the only way to test a code is the
   * rate-limited `discounts.claim` — a price quote cannot be used to guess codes.
   */
  discountClaims: defineTable({
    userId: v.id("users"),
    discountCodeId: v.id("discountCodes"),
    createdAt: v.number(),
    expiresAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_expiry", ["expiresAt"]),

  referrals: defineTable({
    tenantId: v.id("tenants"),
    referrerUserId: v.id("users"),
    refereeUserId: v.optional(v.id("users")),
    code: v.string(),
    rewardMinor: v.number(),
    currency: v.string(),
    status: v.union(v.literal("pending"), v.literal("credited"), v.literal("expired")),
    provider: v.optional(paymentProvider),
    createdAt: v.number(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_referrer", ["referrerUserId"])
    .index("by_code", ["code"]),

  /**
   * Rescue-moment UGC engine (Pricing v2 §6.2) — a post-rescue share prompt that
   * captures an authentic "[brand] saved my trip" story and rewards the customer
   * with wallet credit.
   */
  ugcShares: defineTable({
    tenantId: v.id("tenants"),
    reservationId: v.id("reservations"),
    userId: v.id("users"),
    brandId: v.optional(v.id("brands")),
    text: v.optional(v.string()),
    rewardMinor: v.number(),
    status: v.union(v.literal("prompted"), v.literal("shared"), v.literal("rewarded")),
    createdAt: v.number(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_reservation", ["reservationId"])
    .index("by_user", ["userId"]),

  // -------------------------------------------------------------------------
  // Ops
  // -------------------------------------------------------------------------

  /**
   * Staff and provider invitations. Nobody can give themselves a role: an
   * administrator invites an e-mail address with the roles (and work locations)
   * it should receive; the invited person creates their own account, proves they
   * own the address, and accepts. Sessions and credentials are not stored in this
   * schema at all — they live in the Convex Auth components (`convex.config.ts`).
   */
  invitations: defineTable({
    tenantId: v.id("tenants"),
    email: v.string(), // normalised (lower case)
    name: v.optional(v.string()),
    roles: v.array(userRole),
    customRoleKeys: v.optional(v.array(v.string())),
    providerProfile: v.optional(providerProfile),
    // What the invited person will be responsible for, applied on acceptance.
    // (An agent's place of work is `providerProfile.homeNodeId`.)
    ownsSpotIds: v.optional(v.array(v.id("spots"))),
    ownsNodeIds: v.optional(v.array(v.id("nodes"))),
    brandId: v.optional(v.id("brands")),
    invitedByUserId: v.optional(v.id("users")), // absent ⇒ created from the command line
    status: v.union(v.literal("pending"), v.literal("accepted"), v.literal("revoked")),
    expiresAt: v.number(),
    sentCount: v.number(),
    lastSentAt: v.optional(v.number()),
    acceptedByUserId: v.optional(v.id("users")),
    acceptedAt: v.optional(v.number()),
    revokedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_tenant_status", ["tenantId", "status"])
    .index("by_email_status", ["email", "status"]),

  /**
   * User-to-user blocks (safety). A block in EITHER direction stops new chat/contact
   * between the two users — enforced server-side in chat.send via lib/safety.
   */
  blocks: defineTable({
    tenantId: v.id("tenants"),
    blockerId: v.id("users"),
    blockedId: v.id("users"),
    createdAt: v.number(),
  })
    .index("by_blocker", ["blockerId"])
    .index("by_blocked", ["blockedId"])
    .index("by_pair", ["blockerId", "blockedId"]),

  /**
   * User reports for moderation (chat message / review / user). Staff action them
   * (reports.resolve → hide the target or dismiss). Append-only audit on resolve.
   */
  reports: defineTable({
    tenantId: v.id("tenants"),
    reporterUserId: v.id("users"),
    subjectType: v.union(v.literal("chat_message"), v.literal("review"), v.literal("user")),
    subjectId: v.string(),
    reservationId: v.optional(v.id("reservations")),
    reason: v.string(),
    note: v.optional(v.string()),
    status: v.union(v.literal("open"), v.literal("actioned"), v.literal("dismissed")),
    handledByUserId: v.optional(v.id("users")),
    handledAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_tenant_status", ["tenantId", "status"])
    .index("by_subject", ["subjectType", "subjectId"])
    .index("by_reporter", ["reporterUserId"]),

  /** Liveness probe + a target for the smoke test. */
  healthcheck: defineTable({
    ok: v.boolean(),
    at: v.number(),
  }),

  /**
   * Every uploaded file has an owner. An upload is usable only after the uploader
   * registers it (`storage.register`), which checks its type and size; a file is
   * deleted when it is replaced and when its owner's account is erased.
   */
  files: defineTable({
    storageId: v.id("_storage"),
    ownerUserId: v.id("users"),
    tenantId: v.id("tenants"),
    purpose: v.union(
      v.literal("avatar"),
      v.literal("review_photo"),
      v.literal("chat_attachment"),
      v.literal("custody_photo"),
      v.literal("claim_photo"),
      v.literal("brand_asset"),
      v.literal("catalogue_asset"),
      v.literal("theme_asset"),
    ),
    contentType: v.string(),
    size: v.number(),
    // Public files (avatars, review photos, brand and catalogue images) can be
    // shown to anyone; private ones only to their owner and the tenant's staff.
    visibility: v.union(v.literal("public"), v.literal("private")),
    attachedTo: v.optional(v.object({ table: v.string(), id: v.string() })),
    createdAt: v.number(),
  })
    .index("by_storage", ["storageId"])
    .index("by_owner", ["ownerUserId"])
    .index("by_attached", ["attachedTo.table", "attachedTo.id"]),

  /** One row per completed one-off data migration (migrations.ts). */
  migrations: defineTable({
    name: v.string(),
    completedAt: v.number(),
    result: v.optional(v.any()),
  }).index("by_name", ["name"]),

  /**
   * E-mails captured instead of sent. Written only when the deployment sets
   * `EMAIL_DELIVERY=outbox` (local development and the demo), so sign-in links can
   * be followed without a mail provider. Never exposed through a public function:
   * a row can contain a sign-in or password-reset link.
   */
  emailOutbox: defineTable({
    to: v.array(v.string()),
    from: v.string(),
    subject: v.string(),
    text: v.optional(v.string()),
    html: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_created", ["createdAt"]),
});
