import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * Rebound — canonical Convex schema (PRD §6).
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
  v.literal("dispatched"),
  v.literal("picked_up"),
  v.literal("active"),
  v.literal("return_initiated"),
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

const userRole = v.union(
  v.literal("customer"),
  v.literal("admin"),
  v.literal("merchant"),
  v.literal("spot_owner"),
  v.literal("agent"),
);

export default defineSchema({
  // -------------------------------------------------------------------------
  // Tenancy, identity & addresses
  // -------------------------------------------------------------------------

  /** A brand / white-label instance. Standalone = Rebound; whitelabel = re-skinned per partner. */
  tenants: defineTable({
    name: v.string(),
    slug: v.string(),
    brandMode: v.union(v.literal("standalone"), v.literal("whitelabel")),
    theme: v.optional(
      v.object({
        tokens: v.optional(v.record(v.string(), v.string())),
        fontFamily: v.optional(v.string()),
        logoStorageId: v.optional(v.id("_storage")),
      }),
    ),
    defaultLocale: v.string(),
    supportedLocales: v.array(v.string()),
    defaultCurrency: v.string(),
    featureFlags: v.record(v.string(), v.boolean()),
    fulfillmentModes: v.array(fulfillmentMode),
    // Free-form, forward-compatible description of catalogue semantics per vertical.
    verticalConfig: v.optional(v.record(v.string(), v.any())),
    status: v.union(v.literal("active"), v.literal("paused")),
  }).index("by_slug", ["slug"]),

  /** End customers and staff. Roles drive capabilities; one record can hold several. */
  users: defineTable({
    tenantId: v.id("tenants"),
    roles: v.array(userRole),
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
    isDemo: v.optional(v.boolean()),
    createdAt: v.number(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_email", ["email"])
    .index("by_tenant_email", ["tenantId", "email"])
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

  /** Operational cities/zones (Lisbon, London…). */
  serviceRegions: defineTable({
    tenantId: v.id("tenants"),
    name: v.string(),
    country: v.string(),
    currency: v.string(),
    centerGeo: geo,
    bounds: v.object({ ne: geo, sw: geo }),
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
    .index("by_owner", ["ownerUserId"]),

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
  })
    .index("by_tenant", ["tenantId"])
    .index("by_tenant_status", ["tenantId", "status"])
    .index("by_owner", ["ownerUserId"]),

  /** Individual trackable kit-bag inventory units (handover/return lifecycle). */
  physicalKits: defineTable({
    tenantId: v.id("tenants"),
    tierId: v.id("tiers"),
    spotId: v.optional(v.id("spots")),
    qrCode: v.string(),
    state: v.union(
      v.literal("available"),
      v.literal("reserved"),
      v.literal("out"),
      v.literal("returned_dirty"),
      v.literal("servicing"),
      v.literal("retired"),
    ),
    conditionNotes: v.optional(v.string()),
    lastServicedAt: v.optional(v.number()),
    assignedReservationId: v.optional(v.id("reservations")),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_spot", ["spotId"])
    .index("by_tier", ["tierId"])
    .index("by_state", ["state"])
    .index("by_qr", ["qrCode"])
    .index("by_reservation", ["assignedReservationId"]),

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

    status: reservationStatusValidator,
    physicalKitId: v.optional(v.id("physicalKits")),
    qrCode: v.optional(v.string()),
    paymentIntentId: v.optional(v.string()),
    depositHoldId: v.optional(v.string()),
    agentId: v.optional(v.id("users")),
    timeline: v.array(
      v.object({
        status: reservationStatusValidator,
        at: v.number(),
        note: v.optional(v.string()),
        byUserId: v.optional(v.id("users")),
      }),
    ),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_spot", ["spotId"])
    .index("by_agent", ["agentId"])
    .index("by_status", ["status"])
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
    ),
    provider: v.union(v.literal("stripe"), v.literal("paypal"), v.literal("wallet")),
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
    ),
    subjectId: v.string(),
    stars: v.number(), // 1..5
    text: v.optional(v.string()),
    photos: v.array(v.id("_storage")),
    agentResponse: v.optional(v.string()),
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
    servicePartnerId: v.id("servicePartners"),
    type: v.union(v.literal("laundry"), v.literal("repair"), v.literal("replace")),
    status: v.union(
      v.literal("requested"),
      v.literal("in_progress"),
      v.literal("completed"),
    ),
    costMinor: v.number(),
    createdAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index("by_kit", ["physicalKitId"])
    .index("by_partner", ["servicePartnerId"])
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

  // -------------------------------------------------------------------------
  // Ops
  // -------------------------------------------------------------------------

  /** Liveness probe + a target for the smoke test. */
  healthcheck: defineTable({
    ok: v.boolean(),
    at: v.number(),
  }),
});
