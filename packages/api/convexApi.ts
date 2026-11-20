/**
 * GENERATED — do not edit. The public API of the Travel Rescue backend.
 *
 * Source: travel-rescue-customer/packages/backend. Regenerate there with `pnpm api`
 * (and `pnpm api --sync` to refresh the copies in the other repositories).
 * Arguments and results are exact: a wrong argument, or a field the backend does
 * not return, is a compile error.
 */
/* eslint-disable */
import { type FunctionReference, anyApi } from "convex/server";
import { type GenericId as Id } from "convex/values";

export const api: PublicApiType = anyApi as unknown as PublicApiType;

export type PublicApiType = {
  addresses: {
    add: FunctionReference<
      "mutation",
      "public",
      {
        placeId?: string;
        makeDefault?: boolean;
        geo: { lat: number; lng: number };
        label: string;
        formatted: string;
      },
      { addressId: Id<"addresses">; servedBy: null | { _id: Id<"serviceRegions">; name: string } }
    >;
    list: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        _id: Id<"addresses">;
        label: string;
        formatted: string;
        geo: { lat: number; lng: number };
        isDefault: boolean;
        servedBy: null | { _id: Id<"serviceRegions">; name: string; currency: string };
      }>
    >;
    remove: FunctionReference<"mutation", "public", { addressId: Id<"addresses"> }, { ok: boolean }>;
    setDefault: FunctionReference<"mutation", "public", { addressId: Id<"addresses"> }, { ok: boolean }>;
    update: FunctionReference<
      "mutation",
      "public",
      {
        geo?: { lat: number; lng: number };
        label?: string;
        formatted?: string;
        placeId?: string;
        addressId: Id<"addresses">;
      },
      { ok: boolean }
    >;
  };
  admin: {
    brandPortal: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      {
        brands: Array<{
          _id: Id<"brands">;
          name: string;
          partnershipType: "paid_placement" | "free_supply_for_marketing" | "consignment";
          status: "active" | "paused" | "pending";
          tierLevelsAllowed: Array<number>;
          analyticsOptIn: boolean;
          itemCount: number;
        }>;
        items: Array<{
          _id: Id<"kitItems">;
          name: string;
          category: string;
          isSponsored: boolean;
          brandName: string;
        }>;
        analytics: {
          sponsoredItems: number;
          totalItems: number;
          tiersFeatured: number;
          placements: number;
          brandShareBps: number;
          byCurrency: Array<{ currency: string; grossFeaturedMinor: number; brandShareMinor: number }>;
        };
      }
    >;
    clearIntegrationSecret: FunctionReference<"mutation", "public", { service: string }, { ok: boolean }>;
    createRegion: FunctionReference<
      "mutation",
      "public",
      {
        geofence?: Array<{ lat: number; lng: number }>;
        locales?: Array<string>;
        name: string;
        centerGeo: { lat: number; lng: number };
        country: string;
        currency: string;
        bounds: { ne: { lat: number; lng: number }; sw: { lat: number; lng: number } };
      },
      { ok: boolean; regionId: Id<"serviceRegions"> }
    >;
    deleteRole: FunctionReference<"mutation", "public", { key: string }, { ok: boolean }>;
    deploymentStatus: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      {
        canStoreKeys: boolean;
        emailDelivery: "provider" | "outbox";
        signIn: { google: boolean; apple: boolean };
        checks: Array<{ level: "error" | "warn"; code: string; message: string }>;
      }
    >;
    disableUser: FunctionReference<
      "mutation",
      "public",
      { reason?: string; userId: Id<"users"> },
      { ok: boolean; sessionsEnded: number }
    >;
    enableUser: FunctionReference<"mutation", "public", { userId: Id<"users"> }, { ok: boolean }>;
    endUserSessions: FunctionReference<
      "mutation",
      "public",
      { userId: Id<"users"> },
      { ok: boolean; sessionsEnded: number }
    >;
    getFeeConfig: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      {
        config: {
          perKmMinor?: number;
          minDeliveryMinor?: number;
          urgencyPremiumBps?: number;
          customerDeliveryFee?: { kind: "fixed" | "bps"; value: number };
          platformCommissionBps: number;
          handlerFee: { kind: "fixed" | "bps"; value: number };
          returnerFee: { kind: "fixed" | "bps"; value: number };
          deliveryFee: { kind: "fixed" | "bps"; value: number };
          pickupFee: { kind: "fixed" | "bps"; value: number };
          storageFeePerDay: { kind: "fixed" | "bps"; value: number };
          servicerFee: { kind: "fixed" | "bps"; value: number };
          brandShareBps: number;
        };
        isDefault: boolean;
      }
    >;
    getPaymentConfig: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      {
        config: null | {
          activeProvider: "lemonsqueezy" | "stripe" | "paypal";
          merchantOfRecord: boolean;
          subscriptionsEnabled: boolean;
          discountCodesEnabled: boolean;
          referralsEnabled: boolean;
          fraudPreventionEnabled: boolean;
        };
        providers: Array<{
          id: "lemonsqueezy" | "stripe" | "paypal";
          capabilities: {
            merchantOfRecord: boolean;
            subscriptions: boolean;
            discountCodes: boolean;
            referrals: boolean;
            marketplacePayouts: boolean;
            depositHolds: boolean;
          };
        }>;
      }
    >;
    getReservation: FunctionReference<
      "query",
      "public",
      { reservationId: Id<"reservations"> },
      {
        tierName: null | string;
        regionName: null | string;
        customerName: string;
        customerEmail: null | string;
        spotName: null | string;
        payments: Array<{
          _id: Id<"payments">;
          _creationTime: number;
          providerRef?: string;
          type:
            | "rental"
            | "deposit_hold"
            | "deposit_capture"
            | "deposit_release"
            | "waiver"
            | "refund"
            | "payout"
            | "credit"
            | "tip";
          status: "pending" | "succeeded" | "failed" | "released" | "captured";
          createdAt: number;
          currency: string;
          reservationId: Id<"reservations">;
          provider: "lemonsqueezy" | "stripe" | "paypal" | "wallet" | "cash";
          amountMinor: number;
        }>;
        _id: Id<"reservations">;
        _creationTime: number;
        sizeCode?: string;
        variantKey?: string;
        skuId?: Id<"kitSkus">;
        spotId?: Id<"spots">;
        qrCode?: string;
        physicalKitId?: Id<"physicalKits">;
        deliveryAddressId?: Id<"addresses">;
        deliveryTime?: string;
        returnTime?: string;
        notes?: string;
        deliveryFeeMinor?: number;
        tipMinor?: number;
        deliveryDistanceKm?: number;
        addOnIds?: Array<Id<"addOns">>;
        addOnsMinor?: number;
        paymentIntentId?: string;
        depositHoldId?: string;
        agentId?: Id<"users">;
        returnRegionId?: Id<"serviceRegions">;
        handlerUserId?: Id<"users">;
        handlerSpotId?: Id<"spots">;
        returnerUserId?: Id<"users">;
        returnSpotId?: Id<"spots">;
        deliveryDriverId?: Id<"users">;
        returnDriverId?: Id<"users">;
        serviceJobId?: Id<"serviceJobs">;
        fulfilmentModeV2?: "order_ahead" | "instant" | "concierge";
        isDelivery?: boolean;
        componentChoices?: { bag?: "rent" | "keep"; clothing?: "rent" | "keep"; footwear?: "rent" | "keep" };
        buyoutAutoConverted?: Array<"bag" | "clothing" | "footwear">;
        pricingV2?: {
          currency: string;
          depositMinor: number;
          totalMinor: number;
          kitFeeMinor: number;
          protectionMinor: number;
          componentChargeMinor: number;
        };
        protectionOptIn?: boolean;
        outboundCustodyOk?: boolean;
        returnCustodyOk?: boolean;
        dispenseNodeId?: Id<"nodes">;
        returnNodeId?: Id<"nodes">;
        lockerAccessCode?: string;
        clientRequestId?: string;
        status:
          | "active"
          | "staged"
          | "dispensed"
          | "pending_payment"
          | "confirmed"
          | "assigned_kit"
          | "dispatched"
          | "picked_up"
          | "return_initiated"
          | "returned_sealed"
          | "qc"
          | "returned"
          | "completed"
          | "cancelled"
          | "disputed";
        tenantId: Id<"tenants">;
        createdAt: number;
        userId: Id<"users">;
        currency: string;
        serviceRegionId: Id<"serviceRegions">;
        tierId: Id<"tiers">;
        depositMinor: number;
        quantity: number;
        fulfillmentMode: "spot_pickup" | "delivery" | "locker";
        startAt: number;
        endAt: number;
        variationSelections: Array<{ kitItemId: Id<"kitItems">; selections: Record<string, string> }>;
        rentalMinor: number;
        waiverMinor: number;
        discountMinor: number;
        creditAppliedMinor: number;
        totalMinor: number;
        timeline: Array<{
          note?: string;
          byUserId?: Id<"users">;
          at: number;
          status:
            | "active"
            | "staged"
            | "dispensed"
            | "pending_payment"
            | "confirmed"
            | "assigned_kit"
            | "dispatched"
            | "picked_up"
            | "return_initiated"
            | "returned_sealed"
            | "qc"
            | "returned"
            | "completed"
            | "cancelled"
            | "disputed";
        }>;
      }
    >;
    getUser: FunctionReference<
      "query",
      "public",
      { userId: Id<"users"> },
      {
        phone: null | string;
        locale: string;
        providerProfile: null | {
          approvedCapabilities?: Array<string>;
          serviceTypes?: Array<"replace" | "laundry" | "repair" | "recycle">;
          vehicle?: string;
          homeNodeId?: Id<"nodes">;
          payoutAccountId?: string;
          ratingSum?: number;
          pausedByOperator?: boolean;
          type: "driver" | "host" | "servicer" | "agent" | "spot";
          status: "active" | "paused" | "pending";
          capabilities: Array<
            | "storage"
            | "delivery"
            | "concierge"
            | "handover"
            | "intake"
            | "pickup"
            | "assembler"
            | "qc_inspector"
            | "dispenser"
            | "receiver"
            | "courier"
          >;
          ratingAvg: number;
          ratingCount: number;
        };
        signInMethods: Array<string>;
        disabledReason: null | string;
        sessions: { count: number; lastActiveAt: null | number };
        _id: Id<"users">;
        name: string;
        email: null | string;
        roles: Array<
          | "admin"
          | "driver"
          | "host"
          | "servicer"
          | "customer"
          | "agent"
          | "spot_owner"
          | "merchant"
          | "platform_admin"
          | "owner"
        >;
        customRoleKeys: Array<string>;
        status: "active" | "disabled" | "erased";
        isDemo: boolean;
        isWalkIn: boolean;
        hasProviderProfile: boolean;
        lastSignInAt: null | number;
        createdAt: number;
      }
    >;
    listAuditLogs: FunctionReference<
      "query",
      "public",
      { limit?: number },
      Array<{
        _id: Id<"auditLogs">;
        action: string;
        entityType: string;
        entityId: string;
        entityLabel: null | string;
        actorName: string;
        metadata: null | Record<string, any>;
        createdAt: number;
      }>
    >;
    listAuditLogsPaged: FunctionReference<
      "query",
      "public",
      {
        paginationOpts: {
          id?: number;
          endCursor?: null | string;
          maximumRowsRead?: number;
          maximumBytesRead?: number;
          numItems: number;
          cursor: null | string;
        };
      },
      {
        page: Array<{
          _id: Id<"auditLogs">;
          action: string;
          entityType: string;
          entityId: string;
          entityLabel: null | string;
          actorName: string;
          metadata: null | Record<string, any>;
          createdAt: number;
        }>;
        isDone: boolean;
        continueCursor: string;
        splitCursor?: null | string;
        pageStatus?: null | "SplitRecommended" | "SplitRequired";
      }
    >;
    listCountries: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        _id: Id<"countries">;
        _creationTime: number;
        name: string;
        defaultLocale: string;
        tenantId: Id<"tenants">;
        currency: string;
        code: string;
        enabled: boolean;
      }>
    >;
    listErrorsWindowed: FunctionReference<
      "query",
      "public",
      { windowDays?: number; limit?: number },
      Array<{
        _id: Id<"errorLogs">;
        scope: string;
        level: "error" | "warn";
        message: string;
        meta: null | Record<string, any>;
        createdAt: number;
      }>
    >;
    listIntegrations: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        _id: Id<"integrations">;
        service: string;
        label: string;
        enabled: boolean;
        mode: "test" | "live";
        publicKey: null | string;
        config: Record<string, string>;
        secretMasked: null | string;
        hasSecret: boolean;
        updatedAt: number;
      }>
    >;
    listMonetization: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      {
        provider: null | "lemonsqueezy" | "stripe" | "paypal";
        flags: { subscriptions: boolean; discountCodes: boolean; referrals: boolean };
        discounts: Array<{
          _id: Id<"discountCodes">;
          code: string;
          kind: "fixed" | "percent";
          value: number;
          currency: null | string;
          redeemedCount: number;
          maxRedemptions: null | number;
          expiresAt: null | number;
          active: boolean;
        }>;
        referrals: Array<{
          _id: Id<"referrals">;
          code: string;
          status: "pending" | "credited" | "expired";
          rewardMinor: number;
          currency: string;
          referrerName: string;
        }>;
        subscriptions: Array<{
          _id: Id<"subscriptions">;
          plan: string;
          status: "active" | "cancelled" | "trialing" | "past_due";
          provider: "lemonsqueezy" | "stripe" | "paypal";
          userName: string;
          currentPeriodEnd: null | number;
        }>;
      }
    >;
    listPayouts: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      {
        payouts: Array<{
          _id: Id<"payouts">;
          reservationId: Id<"reservations">;
          payeeRole: string;
          payeeName: string;
          amountMinor: number;
          currency: string;
          status: "pending" | "failed" | "paid";
          createdAt: number;
        }>;
        totalsByRole: Array<{ role: string; currency: string; amountMinor: number }>;
      }
    >;
    listPayoutsPaged: FunctionReference<
      "query",
      "public",
      {
        paginationOpts: {
          id?: number;
          endCursor?: null | string;
          maximumRowsRead?: number;
          maximumBytesRead?: number;
          numItems: number;
          cursor: null | string;
        };
      },
      {
        page: Array<{
          _id: Id<"payouts">;
          reservationId: Id<"reservations">;
          payeeRole: string;
          payeeName: string;
          amountMinor: number;
          currency: string;
          status: "pending" | "failed" | "paid";
          createdAt: number;
        }>;
        isDone: boolean;
        continueCursor: string;
        splitCursor?: null | string;
        pageStatus?: null | "SplitRecommended" | "SplitRequired";
      }
    >;
    listProviders: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        _id: Id<"users">;
        name: string;
        accountStatus: "active" | "disabled" | "erased";
        type: "driver" | "host" | "servicer" | "agent" | "spot";
        capabilities: Array<
          | "storage"
          | "delivery"
          | "concierge"
          | "handover"
          | "intake"
          | "pickup"
          | "assembler"
          | "qc_inspector"
          | "dispenser"
          | "receiver"
          | "courier"
        >;
        approvedCapabilities: Array<string>;
        serviceTypes: Array<"replace" | "laundry" | "repair" | "recycle">;
        vehicle: null | string;
        homeNodeId: null | Id<"nodes">;
        homeNodeName: null | string;
        ratingAvg: number;
        ratingCount: number;
        status: "active" | "paused" | "pending";
      }>
    >;
    listRegionsAdmin: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        _id: Id<"serviceRegions">;
        name: string;
        country: string;
        currency: string;
        active: boolean;
        hasGeofence: boolean;
        centerGeo: { lat: number; lng: number };
        spotCount: number;
      }>
    >;
    listReservations: FunctionReference<
      "query",
      "public",
      {
        status?:
          | "active"
          | "staged"
          | "dispensed"
          | "pending_payment"
          | "confirmed"
          | "assigned_kit"
          | "dispatched"
          | "picked_up"
          | "return_initiated"
          | "returned_sealed"
          | "qc"
          | "returned"
          | "completed"
          | "cancelled"
          | "disputed";
        limit?: number;
      },
      Array<{
        _id: Id<"reservations">;
        status:
          | "active"
          | "staged"
          | "dispensed"
          | "pending_payment"
          | "confirmed"
          | "assigned_kit"
          | "dispatched"
          | "picked_up"
          | "return_initiated"
          | "returned_sealed"
          | "qc"
          | "returned"
          | "completed"
          | "cancelled"
          | "disputed";
        fulfillmentMode: "spot_pickup" | "delivery" | "locker";
        startAt: number;
        endAt: number;
        totalMinor: number;
        depositMinor: number;
        currency: string;
        qrCode: null | string;
        customerName: string;
        tierName: string;
        regionName: string;
        spotName: string;
        createdAt: number;
      }>
    >;
    listReservationsPaged: FunctionReference<
      "query",
      "public",
      {
        status?:
          | "active"
          | "staged"
          | "dispensed"
          | "pending_payment"
          | "confirmed"
          | "assigned_kit"
          | "dispatched"
          | "picked_up"
          | "return_initiated"
          | "returned_sealed"
          | "qc"
          | "returned"
          | "completed"
          | "cancelled"
          | "disputed";
        paginationOpts: {
          id?: number;
          endCursor?: null | string;
          maximumRowsRead?: number;
          maximumBytesRead?: number;
          numItems: number;
          cursor: null | string;
        };
      },
      {
        page: Array<{
          _id: Id<"reservations">;
          status:
            | "active"
            | "staged"
            | "dispensed"
            | "pending_payment"
            | "confirmed"
            | "assigned_kit"
            | "dispatched"
            | "picked_up"
            | "return_initiated"
            | "returned_sealed"
            | "qc"
            | "returned"
            | "completed"
            | "cancelled"
            | "disputed";
          fulfillmentMode: "spot_pickup" | "delivery" | "locker";
          startAt: number;
          endAt: number;
          totalMinor: number;
          depositMinor: number;
          currency: string;
          qrCode: null | string;
          customerName: string;
          tierName: string;
          regionName: string;
          spotName: string;
          createdAt: number;
        }>;
        isDone: boolean;
        continueCursor: string;
        splitCursor?: null | string;
        pageStatus?: null | "SplitRecommended" | "SplitRequired";
      }
    >;
    listReviews: FunctionReference<
      "query",
      "public",
      { limit?: number },
      Array<{
        _id: Id<"reviews">;
        subjectType: "driver" | "servicer" | "agent" | "spot" | "experience";
        subjectName: string;
        stars: number;
        text: null | string;
        authorName: string;
        hidden: boolean;
        createdAt: number;
      }>
    >;
    listReviewsPaged: FunctionReference<
      "query",
      "public",
      {
        paginationOpts: {
          id?: number;
          endCursor?: null | string;
          maximumRowsRead?: number;
          maximumBytesRead?: number;
          numItems: number;
          cursor: null | string;
        };
      },
      {
        page: Array<{
          _id: Id<"reviews">;
          subjectType: "driver" | "servicer" | "agent" | "spot" | "experience";
          subjectName: string;
          stars: number;
          text: null | string;
          authorName: string;
          hidden: boolean;
          createdAt: number;
        }>;
        isDone: boolean;
        continueCursor: string;
        splitCursor?: null | string;
        pageStatus?: null | "SplitRecommended" | "SplitRequired";
      }
    >;
    listRoles: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        _id: Id<"roles">;
        _creationTime: number;
        description?: string;
        name: string;
        tenantId: Id<"tenants">;
        key: string;
        permissions: Array<string>;
        isSystem: boolean;
      }>
    >;
    listUsers: FunctionReference<
      "query",
      "public",
      { limit?: number },
      Array<{
        _id: Id<"users">;
        name: string;
        email: null | string;
        roles: Array<
          | "admin"
          | "driver"
          | "host"
          | "servicer"
          | "customer"
          | "agent"
          | "spot_owner"
          | "merchant"
          | "platform_admin"
          | "owner"
        >;
        customRoleKeys: Array<string>;
        status: "active" | "disabled" | "erased";
        isDemo: boolean;
        isWalkIn: boolean;
        hasProviderProfile: boolean;
        lastSignInAt: null | number;
        createdAt: number;
      }>
    >;
    listUsersPaged: FunctionReference<
      "query",
      "public",
      {
        paginationOpts: {
          id?: number;
          endCursor?: null | string;
          maximumRowsRead?: number;
          maximumBytesRead?: number;
          numItems: number;
          cursor: null | string;
        };
      },
      {
        page: Array<{
          _id: Id<"users">;
          name: string;
          email: null | string;
          roles: Array<
            | "admin"
            | "driver"
            | "host"
            | "servicer"
            | "customer"
            | "agent"
            | "spot_owner"
            | "merchant"
            | "platform_admin"
            | "owner"
          >;
          customRoleKeys: Array<string>;
          status: "active" | "disabled" | "erased";
          isDemo: boolean;
          isWalkIn: boolean;
          hasProviderProfile: boolean;
          lastSignInAt: null | number;
          createdAt: number;
        }>;
        isDone: boolean;
        continueCursor: string;
        splitCursor?: null | string;
        pageStatus?: null | "SplitRecommended" | "SplitRequired";
      }
    >;
    metricsWindowed: FunctionReference<
      "query",
      "public",
      { windowDays?: number },
      {
        windowDays: number;
        reservations: number;
        newUsers: number;
        revenueByCurrency: Array<{ currency: string; amountMinor: number }>;
        byStatus: Record<string, number>;
      }
    >;
    moderateReview: FunctionReference<
      "mutation",
      "public",
      { hidden: boolean; reviewId: Id<"reviews"> },
      { ok: boolean; hidden: boolean }
    >;
    overrideStatus: FunctionReference<
      "mutation",
      "public",
      {
        note?: string;
        reservationId: Id<"reservations">;
        to:
          | "active"
          | "staged"
          | "dispensed"
          | "pending_payment"
          | "confirmed"
          | "assigned_kit"
          | "dispatched"
          | "picked_up"
          | "return_initiated"
          | "returned_sealed"
          | "qc"
          | "returned"
          | "completed"
          | "cancelled"
          | "disputed";
      },
      {
        ok: boolean;
        status:
          | "active"
          | "staged"
          | "dispensed"
          | "pending_payment"
          | "confirmed"
          | "assigned_kit"
          | "dispatched"
          | "picked_up"
          | "return_initiated"
          | "returned_sealed"
          | "qc"
          | "returned"
          | "completed"
          | "cancelled"
          | "disputed";
      }
    >;
    overview: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      {
        tenantName: string;
        provider: "lemonsqueezy" | "stripe" | "paypal";
        merchantOfRecord: boolean;
        reservationsTotal: number;
        activeReservations: number;
        byStatus: Record<string, number>;
        revenueByCurrency: Array<{ currency: string; amountMinor: number }>;
        depositsHeldByCurrency: Array<{ currency: string; amountMinor: number }>;
        counts: { spots: number; regions: number; tiers: number; users: number; brands: number };
      }
    >;
    permissionsCatalog: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        key: string;
        value:
          | "reservations:read"
          | "reservations:read_all"
          | "reservations:write"
          | "reservations:refund"
          | "deposit:manage"
          | "orders:fulfil"
          | "operations:all"
          | "spots:manage"
          | "tiers:manage"
          | "catalogue:manage"
          | "brands:manage"
          | "brand:portal"
          | "regions:manage"
          | "countries:manage"
          | "users:manage"
          | "roles:manage"
          | "integrations:manage"
          | "payments:config"
          | "payouts:manage"
          | "fees:config"
          | "delivery:fulfil"
          | "servicing:manage"
          | "reviews:moderate"
          | "content:manage"
          | "tours:manage"
          | "theme:manage"
          | "analytics:read"
          | "analytics:read_own"
          | "audit:read"
          | "tracking:broadcast"
          | "chat:participate"
          | "inventory:manage";
      }>
    >;
    refundReservation: FunctionReference<
      "mutation",
      "public",
      { amountMinor?: number; reservationId: Id<"reservations"> },
      {
        ok: boolean;
        amountMinor: number;
        remainingMinor: number;
        provider: "lemonsqueezy" | "stripe" | "paypal";
        mode: "test" | "live";
      }
    >;
    releaseDeposit: FunctionReference<
      "mutation",
      "public",
      { reservationId: Id<"reservations"> },
      { ok: boolean; provider: "lemonsqueezy" | "stripe" | "paypal"; mode: "test" | "live" }
    >;
    saveDiscountCode: FunctionReference<
      "mutation",
      "public",
      {
        active?: boolean;
        currency?: string;
        maxRedemptions?: number;
        expiresAt?: number;
        kind: "fixed" | "percent";
        value: number;
        code: string;
      },
      { ok: boolean; discountCodeId: Id<"discountCodes"> }
    >;
    saveRole: FunctionReference<
      "mutation",
      "public",
      { description?: string; name: string; key: string; permissions: Array<string> },
      { ok: boolean; key: string }
    >;
    setCountry: FunctionReference<
      "mutation",
      "public",
      { name?: string; defaultLocale?: string; currency?: string; code: string; enabled: boolean },
      { ok: boolean }
    >;
    setFeeConfig: FunctionReference<
      "mutation",
      "public",
      {
        config: {
          perKmMinor?: number;
          minDeliveryMinor?: number;
          urgencyPremiumBps?: number;
          customerDeliveryFee?: { kind: "fixed" | "bps"; value: number };
          platformCommissionBps: number;
          handlerFee: { kind: "fixed" | "bps"; value: number };
          returnerFee: { kind: "fixed" | "bps"; value: number };
          deliveryFee: { kind: "fixed" | "bps"; value: number };
          pickupFee: { kind: "fixed" | "bps"; value: number };
          storageFeePerDay: { kind: "fixed" | "bps"; value: number };
          servicerFee: { kind: "fixed" | "bps"; value: number };
          brandShareBps: number;
        };
      },
      { ok: boolean }
    >;
    setIntegration: FunctionReference<
      "mutation",
      "public",
      {
        config?: Record<string, string>;
        secret?: string;
        label?: string;
        enabled?: boolean;
        mode?: "test" | "live";
        publicKey?: string;
        service: string;
      },
      { ok: boolean }
    >;
    setPaymentProvider: FunctionReference<
      "mutation",
      "public",
      {
        subscriptionsEnabled?: boolean;
        discountCodesEnabled?: boolean;
        referralsEnabled?: boolean;
        fraudPreventionEnabled?: boolean;
        provider: "lemonsqueezy" | "stripe" | "paypal";
      },
      {
        ok: boolean;
        config: {
          activeProvider: "lemonsqueezy" | "stripe" | "paypal";
          merchantOfRecord: boolean;
          subscriptionsEnabled: boolean;
          discountCodesEnabled: boolean;
          referralsEnabled: boolean;
          fraudPreventionEnabled: boolean;
        };
      }
    >;
    setRegionActive: FunctionReference<
      "mutation",
      "public",
      { active: boolean; regionId: Id<"serviceRegions"> },
      { ok: boolean }
    >;
    setUserRoles: FunctionReference<
      "mutation",
      "public",
      {
        customRoleKeys?: Array<string>;
        roles: Array<
          | "admin"
          | "driver"
          | "host"
          | "servicer"
          | "customer"
          | "agent"
          | "spot_owner"
          | "merchant"
          | "platform_admin"
          | "owner"
        >;
        userId: Id<"users">;
      },
      { ok: boolean }
    >;
    updateProvider: FunctionReference<
      "mutation",
      "public",
      {
        userId: Id<"users">;
        profile: {
          approvedCapabilities?: Array<string>;
          serviceTypes?: Array<"replace" | "laundry" | "repair" | "recycle">;
          vehicle?: string;
          homeNodeId?: Id<"nodes">;
          payoutAccountId?: string;
          ratingSum?: number;
          pausedByOperator?: boolean;
          type: "driver" | "host" | "servicer" | "agent" | "spot";
          status: "active" | "paused" | "pending";
          capabilities: Array<
            | "storage"
            | "delivery"
            | "concierge"
            | "handover"
            | "intake"
            | "pickup"
            | "assembler"
            | "qc_inspector"
            | "dispenser"
            | "receiver"
            | "courier"
          >;
          ratingAvg: number;
          ratingCount: number;
        };
      },
      { ok: boolean }
    >;
    updateTheme: FunctionReference<
      "mutation",
      "public",
      {
        theme: {
          tokens?: Record<string, string>;
          typography?: { fontFamily?: string; headingFontFamily?: string };
          buttonStyle?: "pill" | "rounded" | "square";
          logos?: { wordmarkUrl?: string; iconUrl?: string; splashLogoUrl?: string; faviconUrl?: string };
        };
      },
      { ok: boolean }
    >;
  };
  auth: {
    admin: {
      changePassword: FunctionReference<
        "mutation",
        "public",
        { signOutOtherSessions?: boolean; currentPassword: string; newPassword: string },
        | { success: true }
        | {
            userError:
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "PASSWORD_TOO_COMMON" }
              | { error: "NOT_LOGGED_IN" }
              | { error: "INVALID_CREDENTIALS" }
              | { error: "RATE_LIMITED"; retryAfterMs: number };
            success: false;
          }
      >;
      checkPasswordRecovery: FunctionReference<
        "query",
        "public",
        { browserSecret: string; emailCode: string },
        | { success: true }
        | { userError: { error: "INVALID_CHALLENGE" } | { error: "INCORRECT_CODE" }; success: false }
      >;
      completeChangeEmail: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string },
        | { success: true }
        | {
            userError:
              | { error: "EMAIL_TAKEN" }
              | { error: "INVALID_CHALLENGE" }
              | { error: "INCORRECT_CODE" }
              | { error: "WRONG_USER" }
              | { error: "NOT_LOGGED_IN" };
            success: false;
          }
      >;
      completePasswordRecovery: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string; newPassword: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | {
            status: "error";
            userError:
              | { error: "INVALID_CHALLENGE" }
              | { error: "INCORRECT_CODE" }
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "PASSWORD_TOO_COMMON" };
          }
      >;
      completeSignUpWithEmailPassword: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | {
            status: "error";
            userError:
              | { error: "EMAIL_TAKEN" }
              | { error: "INVALID_CHALLENGE" }
              | { error: "INCORRECT_CODE" };
          }
      >;
      sendEmailMagicLink: FunctionReference<
        "mutation",
        "public",
        { email: string },
        | { success: true; browserSecret: string }
        | {
            userError: { error: "INVALID_EMAIL" } | { error: "RATE_LIMITED"; retryAfterMs: number };
            success: false;
          }
      >;
      signInWithEmailMagicLink: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | { status: "error"; userError: { error: "INVALID_CHALLENGE" } | { error: "INCORRECT_CODE" } }
      >;
      signInWithEmailPassword: FunctionReference<
        "mutation",
        "public",
        { email: string; password: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | {
            status: "error";
            userError:
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "INVALID_CREDENTIALS" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "USER_NOT_FOUND" };
          }
      >;
      signUpWithEmailPassword: FunctionReference<
        "mutation",
        "public",
        { email: string; password: string },
        | { success: true; browserSecret: string }
        | {
            userError:
              | { error: "INVALID_EMAIL" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "EMAIL_TAKEN" }
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "PASSWORD_TOO_COMMON" };
            success: false;
          }
      >;
      startChangeEmail: FunctionReference<
        "mutation",
        "public",
        { currentPassword: string; newEmail: string },
        | { success: true; browserSecret: string }
        | {
            userError:
              | { error: "INVALID_EMAIL" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "EMAIL_TAKEN" }
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "INVALID_CREDENTIALS" }
              | { error: "NOT_LOGGED_IN" };
            success: false;
          }
      >;
      startPasswordRecovery: FunctionReference<
        "mutation",
        "public",
        { email: string },
        | { success: true; browserSecret: string; sentTo: string }
        | {
            userError:
              | { error: "INVALID_EMAIL" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "EMAIL_NOT_FOUND" };
            success: false;
          }
      >;
    };
    completeSignInWithApple: FunctionReference<
      "mutation",
      "public",
      { state: string; code: string },
      | {
          status: "complete";
          tokens: {
            accessToken: string;
            refreshToken: string;
            refreshTokenExpiresAt: number;
            userId: string;
          };
        }
      | { status: "error"; userError: { error: "INVALID_CODE" } }
    >;
    completeSignInWithGoogle: FunctionReference<
      "mutation",
      "public",
      { state: string; code: string },
      | {
          status: "complete";
          tokens: {
            accessToken: string;
            refreshToken: string;
            refreshTokenExpiresAt: number;
            userId: string;
          };
        }
      | { status: "error"; userError: { error: "INVALID_CODE" } }
    >;
    customer: {
      changePassword: FunctionReference<
        "mutation",
        "public",
        { signOutOtherSessions?: boolean; currentPassword: string; newPassword: string },
        | { success: true }
        | {
            userError:
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "PASSWORD_TOO_COMMON" }
              | { error: "NOT_LOGGED_IN" }
              | { error: "INVALID_CREDENTIALS" }
              | { error: "RATE_LIMITED"; retryAfterMs: number };
            success: false;
          }
      >;
      checkPasswordRecovery: FunctionReference<
        "query",
        "public",
        { browserSecret: string; emailCode: string },
        | { success: true }
        | { userError: { error: "INVALID_CHALLENGE" } | { error: "INCORRECT_CODE" }; success: false }
      >;
      completeChangeEmail: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string },
        | { success: true }
        | {
            userError:
              | { error: "EMAIL_TAKEN" }
              | { error: "INVALID_CHALLENGE" }
              | { error: "INCORRECT_CODE" }
              | { error: "WRONG_USER" }
              | { error: "NOT_LOGGED_IN" };
            success: false;
          }
      >;
      completePasswordRecovery: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string; newPassword: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | {
            status: "error";
            userError:
              | { error: "INVALID_CHALLENGE" }
              | { error: "INCORRECT_CODE" }
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "PASSWORD_TOO_COMMON" };
          }
      >;
      completeSignUpWithEmailPassword: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | {
            status: "error";
            userError:
              | { error: "EMAIL_TAKEN" }
              | { error: "INVALID_CHALLENGE" }
              | { error: "INCORRECT_CODE" };
          }
      >;
      sendEmailMagicLink: FunctionReference<
        "mutation",
        "public",
        { email: string },
        | { success: true; browserSecret: string }
        | {
            userError: { error: "INVALID_EMAIL" } | { error: "RATE_LIMITED"; retryAfterMs: number };
            success: false;
          }
      >;
      signInWithEmailMagicLink: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | { status: "error"; userError: { error: "INVALID_CHALLENGE" } | { error: "INCORRECT_CODE" } }
      >;
      signInWithEmailPassword: FunctionReference<
        "mutation",
        "public",
        { email: string; password: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | {
            status: "error";
            userError:
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "INVALID_CREDENTIALS" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "USER_NOT_FOUND" };
          }
      >;
      signUpWithEmailPassword: FunctionReference<
        "mutation",
        "public",
        { email: string; password: string },
        | { success: true; browserSecret: string }
        | {
            userError:
              | { error: "INVALID_EMAIL" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "EMAIL_TAKEN" }
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "PASSWORD_TOO_COMMON" };
            success: false;
          }
      >;
      startChangeEmail: FunctionReference<
        "mutation",
        "public",
        { currentPassword: string; newEmail: string },
        | { success: true; browserSecret: string }
        | {
            userError:
              | { error: "INVALID_EMAIL" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "EMAIL_TAKEN" }
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "INVALID_CREDENTIALS" }
              | { error: "NOT_LOGGED_IN" };
            success: false;
          }
      >;
      startPasswordRecovery: FunctionReference<
        "mutation",
        "public",
        { email: string },
        | { success: true; browserSecret: string; sentTo: string }
        | {
            userError:
              | { error: "INVALID_EMAIL" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "EMAIL_NOT_FOUND" };
            success: false;
          }
      >;
    };
    driver: {
      changePassword: FunctionReference<
        "mutation",
        "public",
        { signOutOtherSessions?: boolean; currentPassword: string; newPassword: string },
        | { success: true }
        | {
            userError:
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "PASSWORD_TOO_COMMON" }
              | { error: "NOT_LOGGED_IN" }
              | { error: "INVALID_CREDENTIALS" }
              | { error: "RATE_LIMITED"; retryAfterMs: number };
            success: false;
          }
      >;
      checkPasswordRecovery: FunctionReference<
        "query",
        "public",
        { browserSecret: string; emailCode: string },
        | { success: true }
        | { userError: { error: "INVALID_CHALLENGE" } | { error: "INCORRECT_CODE" }; success: false }
      >;
      completeChangeEmail: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string },
        | { success: true }
        | {
            userError:
              | { error: "EMAIL_TAKEN" }
              | { error: "INVALID_CHALLENGE" }
              | { error: "INCORRECT_CODE" }
              | { error: "WRONG_USER" }
              | { error: "NOT_LOGGED_IN" };
            success: false;
          }
      >;
      completePasswordRecovery: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string; newPassword: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | {
            status: "error";
            userError:
              | { error: "INVALID_CHALLENGE" }
              | { error: "INCORRECT_CODE" }
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "PASSWORD_TOO_COMMON" };
          }
      >;
      completeSignUpWithEmailPassword: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | {
            status: "error";
            userError:
              | { error: "EMAIL_TAKEN" }
              | { error: "INVALID_CHALLENGE" }
              | { error: "INCORRECT_CODE" };
          }
      >;
      sendEmailMagicLink: FunctionReference<
        "mutation",
        "public",
        { email: string },
        | { success: true; browserSecret: string }
        | {
            userError: { error: "INVALID_EMAIL" } | { error: "RATE_LIMITED"; retryAfterMs: number };
            success: false;
          }
      >;
      signInWithEmailMagicLink: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | { status: "error"; userError: { error: "INVALID_CHALLENGE" } | { error: "INCORRECT_CODE" } }
      >;
      signInWithEmailPassword: FunctionReference<
        "mutation",
        "public",
        { email: string; password: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | {
            status: "error";
            userError:
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "INVALID_CREDENTIALS" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "USER_NOT_FOUND" };
          }
      >;
      signUpWithEmailPassword: FunctionReference<
        "mutation",
        "public",
        { email: string; password: string },
        | { success: true; browserSecret: string }
        | {
            userError:
              | { error: "INVALID_EMAIL" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "EMAIL_TAKEN" }
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "PASSWORD_TOO_COMMON" };
            success: false;
          }
      >;
      startChangeEmail: FunctionReference<
        "mutation",
        "public",
        { currentPassword: string; newEmail: string },
        | { success: true; browserSecret: string }
        | {
            userError:
              | { error: "INVALID_EMAIL" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "EMAIL_TAKEN" }
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "INVALID_CREDENTIALS" }
              | { error: "NOT_LOGGED_IN" };
            success: false;
          }
      >;
      startPasswordRecovery: FunctionReference<
        "mutation",
        "public",
        { email: string },
        | { success: true; browserSecret: string; sentTo: string }
        | {
            userError:
              | { error: "INVALID_EMAIL" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "EMAIL_NOT_FOUND" };
            success: false;
          }
      >;
    };
    isAuthenticated: FunctionReference<"query", "public", Record<string, never>, boolean>;
    ops: {
      changePassword: FunctionReference<
        "mutation",
        "public",
        { signOutOtherSessions?: boolean; currentPassword: string; newPassword: string },
        | { success: true }
        | {
            userError:
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "PASSWORD_TOO_COMMON" }
              | { error: "NOT_LOGGED_IN" }
              | { error: "INVALID_CREDENTIALS" }
              | { error: "RATE_LIMITED"; retryAfterMs: number };
            success: false;
          }
      >;
      checkPasswordRecovery: FunctionReference<
        "query",
        "public",
        { browserSecret: string; emailCode: string },
        | { success: true }
        | { userError: { error: "INVALID_CHALLENGE" } | { error: "INCORRECT_CODE" }; success: false }
      >;
      completeChangeEmail: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string },
        | { success: true }
        | {
            userError:
              | { error: "EMAIL_TAKEN" }
              | { error: "INVALID_CHALLENGE" }
              | { error: "INCORRECT_CODE" }
              | { error: "WRONG_USER" }
              | { error: "NOT_LOGGED_IN" };
            success: false;
          }
      >;
      completePasswordRecovery: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string; newPassword: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | {
            status: "error";
            userError:
              | { error: "INVALID_CHALLENGE" }
              | { error: "INCORRECT_CODE" }
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "PASSWORD_TOO_COMMON" };
          }
      >;
      completeSignUpWithEmailPassword: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | {
            status: "error";
            userError:
              | { error: "EMAIL_TAKEN" }
              | { error: "INVALID_CHALLENGE" }
              | { error: "INCORRECT_CODE" };
          }
      >;
      sendEmailMagicLink: FunctionReference<
        "mutation",
        "public",
        { email: string },
        | { success: true; browserSecret: string }
        | {
            userError: { error: "INVALID_EMAIL" } | { error: "RATE_LIMITED"; retryAfterMs: number };
            success: false;
          }
      >;
      signInWithEmailMagicLink: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | { status: "error"; userError: { error: "INVALID_CHALLENGE" } | { error: "INCORRECT_CODE" } }
      >;
      signInWithEmailPassword: FunctionReference<
        "mutation",
        "public",
        { email: string; password: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | {
            status: "error";
            userError:
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "INVALID_CREDENTIALS" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "USER_NOT_FOUND" };
          }
      >;
      signUpWithEmailPassword: FunctionReference<
        "mutation",
        "public",
        { email: string; password: string },
        | { success: true; browserSecret: string }
        | {
            userError:
              | { error: "INVALID_EMAIL" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "EMAIL_TAKEN" }
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "PASSWORD_TOO_COMMON" };
            success: false;
          }
      >;
      startChangeEmail: FunctionReference<
        "mutation",
        "public",
        { currentPassword: string; newEmail: string },
        | { success: true; browserSecret: string }
        | {
            userError:
              | { error: "INVALID_EMAIL" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "EMAIL_TAKEN" }
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "INVALID_CREDENTIALS" }
              | { error: "NOT_LOGGED_IN" };
            success: false;
          }
      >;
      startPasswordRecovery: FunctionReference<
        "mutation",
        "public",
        { email: string },
        | { success: true; browserSecret: string; sentTo: string }
        | {
            userError:
              | { error: "INVALID_EMAIL" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "EMAIL_NOT_FOUND" };
            success: false;
          }
      >;
    };
    partner: {
      changePassword: FunctionReference<
        "mutation",
        "public",
        { signOutOtherSessions?: boolean; currentPassword: string; newPassword: string },
        | { success: true }
        | {
            userError:
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "PASSWORD_TOO_COMMON" }
              | { error: "NOT_LOGGED_IN" }
              | { error: "INVALID_CREDENTIALS" }
              | { error: "RATE_LIMITED"; retryAfterMs: number };
            success: false;
          }
      >;
      checkPasswordRecovery: FunctionReference<
        "query",
        "public",
        { browserSecret: string; emailCode: string },
        | { success: true }
        | { userError: { error: "INVALID_CHALLENGE" } | { error: "INCORRECT_CODE" }; success: false }
      >;
      completeChangeEmail: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string },
        | { success: true }
        | {
            userError:
              | { error: "EMAIL_TAKEN" }
              | { error: "INVALID_CHALLENGE" }
              | { error: "INCORRECT_CODE" }
              | { error: "WRONG_USER" }
              | { error: "NOT_LOGGED_IN" };
            success: false;
          }
      >;
      completePasswordRecovery: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string; newPassword: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | {
            status: "error";
            userError:
              | { error: "INVALID_CHALLENGE" }
              | { error: "INCORRECT_CODE" }
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "PASSWORD_TOO_COMMON" };
          }
      >;
      completeSignUpWithEmailPassword: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | {
            status: "error";
            userError:
              | { error: "EMAIL_TAKEN" }
              | { error: "INVALID_CHALLENGE" }
              | { error: "INCORRECT_CODE" };
          }
      >;
      sendEmailMagicLink: FunctionReference<
        "mutation",
        "public",
        { email: string },
        | { success: true; browserSecret: string }
        | {
            userError: { error: "INVALID_EMAIL" } | { error: "RATE_LIMITED"; retryAfterMs: number };
            success: false;
          }
      >;
      signInWithEmailMagicLink: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | { status: "error"; userError: { error: "INVALID_CHALLENGE" } | { error: "INCORRECT_CODE" } }
      >;
      signInWithEmailPassword: FunctionReference<
        "mutation",
        "public",
        { email: string; password: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | {
            status: "error";
            userError:
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "INVALID_CREDENTIALS" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "USER_NOT_FOUND" };
          }
      >;
      signUpWithEmailPassword: FunctionReference<
        "mutation",
        "public",
        { email: string; password: string },
        | { success: true; browserSecret: string }
        | {
            userError:
              | { error: "INVALID_EMAIL" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "EMAIL_TAKEN" }
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "PASSWORD_TOO_COMMON" };
            success: false;
          }
      >;
      startChangeEmail: FunctionReference<
        "mutation",
        "public",
        { currentPassword: string; newEmail: string },
        | { success: true; browserSecret: string }
        | {
            userError:
              | { error: "INVALID_EMAIL" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "EMAIL_TAKEN" }
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "INVALID_CREDENTIALS" }
              | { error: "NOT_LOGGED_IN" };
            success: false;
          }
      >;
      startPasswordRecovery: FunctionReference<
        "mutation",
        "public",
        { email: string },
        | { success: true; browserSecret: string; sentTo: string }
        | {
            userError:
              | { error: "INVALID_EMAIL" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "EMAIL_NOT_FOUND" };
            success: false;
          }
      >;
    };
    providers: FunctionReference<
      "query",
      "public",
      { slug?: string },
      {
        brandName: string;
        emailPassword: boolean;
        emailLink: boolean;
        google: boolean;
        apple: boolean;
        demo: boolean;
        demoRoles: Array<
          "admin" | "driver" | "host" | "servicer" | "customer" | "agent" | "spot_owner" | "merchant"
        >;
      }
    >;
    refreshSession: FunctionReference<
      "mutation",
      "public",
      { refreshToken: string },
      | {
          tokens: {
            accessToken: string;
            refreshToken: string;
            refreshTokenExpiresAt: number;
            userId: string;
          };
          kind: "rotated";
        }
      | { kind: "noSession" }
    >;
    servicer: {
      changePassword: FunctionReference<
        "mutation",
        "public",
        { signOutOtherSessions?: boolean; currentPassword: string; newPassword: string },
        | { success: true }
        | {
            userError:
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "PASSWORD_TOO_COMMON" }
              | { error: "NOT_LOGGED_IN" }
              | { error: "INVALID_CREDENTIALS" }
              | { error: "RATE_LIMITED"; retryAfterMs: number };
            success: false;
          }
      >;
      checkPasswordRecovery: FunctionReference<
        "query",
        "public",
        { browserSecret: string; emailCode: string },
        | { success: true }
        | { userError: { error: "INVALID_CHALLENGE" } | { error: "INCORRECT_CODE" }; success: false }
      >;
      completeChangeEmail: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string },
        | { success: true }
        | {
            userError:
              | { error: "EMAIL_TAKEN" }
              | { error: "INVALID_CHALLENGE" }
              | { error: "INCORRECT_CODE" }
              | { error: "WRONG_USER" }
              | { error: "NOT_LOGGED_IN" };
            success: false;
          }
      >;
      completePasswordRecovery: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string; newPassword: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | {
            status: "error";
            userError:
              | { error: "INVALID_CHALLENGE" }
              | { error: "INCORRECT_CODE" }
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "PASSWORD_TOO_COMMON" };
          }
      >;
      completeSignUpWithEmailPassword: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | {
            status: "error";
            userError:
              | { error: "EMAIL_TAKEN" }
              | { error: "INVALID_CHALLENGE" }
              | { error: "INCORRECT_CODE" };
          }
      >;
      sendEmailMagicLink: FunctionReference<
        "mutation",
        "public",
        { email: string },
        | { success: true; browserSecret: string }
        | {
            userError: { error: "INVALID_EMAIL" } | { error: "RATE_LIMITED"; retryAfterMs: number };
            success: false;
          }
      >;
      signInWithEmailMagicLink: FunctionReference<
        "mutation",
        "public",
        { browserSecret: string; emailCode: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | { status: "error"; userError: { error: "INVALID_CHALLENGE" } | { error: "INCORRECT_CODE" } }
      >;
      signInWithEmailPassword: FunctionReference<
        "mutation",
        "public",
        { email: string; password: string },
        | {
            status: "complete";
            tokens: {
              accessToken: string;
              refreshToken: string;
              refreshTokenExpiresAt: number;
              userId: string;
            };
          }
        | {
            status: "error";
            userError:
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "INVALID_CREDENTIALS" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "USER_NOT_FOUND" };
          }
      >;
      signUpWithEmailPassword: FunctionReference<
        "mutation",
        "public",
        { email: string; password: string },
        | { success: true; browserSecret: string }
        | {
            userError:
              | { error: "INVALID_EMAIL" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "EMAIL_TAKEN" }
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "PASSWORD_TOO_COMMON" };
            success: false;
          }
      >;
      startChangeEmail: FunctionReference<
        "mutation",
        "public",
        { currentPassword: string; newEmail: string },
        | { success: true; browserSecret: string }
        | {
            userError:
              | { error: "INVALID_EMAIL" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "EMAIL_TAKEN" }
              | { error: "PASSWORD_TOO_SHORT"; minimumLength: number }
              | { error: "PASSWORD_TOO_LONG"; maximumLength: number }
              | { error: "PASSWORD_HAS_SURROUNDING_WHITESPACE" }
              | { error: "INVALID_CREDENTIALS" }
              | { error: "NOT_LOGGED_IN" };
            success: false;
          }
      >;
      startPasswordRecovery: FunctionReference<
        "mutation",
        "public",
        { email: string },
        | { success: true; browserSecret: string; sentTo: string }
        | {
            userError:
              | { error: "INVALID_EMAIL" }
              | { error: "RATE_LIMITED"; retryAfterMs: number }
              | { error: "EMAIL_NOT_FOUND" };
            success: false;
          }
      >;
    };
    signInDemo: FunctionReference<
      "mutation",
      "public",
      { role: "admin" | "driver" | "host" | "servicer" | "customer" | "agent" | "spot_owner" | "merchant" },
      | { status: "error"; userError: { error: "DEMO_DISABLED" } }
      | { status: "error"; userError: { error: "RATE_LIMITED"; retryAfterMs: number } }
      | { status: "error"; userError: { error: "NO_DEMO_ACCOUNT" } }
      | {
          status: "complete";
          tokens: {
            accessToken: string;
            refreshToken: string;
            refreshTokenExpiresAt: number;
            userId: string;
          };
        }
    >;
    signOut: FunctionReference<"mutation", "public", { refreshToken: string }, null>;
    startSignInWithApple: FunctionReference<
      "mutation",
      "public",
      { redirectTo: string },
      { redirect: string; state: string }
    >;
    startSignInWithGoogle: FunctionReference<
      "mutation",
      "public",
      { redirectTo: string },
      { redirect: string; state: string }
    >;
  };
  brandDrop: {
    add: FunctionReference<
      "mutation",
      "public",
      {
        photoUrl?: string;
        brandId?: Id<"brands">;
        isSample?: boolean;
        costToPlatformMinor?: number;
        name: string;
      },
      { id: Id<"brandDropItems"> }
    >;
    listAdmin: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        _id: Id<"brandDropItems">;
        name: string;
        brandId: null | Id<"brands">;
        photoUrl: null | string;
        isSample: boolean;
        costToPlatformMinor: number;
        active: boolean;
      }>
    >;
    listForTenant: FunctionReference<
      "query",
      "public",
      { slug?: string; tenantId?: Id<"tenants"> },
      Array<{
        _id: Id<"brandDropItems">;
        name: string;
        brandId: null | Id<"brands">;
        photoUrl: null | string;
        isSample: boolean;
      }>
    >;
  };
  catalogue: {
    getTierContents: FunctionReference<
      "query",
      "public",
      { tierId: Id<"tiers"> },
      {
        tier: {
          _id: Id<"tiers">;
          _creationTime: number;
          heroPhotoUrl?: string;
          heroPhotoStorageId?: Id<"_storage">;
          sizes?: Array<string>;
          name: string;
          active: boolean;
          tenantId: Id<"tenants">;
          level: number;
          summary: string;
          dailyPriceMinor: number;
          depositMinor: number;
          includedCategories: Array<string>;
          brandPositioning: "basic" | "mid" | "premium" | "luxury";
          sortOrder: number;
        };
        items: Array<{
          _id: Id<"kitItems">;
          name: string;
          category: "bag" | "clothing" | "footwear" | "hygiene" | "accessory" | "consumable";
          description: null | string;
          photoUrl: null | string;
          isSponsored: boolean;
          isConsumable: boolean;
          variations: Array<{ type: string; options: Array<string> }>;
          quantity: number;
          requiredVariationTypes: Array<string>;
          brand: null | { _id: string; name: string; logoUrl: null | string };
        }>;
      }
    >;
    listTiers: FunctionReference<
      "query",
      "public",
      { slug?: string; tenantId?: Id<"tenants"> },
      Array<{
        _id: Id<"tiers">;
        _creationTime: number;
        heroPhotoUrl?: string;
        heroPhotoStorageId?: Id<"_storage">;
        sizes?: Array<string>;
        name: string;
        active: boolean;
        tenantId: Id<"tenants">;
        level: number;
        summary: string;
        dailyPriceMinor: number;
        depositMinor: number;
        includedCategories: Array<string>;
        brandPositioning: "basic" | "mid" | "premium" | "luxury";
        sortOrder: number;
      }>
    >;
  };
  catalogueAdmin: {
    addTierItem: FunctionReference<
      "mutation",
      "public",
      {
        quantity?: number;
        requiredVariationTypes?: Array<string>;
        tierId: Id<"tiers">;
        kitItemId: Id<"kitItems">;
      },
      { tierItemId: Id<"tierItems"> }
    >;
    createAddOn: FunctionReference<
      "mutation",
      "public",
      {
        currency?: string;
        description?: string;
        depositMinor?: number;
        sortOrder?: number;
        brandId?: Id<"brands">;
        isSponsored?: boolean;
        imageUrl?: string;
        tierLevels?: Array<number>;
        availableFrom?: number;
        availableUntil?: number;
        kind: "addon" | "package" | "seasonal";
        name: string;
        priceMinor: number;
      },
      { addOnId: Id<"addOns"> }
    >;
    createBrand: FunctionReference<
      "mutation",
      "public",
      {
        status?: "active" | "paused" | "pending";
        ownerUserId?: Id<"users">;
        logoUrl?: string;
        analyticsOptIn?: boolean;
        name: string;
        partnershipType: "paid_placement" | "free_supply_for_marketing" | "consignment";
        tierLevelsAllowed: Array<number>;
      },
      { brandId: Id<"brands"> }
    >;
    createKitItem: FunctionReference<
      "mutation",
      "public",
      {
        description?: string;
        photoUrl?: string;
        brandId?: Id<"brands">;
        isSponsored?: boolean;
        isConsumable?: boolean;
        variations?: Array<{ type: string; options: Array<string> }>;
        name: string;
        category: "bag" | "clothing" | "footwear" | "hygiene" | "accessory" | "consumable";
        replacementCostMinor: number;
      },
      { kitItemId: Id<"kitItems"> }
    >;
    createTier: FunctionReference<
      "mutation",
      "public",
      {
        heroPhotoUrl?: string;
        includedCategories?: Array<string>;
        sortOrder?: number;
        name: string;
        level: number;
        summary: string;
        dailyPriceMinor: number;
        depositMinor: number;
        brandPositioning: "basic" | "mid" | "premium" | "luxury";
      },
      { tierId: Id<"tiers"> }
    >;
    listAddOns: FunctionReference<
      "query",
      "public",
      { slug?: string; tenantId?: Id<"tenants">; tierLevel?: number },
      Array<{
        _id: Id<"addOns">;
        _creationTime: number;
        description?: string;
        depositMinor?: number;
        brandId?: Id<"brands">;
        isSponsored?: boolean;
        imageUrl?: string;
        tierLevels?: Array<number>;
        availableFrom?: number;
        availableUntil?: number;
        kind: "addon" | "package" | "seasonal";
        name: string;
        active: boolean;
        tenantId: Id<"tenants">;
        currency: string;
        sortOrder: number;
        priceMinor: number;
      }>
    >;
    listAddOnsAdmin: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        _id: Id<"addOns">;
        _creationTime: number;
        description?: string;
        depositMinor?: number;
        brandId?: Id<"brands">;
        isSponsored?: boolean;
        imageUrl?: string;
        tierLevels?: Array<number>;
        availableFrom?: number;
        availableUntil?: number;
        kind: "addon" | "package" | "seasonal";
        name: string;
        active: boolean;
        tenantId: Id<"tenants">;
        currency: string;
        sortOrder: number;
        priceMinor: number;
      }>
    >;
    listTiersAdmin: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        _id: Id<"tiers">;
        _creationTime: number;
        heroPhotoUrl?: string;
        heroPhotoStorageId?: Id<"_storage">;
        sizes?: Array<string>;
        name: string;
        active: boolean;
        tenantId: Id<"tenants">;
        level: number;
        summary: string;
        dailyPriceMinor: number;
        depositMinor: number;
        includedCategories: Array<string>;
        brandPositioning: "basic" | "mid" | "premium" | "luxury";
        sortOrder: number;
      }>
    >;
    setTierActive: FunctionReference<
      "mutation",
      "public",
      { active: boolean; tierId: Id<"tiers"> },
      { ok: boolean }
    >;
    updateAddOn: FunctionReference<
      "mutation",
      "public",
      {
        patch: {
          name?: string;
          active?: boolean;
          description?: string;
          depositMinor?: number;
          sortOrder?: number;
          isSponsored?: boolean;
          priceMinor?: number;
          imageUrl?: string;
          tierLevels?: Array<number>;
          availableFrom?: number;
          availableUntil?: number;
        };
        addOnId: Id<"addOns">;
      },
      { ok: boolean }
    >;
    updateTier: FunctionReference<
      "mutation",
      "public",
      {
        tierId: Id<"tiers">;
        patch: {
          name?: string;
          active?: boolean;
          summary?: string;
          heroPhotoUrl?: string;
          dailyPriceMinor?: number;
          depositMinor?: number;
          includedCategories?: Array<string>;
          brandPositioning?: "basic" | "mid" | "premium" | "luxury";
          sortOrder?: number;
        };
      },
      { ok: boolean }
    >;
  };
  chat: {
    byReservation: FunctionReference<
      "query",
      "public",
      { reservationId: Id<"reservations"> },
      | { threadId: null; state: "open" | "locked" | "readonly"; canPost: boolean; messages: Array<never> }
      | {
          threadId: Id<"chatThreads">;
          state: "open" | "locked" | "readonly";
          canPost: boolean;
          messages: Array<{
            _id: Id<"chatMessages">;
            body: null | string;
            hidden: boolean;
            mine: boolean;
            senderUserId: Id<"users">;
            senderName: string;
            createdAt: number;
          }>;
        }
    >;
    send: FunctionReference<
      "mutation",
      "public",
      { reservationId: Id<"reservations">; body: string },
      { ok: boolean; messageId: Id<"chatMessages"> }
    >;
  };
  config: {
    effective: FunctionReference<
      "query",
      "public",
      { slug?: string; tenantId?: Id<"tenants"> },
      {
        deploymentShape: "A_owned_hub" | "B_partner_hub" | "C_central_sealed";
        trustedHubOwnership: "partner" | "platform" | "mixed";
        fulfilmentModes: Array<"order_ahead" | "instant" | "concierge">;
        lockersEnabled: boolean;
        conciergeEnabled: boolean;
        deliveryEnabled: boolean;
        protectionEnabled: boolean;
        protectionIsInsurance: boolean;
        brandDropEnabled: boolean;
        ugcEngineEnabled: boolean;
        componentKeepEnabled: boolean;
        sizingModel: "tiered_sizes" | "generous_unisex";
      }
    >;
    setFeatureConfig: FunctionReference<
      "mutation",
      "public",
      {
        patch: {
          deploymentShape?: "A_owned_hub" | "B_partner_hub" | "C_central_sealed";
          trustedHubOwnership?: "partner" | "platform" | "mixed";
          fulfilmentModes?: Array<"order_ahead" | "instant" | "concierge">;
          lockersEnabled?: boolean;
          conciergeEnabled?: boolean;
          deliveryEnabled?: boolean;
          protectionEnabled?: boolean;
          protectionIsInsurance?: boolean;
          brandDropEnabled?: boolean;
          ugcEngineEnabled?: boolean;
          componentKeepEnabled?: boolean;
          sizingModel?: "tiered_sizes" | "generous_unisex";
        };
      },
      {
        deploymentShape: "A_owned_hub" | "B_partner_hub" | "C_central_sealed";
        trustedHubOwnership: "partner" | "platform" | "mixed";
        fulfilmentModes: Array<"order_ahead" | "instant" | "concierge">;
        lockersEnabled: boolean;
        conciergeEnabled: boolean;
        deliveryEnabled: boolean;
        protectionEnabled: boolean;
        protectionIsInsurance: boolean;
        brandDropEnabled: boolean;
        ugcEngineEnabled: boolean;
        componentKeepEnabled: boolean;
        sizingModel: "tiered_sizes" | "generous_unisex";
      }
    >;
  };
  content: {
    onboarding: FunctionReference<
      "query",
      "public",
      {
        slug?: string;
        tenantId?: Id<"tenants">;
        app: "admin" | "driver" | "partner" | "servicer" | "customer";
      },
      Array<{
        _id: Id<"onboardingSlides">;
        order: number;
        title: string;
        body: string;
        imageUrl: null | string;
        ctaLabel: null | string;
      }>
    >;
    tours: FunctionReference<
      "query",
      "public",
      {
        slug?: string;
        tenantId?: Id<"tenants">;
        app: "admin" | "driver" | "partner" | "servicer" | "customer";
      },
      Array<{
        _id: Id<"tours">;
        key: string;
        title: string;
        description: null | string;
        repeatable: boolean;
        steps: Array<{
          placement?: string;
          route?: string;
          body: string;
          title: string;
          target: string;
          order: number;
        }>;
      }>
    >;
  };
  discounts: {
    claim: FunctionReference<
      "mutation",
      "public",
      { code: string },
      | { valid: false; reason: "DISABLED" }
      | { valid: false; reason: "NOT_FOUND" | "EXPIRED" | "EXHAUSTED" }
      | { valid: true; code: string; kind: "fixed" | "percent"; value: number; currency: null | string }
    >;
    clear: FunctionReference<"mutation", "public", Record<string, never>, { ok: boolean }>;
    mine: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      null | { code: string; kind: "fixed" | "percent"; value: number; currency: null | string }
    >;
  };
  driver: {
    acceptLeg: FunctionReference<
      "mutation",
      "public",
      { reservationId: Id<"reservations"> },
      { ok: boolean; legType: "delivery" | "pickup" }
    >;
    availableForHire: FunctionReference<
      "query",
      "public",
      { limit?: number },
      Array<{
        rank: number;
        _id: Id<"users">;
        name: string;
        ratingAvg: number;
        ratingCount: number;
        vehicle: null | string;
        busy: boolean;
        etaMinutes: number;
      }>
    >;
    completeLeg: FunctionReference<
      "mutation",
      "public",
      { reservationId: Id<"reservations"> },
      {
        ok: boolean;
        status:
          | "active"
          | "staged"
          | "dispensed"
          | "pending_payment"
          | "confirmed"
          | "assigned_kit"
          | "dispatched"
          | "picked_up"
          | "return_initiated"
          | "returned_sealed"
          | "qc"
          | "returned"
          | "completed"
          | "cancelled"
          | "disputed";
        legType: "delivery" | "pickup";
        earningsMinor: number;
      }
    >;
    earnings: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      { legsPaid: number; tipsMinor: number; byCurrency: Array<{ currency: string; amountMinor: number }> }
    >;
    getLeg: FunctionReference<
      "query",
      "public",
      { reservationId: Id<"reservations"> },
      {
        agentLocation: null | { geo: { lat: number; lng: number }; heading: null | number };
        _id: Id<"reservations">;
        status:
          | "active"
          | "staged"
          | "dispensed"
          | "pending_payment"
          | "confirmed"
          | "assigned_kit"
          | "dispatched"
          | "picked_up"
          | "return_initiated"
          | "returned_sealed"
          | "qc"
          | "returned"
          | "completed"
          | "cancelled"
          | "disputed";
        legType: "delivery" | "pickup";
        category: string;
        categoryLabel: string;
        tierName: string;
        customerName: null | string;
        addressFormatted: null | string;
        destination: null | { lat: number; lng: number };
        currency: string;
        earningsMinor: number;
        earningsBreakdown: {
          baseMinor: number;
          distanceMinor: number;
          surgeMinor: number;
          minTopUpMinor: number;
          distanceKm: number;
        };
        tipMinor: number;
        assignedToMe: boolean;
        offer: boolean;
        qrCode: null | string;
      }
    >;
    legQueue: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        _id: Id<"reservations">;
        status:
          | "active"
          | "staged"
          | "dispensed"
          | "pending_payment"
          | "confirmed"
          | "assigned_kit"
          | "dispatched"
          | "picked_up"
          | "return_initiated"
          | "returned_sealed"
          | "qc"
          | "returned"
          | "completed"
          | "cancelled"
          | "disputed";
        legType: "delivery" | "pickup";
        category: string;
        categoryLabel: string;
        tierName: string;
        customerName: null | string;
        addressFormatted: null | string;
        destination: null | { lat: number; lng: number };
        currency: string;
        earningsMinor: number;
        earningsBreakdown: {
          baseMinor: number;
          distanceMinor: number;
          surgeMinor: number;
          minTopUpMinor: number;
          distanceKm: number;
        };
        tipMinor: number;
        assignedToMe: boolean;
        offer: boolean;
        qrCode: null | string;
      }>
    >;
  };
  fulfilment: {
    custodyAudit: FunctionReference<
      "query",
      "public",
      { limit?: number },
      Array<{
        _id: Id<"custodyEvents">;
        hop:
          | "staged"
          | "dispensed"
          | "hub_sealed"
          | "opened_by_customer"
          | "customer_resealed"
          | "received_at_node"
          | "opened_at_qc";
        sealIntegrity: "ok" | "broken" | "mismatch" | "missing";
        sealNumberSeen: null | string;
        reservationId: null | Id<"reservations">;
        nodeName: null | string;
        nodeTrustTier: null | "trusted" | "sealed_only";
        actorName: null | string;
        hasPhotos: boolean;
        note: null | string;
        at: number;
      }>
    >;
    custodyTimeline: FunctionReference<
      "query",
      "public",
      { reservationId: Id<"reservations"> },
      Array<{
        hop:
          | "staged"
          | "dispensed"
          | "hub_sealed"
          | "opened_by_customer"
          | "customer_resealed"
          | "received_at_node"
          | "opened_at_qc";
        sealIntegrity: "ok" | "broken" | "mismatch" | "missing";
        sealNumberSeen: null | string;
        at: number;
        hasPhotos: boolean;
      }>
    >;
    dispense: FunctionReference<
      "mutation",
      "public",
      { lockerCode?: string; reservationId: Id<"reservations">; sealNumberSeen: string },
      | { ok: false; code: "SEAL_ATTEMPTS_EXCEEDED" }
      | { ok: false; code: "SEAL_INTEGRITY_FAILED" }
      | { ok: true }
    >;
    enqueueAssembly: FunctionReference<
      "mutation",
      "public",
      {
        reservationId?: Id<"reservations">;
        type: "to_order" | "to_stock";
        skuId: Id<"kitSkus">;
        hubNodeId: Id<"nodes">;
      },
      { jobId: Id<"assemblyJobs">; physicalKitId: Id<"physicalKits"> }
    >;
    nodeContext: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      | { node: null; can: null }
      | {
          node: {
            _id: Id<"nodes">;
            name: string;
            type: "host" | "locker" | "cafe" | "shop" | "hotel" | "operated" | "warehouse";
            trustTier: "trusted" | "sealed_only";
            roles: Array<
              "locker" | "concierge" | "assembly_hub" | "qc_hub" | "dispense_point" | "return_point"
            >;
            serviceRegionId: Id<"serviceRegions">;
            geo: { lat: number; lng: number };
          };
          can: {
            open: boolean;
            dispense: boolean;
            receive: boolean;
            assemble: boolean;
            qc: boolean;
            concierge: boolean;
          };
        }
    >;
    nodeWork: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      | {
          node: null;
          can: null;
          toAssemble: Array<never>;
          toDispense: Array<never>;
          toReceive: Array<never>;
          toQc: Array<never>;
          inQc: Array<never>;
        }
      | {
          node: { _id: Id<"nodes">; name: string; trustTier: "trusted" | "sealed_only" };
          can: {
            open: boolean;
            dispense: boolean;
            receive: boolean;
            assemble: boolean;
            qc: boolean;
            concierge: boolean;
          };
          toAssemble: Array<{
            jobId: Id<"assemblyJobs">;
            status: "staged" | "assembling" | "queued" | "sealed";
            type: "to_order" | "to_stock";
            tierName: string;
            sizeCode: null | string;
            sealNumber: null | string;
            reservationId: null | Id<"reservations">;
          }>;
          toDispense: Array<{
            reservationId: Id<"reservations">;
            status:
              | "active"
              | "staged"
              | "dispensed"
              | "pending_payment"
              | "confirmed"
              | "assigned_kit"
              | "dispatched"
              | "picked_up"
              | "return_initiated"
              | "returned_sealed"
              | "qc"
              | "returned"
              | "completed"
              | "cancelled"
              | "disputed";
            tierName: string;
            customerName: string;
            hasOutboundSeal: boolean;
            hasReturnSeal: boolean;
            demoOutboundSeal: null | string;
            demoReturnSeal: null | string;
            kitState:
              | null
              | "available"
              | "reserved"
              | "out"
              | "returned_dirty"
              | "in_stock"
              | "assembling"
              | "sealed_staged"
              | "dispensed"
              | "in_use"
              | "returning"
              | "received_sealed"
              | "in_qc"
              | "servicing"
              | "retired";
          }>;
          toReceive: Array<{
            reservationId: Id<"reservations">;
            status:
              | "active"
              | "staged"
              | "dispensed"
              | "pending_payment"
              | "confirmed"
              | "assigned_kit"
              | "dispatched"
              | "picked_up"
              | "return_initiated"
              | "returned_sealed"
              | "qc"
              | "returned"
              | "completed"
              | "cancelled"
              | "disputed";
            tierName: string;
            customerName: string;
            hasOutboundSeal: boolean;
            hasReturnSeal: boolean;
            demoOutboundSeal: null | string;
            demoReturnSeal: null | string;
            kitState:
              | null
              | "available"
              | "reserved"
              | "out"
              | "returned_dirty"
              | "in_stock"
              | "assembling"
              | "sealed_staged"
              | "dispensed"
              | "in_use"
              | "returning"
              | "received_sealed"
              | "in_qc"
              | "servicing"
              | "retired";
          }>;
          toQc: Array<{
            reservationId: Id<"reservations">;
            status:
              | "active"
              | "staged"
              | "dispensed"
              | "pending_payment"
              | "confirmed"
              | "assigned_kit"
              | "dispatched"
              | "picked_up"
              | "return_initiated"
              | "returned_sealed"
              | "qc"
              | "returned"
              | "completed"
              | "cancelled"
              | "disputed";
            tierName: string;
            customerName: string;
            hasOutboundSeal: boolean;
            hasReturnSeal: boolean;
            demoOutboundSeal: null | string;
            demoReturnSeal: null | string;
            kitState:
              | null
              | "available"
              | "reserved"
              | "out"
              | "returned_dirty"
              | "in_stock"
              | "assembling"
              | "sealed_staged"
              | "dispensed"
              | "in_use"
              | "returning"
              | "received_sealed"
              | "in_qc"
              | "servicing"
              | "retired";
          }>;
          inQc: Array<{
            reservationId: Id<"reservations">;
            status:
              | "active"
              | "staged"
              | "dispensed"
              | "pending_payment"
              | "confirmed"
              | "assigned_kit"
              | "dispatched"
              | "picked_up"
              | "return_initiated"
              | "returned_sealed"
              | "qc"
              | "returned"
              | "completed"
              | "cancelled"
              | "disputed";
            tierName: string;
            customerName: string;
            hasOutboundSeal: boolean;
            hasReturnSeal: boolean;
            demoOutboundSeal: null | string;
            demoReturnSeal: null | string;
            kitState:
              | null
              | "available"
              | "reserved"
              | "out"
              | "returned_dirty"
              | "in_stock"
              | "assembling"
              | "sealed_staged"
              | "dispensed"
              | "in_use"
              | "returning"
              | "received_sealed"
              | "in_qc"
              | "servicing"
              | "retired";
          }>;
        }
    >;
    openByCustomer: FunctionReference<
      "mutation",
      "public",
      { contentsPhotoId?: string; reservationId: Id<"reservations"> },
      { ok: boolean }
    >;
    qcComplete: FunctionReference<
      "mutation",
      "public",
      { notes?: string; retire?: boolean; reservationId: Id<"reservations">; passed: boolean },
      { ok: boolean; passed: boolean }
    >;
    qcOpen: FunctionReference<
      "mutation",
      "public",
      { reservationId: Id<"reservations">; qcNodeId: Id<"nodes"> },
      { ok: boolean }
    >;
    receiveAtNode: FunctionReference<
      "mutation",
      "public",
      { photoId?: string; reservationId: Id<"reservations">; nodeId: Id<"nodes">; sealNumberSeen: string },
      { ok: boolean; integrity: "ok" | "mismatch" }
    >;
    seal: FunctionReference<
      "mutation",
      "public",
      {
        photoId?: string;
        manifest?: Array<{ kitItemId?: Id<"kitItems">; variation?: string; name: string }>;
        sealNumber: string;
        jobId: Id<"assemblyJobs">;
      },
      { ok: boolean; custodyEventId: Id<"custodyEvents"> }
    >;
    stage: FunctionReference<
      "mutation",
      "public",
      { dispenseNodeId: Id<"nodes">; jobId: Id<"assemblyJobs"> },
      { ok: boolean }
    >;
    startReturn: FunctionReference<
      "mutation",
      "public",
      { reservationId: Id<"reservations"> },
      { ok: boolean; returnSealNumber: string }
    >;
    submitReturn: FunctionReference<
      "mutation",
      "public",
      {
        contentsPhotoId?: string;
        sealedBagPhotoId?: string;
        reservationId: Id<"reservations">;
        returnSealNumber: string;
      },
      { ok: boolean }
    >;
  };
  healthcheck: {
    ping: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      { ok: boolean; lastProbeAt: null | number }
    >;
  };
  host: {
    createWalkInReservation: FunctionReference<
      "mutation",
      "public",
      {
        quantity?: number;
        waiver?: boolean;
        guestName?: string;
        guestPhone?: string;
        tierId: Id<"tiers">;
        startAt: number;
        endAt: number;
      },
      {
        reservationId: Id<"reservations">;
        code: string;
        totalMinor: number;
        depositMinor: number;
        currency: string;
      }
    >;
    myHostInfo: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      {
        name: string;
        spot: null | {
          _id: Id<"spots">;
          name: string;
          type: "host" | "locker" | "cafe" | "shop" | "hotel" | "operated";
        };
        currency: string;
        tiers: Array<{
          _id: Id<"tiers">;
          level: number;
          name: string;
          dailyPriceMinor: number;
          depositMinor: number;
        }>;
      }
    >;
  };
  invitations: {
    accept: FunctionReference<
      "mutation",
      "public",
      { invitationId: Id<"invitations"> },
      { ok: boolean; app: "admin" | "driver" | "partner" | "servicer" | "customer" | "ops" }
    >;
    create: FunctionReference<
      "mutation",
      "public",
      {
        name?: string;
        customRoleKeys?: Array<string>;
        providerProfile?: {
          approvedCapabilities?: Array<string>;
          serviceTypes?: Array<"replace" | "laundry" | "repair" | "recycle">;
          vehicle?: string;
          homeNodeId?: Id<"nodes">;
          payoutAccountId?: string;
          ratingSum?: number;
          pausedByOperator?: boolean;
          type: "driver" | "host" | "servicer" | "agent" | "spot";
          status: "active" | "paused" | "pending";
          capabilities: Array<
            | "storage"
            | "delivery"
            | "concierge"
            | "handover"
            | "intake"
            | "pickup"
            | "assembler"
            | "qc_inspector"
            | "dispenser"
            | "receiver"
            | "courier"
          >;
          ratingAvg: number;
          ratingCount: number;
        };
        brandId?: Id<"brands">;
        ownsSpotIds?: Array<Id<"spots">>;
        ownsNodeIds?: Array<Id<"nodes">>;
        email: string;
        roles: Array<
          | "admin"
          | "driver"
          | "host"
          | "servicer"
          | "customer"
          | "agent"
          | "spot_owner"
          | "merchant"
          | "platform_admin"
          | "owner"
        >;
      },
      { invitationId: Id<"invitations"> }
    >;
    decline: FunctionReference<"mutation", "public", { invitationId: Id<"invitations"> }, { ok: boolean }>;
    list: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        _id: Id<"invitations">;
        email: string;
        name: null | string;
        roles: Array<
          | "admin"
          | "driver"
          | "host"
          | "servicer"
          | "customer"
          | "agent"
          | "spot_owner"
          | "merchant"
          | "platform_admin"
          | "owner"
        >;
        customRoleKeys: Array<string>;
        status: "pending" | "expired" | "accepted" | "revoked";
        invitedBy: null | string;
        createdAt: number;
        expiresAt: number;
        sentCount: number;
        acceptedAt: null | number;
      }>
    >;
    mine: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        _id: Id<"invitations">;
        tenantName: string;
        roles: Array<
          | "admin"
          | "driver"
          | "host"
          | "servicer"
          | "customer"
          | "agent"
          | "spot_owner"
          | "merchant"
          | "platform_admin"
          | "owner"
        >;
        customRoleKeys: Array<string>;
        invitedBy: null | string;
        expiresAt: number;
        app: "admin" | "driver" | "partner" | "servicer" | "customer" | "ops";
        blocked: null | string;
      }>
    >;
    resend: FunctionReference<"mutation", "public", { invitationId: Id<"invitations"> }, { ok: boolean }>;
    revoke: FunctionReference<"mutation", "public", { invitationId: Id<"invitations"> }, { ok: boolean }>;
  };
  markets: {
    scaffoldMarket: FunctionReference<
      "mutation",
      "public",
      {
        locales?: Array<string>;
        countryName?: string;
        dispensePoints?: number;
        country: string;
        currency: string;
        bounds: { ne: { lat: number; lng: number }; sw: { lat: number; lng: number } };
        regionName: string;
        center: { lat: number; lng: number };
      },
      {
        ok: boolean;
        regionId: Id<"serviceRegions">;
        hubId: Id<"nodes">;
        pointIds: Array<string>;
        nodesCreated: number;
      }
    >;
  };
  metrics: {
    opsSnapshot: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      {
        generatedAt: string;
        currency: string;
        tenants: Array<{
          id: string;
          name: string;
          market: string;
          currency: string;
          provider: "lemonsqueezy" | "stripe" | "paypal";
          gmvMinor: number;
          takeRatePct: number;
          activeReservations: number;
          reservations30d: number;
          fulfilmentSlaPct: number;
          ratingAvg: number;
          depositDisputes: number;
          openIncidents: number;
          supply: { agents: number; hosts: number; drivers: number; servicers: number };
          liveSince: string;
        }>;
      }
    >;
  };
  nodes: {
    create: FunctionReference<
      "mutation",
      "public",
      {
        geo: { lat: number; lng: number };
        type: "host" | "locker" | "cafe" | "shop" | "hotel" | "operated" | "warehouse";
        name: string;
        roles: Array<"locker" | "concierge" | "assembly_hub" | "qc_hub" | "dispense_point" | "return_point">;
        serviceRegionId: Id<"serviceRegions">;
        addressFormatted: string;
        trustTier: "trusted" | "sealed_only";
      },
      { ok: boolean; nodeId: Id<"nodes"> }
    >;
    get: FunctionReference<
      "query",
      "public",
      { nodeId: Id<"nodes"> },
      null | {
        _id: Id<"nodes">;
        name: string;
        type: "host" | "locker" | "cafe" | "shop" | "hotel" | "operated" | "warehouse";
        trustTier: "trusted" | "sealed_only";
        roles: Array<"locker" | "concierge" | "assembly_hub" | "qc_hub" | "dispense_point" | "return_point">;
        geo: { lat: number; lng: number };
        addressFormatted: string;
        status: "active" | "paused" | "pending";
        ratingAvg: number;
        ratingCount: number;
        badges: Array<"travellers_choice" | "new" | "eco">;
        discountPct: null | number;
        priceFromMinor: number;
        isPlatformOwned: boolean;
        lockerConfig: null | { bays: number; accessType: "code" | "qr" };
        canDispense: boolean;
        canReceiveReturn: boolean;
        distanceMeters: null | number;
        walkMinutes: null | number;
      }
    >;
    list: FunctionReference<
      "query",
      "public",
      { trustTier?: "trusted" | "sealed_only"; regionId?: Id<"serviceRegions"> },
      Array<{
        _id: Id<"nodes">;
        name: string;
        type: "host" | "locker" | "cafe" | "shop" | "hotel" | "operated" | "warehouse";
        trustTier: "trusted" | "sealed_only";
        roles: Array<"locker" | "concierge" | "assembly_hub" | "qc_hub" | "dispense_point" | "return_point">;
        geo: { lat: number; lng: number };
        addressFormatted: string;
        status: "active" | "paused" | "pending";
        ratingAvg: number;
        ratingCount: number;
        badges: Array<"travellers_choice" | "new" | "eco">;
        discountPct: null | number;
        priceFromMinor: number;
        isPlatformOwned: boolean;
        lockerConfig: null | { bays: number; accessType: "code" | "qr" };
        canDispense: boolean;
        canReceiveReturn: boolean;
        distanceMeters: null | number;
        walkMinutes: null | number;
      }>
    >;
    migrate: FunctionReference<
      "mutation",
      "public",
      Record<string, never>,
      { created: number; totalSpots: number }
    >;
    nearby: FunctionReference<
      "query",
      "public",
      {
        slug?: string;
        tenantId?: Id<"tenants">;
        role?: "locker" | "concierge" | "assembly_hub" | "qc_hub" | "dispense_point" | "return_point";
        limit?: number;
        regionId?: Id<"serviceRegions">;
        origin?: { lat: number; lng: number };
      },
      Array<{
        _id: Id<"nodes">;
        name: string;
        type: "host" | "locker" | "cafe" | "shop" | "hotel" | "operated" | "warehouse";
        trustTier: "trusted" | "sealed_only";
        roles: Array<"locker" | "concierge" | "assembly_hub" | "qc_hub" | "dispense_point" | "return_point">;
        geo: { lat: number; lng: number };
        addressFormatted: string;
        status: "active" | "paused" | "pending";
        ratingAvg: number;
        ratingCount: number;
        badges: Array<"travellers_choice" | "new" | "eco">;
        discountPct: null | number;
        priceFromMinor: number;
        isPlatformOwned: boolean;
        lockerConfig: null | { bays: number; accessType: "code" | "qr" };
        canDispense: boolean;
        canReceiveReturn: boolean;
        distanceMeters: null | number;
        walkMinutes: null | number;
      }>
    >;
    update: FunctionReference<
      "mutation",
      "public",
      {
        name?: string;
        status?: "active" | "paused" | "pending";
        roles?: Array<"locker" | "concierge" | "assembly_hub" | "qc_hub" | "dispense_point" | "return_point">;
        trustTier?: "trusted" | "sealed_only";
        nodeId: Id<"nodes">;
      },
      { ok: boolean }
    >;
  };
  notifications: {
    list: FunctionReference<
      "query",
      "public",
      { limit?: number },
      {
        unread: number;
        items: Array<{
          _id: Id<"notifications">;
          type: string;
          title: string;
          body: string;
          data: Record<string, any>;
          channels: Array<"email" | "push" | "inapp">;
          read: boolean;
          createdAt: number;
        }>;
      }
    >;
    markAllRead: FunctionReference<
      "mutation",
      "public",
      Record<string, never>,
      { ok: boolean; marked: number }
    >;
    markRead: FunctionReference<
      "mutation",
      "public",
      { notificationId: Id<"notifications"> },
      { ok: boolean }
    >;
    unreadCount: FunctionReference<"query", "public", Record<string, never>, number>;
  };
  partner: {
    acceptJob: FunctionReference<
      "mutation",
      "public",
      { reservationId: Id<"reservations"> },
      { ok: boolean }
    >;
    advanceStatus: FunctionReference<
      "mutation",
      "public",
      {
        note?: string;
        reservationId: Id<"reservations">;
        to:
          | "active"
          | "staged"
          | "dispensed"
          | "pending_payment"
          | "confirmed"
          | "assigned_kit"
          | "dispatched"
          | "picked_up"
          | "return_initiated"
          | "returned_sealed"
          | "qc"
          | "returned"
          | "completed"
          | "cancelled"
          | "disputed";
      },
      {
        ok: boolean;
        status:
          | "active"
          | "staged"
          | "dispensed"
          | "pending_payment"
          | "confirmed"
          | "assigned_kit"
          | "dispatched"
          | "picked_up"
          | "return_initiated"
          | "returned_sealed"
          | "qc"
          | "returned"
          | "completed"
          | "cancelled"
          | "disputed";
      }
    >;
    broadcastLocation: FunctionReference<
      "mutation",
      "public",
      { heading?: number; geo: { lat: number; lng: number }; reservationId: Id<"reservations"> },
      { ok: boolean }
    >;
    earnings: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      {
        jobsCompleted: number;
        jobsTotal: number;
        takeRatePct: number;
        byCurrency: Array<{ currency: string; amountMinor: number }>;
      }
    >;
    getJob: FunctionReference<
      "query",
      "public",
      { reservationId: Id<"reservations"> },
      {
        timeline: Array<{
          status:
            | "active"
            | "staged"
            | "dispensed"
            | "pending_payment"
            | "confirmed"
            | "assigned_kit"
            | "dispatched"
            | "picked_up"
            | "return_initiated"
            | "returned_sealed"
            | "qc"
            | "returned"
            | "completed"
            | "cancelled"
            | "disputed";
          at: number;
          note: null | string;
        }>;
        agentLocation: null | {
          geo: { lat: number; lng: number };
          heading: null | number;
          updatedAt: number;
        };
        _id: Id<"reservations">;
        status:
          | "active"
          | "staged"
          | "dispensed"
          | "pending_payment"
          | "confirmed"
          | "assigned_kit"
          | "dispatched"
          | "picked_up"
          | "return_initiated"
          | "returned_sealed"
          | "qc"
          | "returned"
          | "completed"
          | "cancelled"
          | "disputed";
        fulfillmentMode: "spot_pickup" | "delivery" | "locker";
        startAt: number;
        endAt: number;
        currency: string;
        earningsMinor: number;
        tierName: string;
        customerName: null | string;
        regionName: null | string;
        spotName: null | string;
        addressFormatted: null | string;
        destination: null | { lat: number; lng: number };
        agentId: null | Id<"users">;
        assignedToMe: boolean;
        offer: boolean;
        qrCode: null | string;
      }
    >;
    myProfile: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      {
        name: string;
        providerProfile: null | {
          approvedCapabilities?: Array<string>;
          serviceTypes?: Array<"replace" | "laundry" | "repair" | "recycle">;
          vehicle?: string;
          homeNodeId?: Id<"nodes">;
          payoutAccountId?: string;
          ratingSum?: number;
          pausedByOperator?: boolean;
          type: "driver" | "host" | "servicer" | "agent" | "spot";
          status: "active" | "paused" | "pending";
          capabilities: Array<
            | "storage"
            | "delivery"
            | "concierge"
            | "handover"
            | "intake"
            | "pickup"
            | "assembler"
            | "qc_inspector"
            | "dispenser"
            | "receiver"
            | "courier"
          >;
          ratingAvg: number;
          ratingCount: number;
        };
        selectableCapabilities: Array<"storage" | "delivery" | "handover" | "intake" | "pickup">;
      }
    >;
    queue: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        _id: Id<"reservations">;
        status:
          | "active"
          | "staged"
          | "dispensed"
          | "pending_payment"
          | "confirmed"
          | "assigned_kit"
          | "dispatched"
          | "picked_up"
          | "return_initiated"
          | "returned_sealed"
          | "qc"
          | "returned"
          | "completed"
          | "cancelled"
          | "disputed";
        fulfillmentMode: "spot_pickup" | "delivery" | "locker";
        startAt: number;
        endAt: number;
        currency: string;
        earningsMinor: number;
        tierName: string;
        customerName: null | string;
        regionName: null | string;
        spotName: null | string;
        addressFormatted: null | string;
        destination: null | { lat: number; lng: number };
        agentId: null | Id<"users">;
        assignedToMe: boolean;
        offer: boolean;
        qrCode: null | string;
      }>
    >;
    updateProfile: FunctionReference<
      "mutation",
      "public",
      {
        paused?: boolean;
        capabilities?: Array<"storage" | "delivery" | "handover" | "intake" | "pickup">;
        vehicle?: string;
      },
      { ok: boolean }
    >;
  };
  payments: {
    captureDeposit: FunctionReference<
      "mutation",
      "public",
      { amountMinor?: number; reservationId: Id<"reservations"> },
      {
        ok: boolean;
        amountMinor: number;
        provider: "lemonsqueezy" | "stripe" | "paypal";
        mode: "test" | "live";
      }
    >;
    lifecycle: FunctionReference<
      "query",
      "public",
      { reservationId: Id<"reservations"> },
      {
        provider: "lemonsqueezy" | "stripe" | "paypal";
        mode: "test" | "live";
        merchantOfRecord: boolean;
        depositMinor: number;
        currency: string;
        depositState: string;
        ledger: Array<{
          type:
            | "rental"
            | "deposit_hold"
            | "deposit_capture"
            | "deposit_release"
            | "waiver"
            | "refund"
            | "payout"
            | "credit"
            | "tip";
          amountMinor: number;
          status: "pending" | "succeeded" | "failed" | "released" | "captured";
          providerRef: null | string;
          createdAt: number;
        }>;
      }
    >;
  };
  payouts: {
    listForReservation: FunctionReference<
      "query",
      "public",
      { reservationId: Id<"reservations"> },
      Array<{
        _id: Id<"payouts">;
        role: string;
        payeeName: null | string;
        amountMinor: number;
        currency: string;
        status: "pending" | "failed" | "paid";
        createdAt: number;
      }>
    >;
    ratePreview: FunctionReference<
      "query",
      "public",
      { sampleRentalMinor?: number },
      {
        currency: string;
        sampleRentalMinor: number;
        providerType: null | "driver" | "host" | "servicer" | "agent" | "spot";
        capabilities: Array<string>;
        rates: Array<{
          role: string;
          basis: string;
          rule: { kind: "fixed" | "bps"; value: number };
          exampleMinor: number;
        }>;
        sampleDistanceKm: number;
        deliveryGig: null | {
          legType: "delivery" | "pickup";
          distanceKm: number;
          baseMinor: number;
          distanceMinor: number;
          surgeMinor: number;
          minTopUpMinor: number;
          totalMinor: number;
        };
      }
    >;
    settle: FunctionReference<
      "mutation",
      "public",
      { reservationId: Id<"reservations"> },
      { ok: boolean; created: Array<{ role: string; amountMinor: number }> }
    >;
  };
  pricing: {
    componentPricing: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        tierId: Id<"tiers">;
        tierName: string;
        components: Array<{
          componentType: "bag" | "clothing" | "footwear";
          dailyMinor: number;
          buyoutMinor: number;
          depositMinor: number;
          replacementMinor: number;
          configured: boolean;
        }>;
      }>
    >;
    listSkus: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        _id: Id<"kitSkus">;
        tierId: Id<"tiers">;
        tierName: string;
        sizeCode: string;
        variantKey: string;
        displayName: string;
        sealable: boolean;
        active: boolean;
      }>
    >;
    quoteModular: FunctionReference<
      "query",
      "public",
      {
        protectionOptIn?: boolean;
        applyCredit?: boolean;
        days: number;
        tierId: Id<"tiers">;
        componentChoices: { bag?: "rent" | "keep"; clothing?: "rent" | "keep"; footwear?: "rent" | "keep" };
      },
      {
        days: number;
        kitFeeMinor: number;
        protectionMinor: number;
        components: Array<{
          component: "bag" | "clothing" | "footwear";
          choice: "rent" | "keep";
          autoConvertedToKeep: boolean;
          chargeMinor: number;
          depositMinor: number;
        }>;
        componentChargeMinor: number;
        depositMinor: number;
        creditAppliedMinor: number;
        totalMinor: number;
        buyoutAutoConverted: Array<"bag" | "clothing" | "footwear">;
      }
    >;
    setComponentPricing: FunctionReference<
      "mutation",
      "public",
      {
        tierId: Id<"tiers">;
        depositMinor: number;
        componentType: "bag" | "clothing" | "footwear";
        dailyMinor: number;
        buyoutMinor: number;
        replacementMinor: number;
      },
      { ok: boolean }
    >;
    skusForTier: FunctionReference<
      "query",
      "public",
      { tierId: Id<"tiers"> },
      Array<{ _id: Id<"kitSkus">; sizeCode: string; variantKey: string; displayName: string }>
    >;
  };
  privacy: {
    deleteMyAccount: FunctionReference<
      "mutation",
      "public",
      Record<string, never>,
      { ok: boolean; deleted: Record<string, number>; retainedForRecords: number }
    >;
    exportMyData: FunctionReference<
      "mutation",
      "public",
      Record<string, never>,
      {
        exportedAt: number;
        account: {
          _id: Id<"users">;
          name: null | string;
          email: null | string;
          emailVerified: boolean;
          verifiedEmails: Array<{ email: string; isPrimary: boolean }>;
          phone: null | string;
          locale: string;
          roles: Array<
            | "admin"
            | "driver"
            | "host"
            | "servicer"
            | "customer"
            | "agent"
            | "spot_owner"
            | "merchant"
            | "platform_admin"
            | "owner"
          >;
          customRoleKeys: Array<string>;
          providerProfile: null | {
            approvedCapabilities?: Array<string>;
            serviceTypes?: Array<"replace" | "laundry" | "repair" | "recycle">;
            vehicle?: string;
            homeNodeId?: Id<"nodes">;
            payoutAccountId?: string;
            ratingSum?: number;
            pausedByOperator?: boolean;
            type: "driver" | "host" | "servicer" | "agent" | "spot";
            status: "active" | "paused" | "pending";
            capabilities: Array<
              | "storage"
              | "delivery"
              | "concierge"
              | "handover"
              | "intake"
              | "pickup"
              | "assembler"
              | "qc_inspector"
              | "dispenser"
              | "receiver"
              | "courier"
            >;
            ratingAvg: number;
            ratingCount: number;
          };
          signInMethods: Array<string>;
          marketingOptIn: boolean;
          referralCode: string;
          walletCreditMinor: number;
          createdAt: number;
          lastSignInAt: null | number;
          sessions: { count: number; lastActiveAt: null | number };
        };
        addresses: Array<{
          _id: Id<"addresses">;
          _creationTime: number;
          placeId?: string;
          components?: Record<string, string>;
          geo: { lat: number; lng: number };
          userId: Id<"users">;
          label: string;
          formatted: string;
          isDefault: boolean;
        }>;
        reservations: Array<{
          _id: Id<"reservations">;
          _creationTime: number;
          sizeCode?: string;
          variantKey?: string;
          skuId?: Id<"kitSkus">;
          spotId?: Id<"spots">;
          qrCode?: string;
          physicalKitId?: Id<"physicalKits">;
          deliveryAddressId?: Id<"addresses">;
          deliveryTime?: string;
          returnTime?: string;
          notes?: string;
          deliveryFeeMinor?: number;
          tipMinor?: number;
          deliveryDistanceKm?: number;
          addOnIds?: Array<Id<"addOns">>;
          addOnsMinor?: number;
          paymentIntentId?: string;
          depositHoldId?: string;
          agentId?: Id<"users">;
          returnRegionId?: Id<"serviceRegions">;
          handlerUserId?: Id<"users">;
          handlerSpotId?: Id<"spots">;
          returnerUserId?: Id<"users">;
          returnSpotId?: Id<"spots">;
          deliveryDriverId?: Id<"users">;
          returnDriverId?: Id<"users">;
          serviceJobId?: Id<"serviceJobs">;
          fulfilmentModeV2?: "order_ahead" | "instant" | "concierge";
          isDelivery?: boolean;
          componentChoices?: {
            bag?: "rent" | "keep";
            clothing?: "rent" | "keep";
            footwear?: "rent" | "keep";
          };
          buyoutAutoConverted?: Array<"bag" | "clothing" | "footwear">;
          pricingV2?: {
            currency: string;
            depositMinor: number;
            totalMinor: number;
            kitFeeMinor: number;
            protectionMinor: number;
            componentChargeMinor: number;
          };
          protectionOptIn?: boolean;
          outboundCustodyOk?: boolean;
          returnCustodyOk?: boolean;
          dispenseNodeId?: Id<"nodes">;
          returnNodeId?: Id<"nodes">;
          lockerAccessCode?: string;
          clientRequestId?: string;
          status:
            | "active"
            | "staged"
            | "dispensed"
            | "pending_payment"
            | "confirmed"
            | "assigned_kit"
            | "dispatched"
            | "picked_up"
            | "return_initiated"
            | "returned_sealed"
            | "qc"
            | "returned"
            | "completed"
            | "cancelled"
            | "disputed";
          tenantId: Id<"tenants">;
          createdAt: number;
          userId: Id<"users">;
          currency: string;
          serviceRegionId: Id<"serviceRegions">;
          tierId: Id<"tiers">;
          depositMinor: number;
          quantity: number;
          fulfillmentMode: "spot_pickup" | "delivery" | "locker";
          startAt: number;
          endAt: number;
          variationSelections: Array<{ kitItemId: Id<"kitItems">; selections: Record<string, string> }>;
          rentalMinor: number;
          waiverMinor: number;
          discountMinor: number;
          creditAppliedMinor: number;
          totalMinor: number;
          timeline: Array<{
            note?: string;
            byUserId?: Id<"users">;
            at: number;
            status:
              | "active"
              | "staged"
              | "dispensed"
              | "pending_payment"
              | "confirmed"
              | "assigned_kit"
              | "dispatched"
              | "picked_up"
              | "return_initiated"
              | "returned_sealed"
              | "qc"
              | "returned"
              | "completed"
              | "cancelled"
              | "disputed";
          }>;
        }>;
        payments: Array<{
          _id: Id<"payments">;
          _creationTime: number;
          providerRef?: string;
          type:
            | "rental"
            | "deposit_hold"
            | "deposit_capture"
            | "deposit_release"
            | "waiver"
            | "refund"
            | "payout"
            | "credit"
            | "tip";
          status: "pending" | "succeeded" | "failed" | "released" | "captured";
          createdAt: number;
          currency: string;
          reservationId: Id<"reservations">;
          provider: "lemonsqueezy" | "stripe" | "paypal" | "wallet" | "cash";
          amountMinor: number;
        }>;
        payouts: Array<{
          _id: Id<"payouts">;
          _creationTime: number;
          payeeUserId?: Id<"users">;
          status: "pending" | "failed" | "paid";
          tenantId: Id<"tenants">;
          createdAt: number;
          currency: string;
          reservationId: Id<"reservations">;
          amountMinor: number;
          payeeRole: string;
        }>;
        protectionClaims: Array<{
          _id: Id<"protectionClaims">;
          _creationTime: number;
          payoutMinor?: number;
          decidedByUserId?: Id<"users">;
          decidedAt?: number;
          type: "lost" | "stolen" | "damaged";
          status: "open" | "approved" | "denied";
          tenantId: Id<"tenants">;
          createdAt: number;
          userId: Id<"users">;
          reservationId: Id<"reservations">;
          amountClaimedMinor: number;
          evidencePhotoIds: Array<string>;
        }>;
        reviews: Array<{
          _id: Id<"reviews">;
          _creationTime: number;
          reservationId?: Id<"reservations">;
          text?: string;
          agentResponse?: string;
          hidden?: boolean;
          tenantId: Id<"tenants">;
          createdAt: number;
          userId: Id<"users">;
          photos: Array<Id<"_storage">>;
          subjectType: "driver" | "servicer" | "agent" | "spot" | "experience";
          subjectId: string;
          stars: number;
        }>;
        favorites: Array<{
          _id: Id<"favorites">;
          _creationTime: number;
          userId: Id<"users">;
          subjectType: "agent" | "spot" | "brand";
          subjectId: string;
        }>;
        notifications: Array<{
          _id: Id<"notifications">;
          _creationTime: number;
          data?: Record<string, any>;
          readAt?: number;
          type: string;
          createdAt: number;
          userId: Id<"users">;
          body: string;
          title: string;
          channels: Array<"email" | "push" | "inapp">;
        }>;
        chatMessages: Array<{ reservationId: Id<"reservations">; body: string; createdAt: number }>;
        ugcShares: Array<{
          _id: Id<"ugcShares">;
          _creationTime: number;
          brandId?: Id<"brands">;
          text?: string;
          status: "prompted" | "shared" | "rewarded";
          tenantId: Id<"tenants">;
          createdAt: number;
          userId: Id<"users">;
          reservationId: Id<"reservations">;
          rewardMinor: number;
        }>;
        subscriptions: Array<{
          _id: Id<"subscriptions">;
          _creationTime: number;
          providerSubscriptionId?: string;
          currentPeriodEnd?: number;
          status: "active" | "cancelled" | "trialing" | "past_due";
          tenantId: Id<"tenants">;
          createdAt: number;
          userId: Id<"users">;
          provider: "lemonsqueezy" | "stripe" | "paypal";
          plan: string;
        }>;
        blocks: Array<{
          _id: Id<"blocks">;
          _creationTime: number;
          tenantId: Id<"tenants">;
          createdAt: number;
          blockerId: Id<"users">;
          blockedId: Id<"users">;
        }>;
        reports: Array<{
          _id: Id<"reports">;
          _creationTime: number;
          reservationId?: Id<"reservations">;
          note?: string;
          handledByUserId?: Id<"users">;
          handledAt?: number;
          status: "open" | "actioned" | "dismissed";
          tenantId: Id<"tenants">;
          createdAt: number;
          subjectType: "chat_message" | "review" | "user";
          subjectId: string;
          reporterUserId: Id<"users">;
          reason: string;
        }>;
        referrals: {
          made: Array<{
            _id: Id<"referrals">;
            _creationTime: number;
            provider?: "lemonsqueezy" | "stripe" | "paypal";
            refereeUserId?: Id<"users">;
            status: "pending" | "credited" | "expired";
            tenantId: Id<"tenants">;
            createdAt: number;
            currency: string;
            code: string;
            referrerUserId: Id<"users">;
            rewardMinor: number;
          }>;
          received: Array<{
            _id: Id<"referrals">;
            _creationTime: number;
            provider?: "lemonsqueezy" | "stripe" | "paypal";
            refereeUserId?: Id<"users">;
            status: "pending" | "credited" | "expired";
            tenantId: Id<"tenants">;
            createdAt: number;
            currency: string;
            code: string;
            referrerUserId: Id<"users">;
            rewardMinor: number;
          }>;
        };
        invitations: Array<{
          roles: Array<
            | "admin"
            | "driver"
            | "host"
            | "servicer"
            | "customer"
            | "agent"
            | "spot_owner"
            | "merchant"
            | "platform_admin"
            | "owner"
          >;
          status: "pending" | "accepted" | "revoked";
          createdAt: number;
          acceptedAt: null | number;
        }>;
        files: Array<{
          purpose:
            | "avatar"
            | "review_photo"
            | "chat_attachment"
            | "custody_photo"
            | "claim_photo"
            | "brand_asset"
            | "catalogue_asset"
            | "theme_asset";
          contentType: string;
          size: number;
          createdAt: number;
        }>;
      }
    >;
  };
  protection: {
    decideClaim: FunctionReference<
      "mutation",
      "public",
      { claimId: Id<"protectionClaims">; approve: boolean },
      { ok: boolean; status: "approved" | "denied"; payoutMinor: number }
    >;
    fileClaim: FunctionReference<
      "mutation",
      "public",
      {
        evidencePhotoIds?: Array<string>;
        type: "lost" | "stolen" | "damaged";
        reservationId: Id<"reservations">;
        amountClaimedMinor: number;
      },
      { claimId: Id<"protectionClaims"> }
    >;
    listAll: FunctionReference<
      "query",
      "public",
      { status?: "open" | "approved" | "denied" },
      Array<{
        _id: Id<"protectionClaims">;
        reservationId: Id<"reservations">;
        type: "lost" | "stolen" | "damaged";
        status: "open" | "approved" | "denied";
        amountClaimedMinor: number;
        payoutMinor: null | number;
        currency: string;
        customerName: string;
        tierName: string;
        evidenceCount: number;
        createdAt: number;
      }>
    >;
    myClaims: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        _id: Id<"protectionClaims">;
        reservationId: Id<"reservations">;
        type: "lost" | "stolen" | "damaged";
        status: "open" | "approved" | "denied";
        amountClaimedMinor: number;
        payoutMinor: null | number;
        createdAt: number;
        decidedAt: null | number;
      }>
    >;
  };
  referral: {
    myReferral: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      {
        code: string;
        currency: string;
        walletCreditMinor: number;
        rewardMinor: number;
        enabled: boolean;
        invitedCount: number;
        earnedMinor: number;
      }
    >;
    redeem: FunctionReference<
      "mutation",
      "public",
      { code: string },
      { ok: false; reason: "UNKNOWN_CODE" } | { ok: true; creditMinor: number; currency: string }
    >;
  };
  regions: {
    get: FunctionReference<
      "query",
      "public",
      { regionId: Id<"serviceRegions"> },
      {
        _id: Id<"serviceRegions">;
        _creationTime: number;
        cityName?: string;
        geofence?: Array<{ lat: number; lng: number }>;
        name: string;
        active: boolean;
        tenantId: Id<"tenants">;
        centerGeo: { lat: number; lng: number };
        country: string;
        currency: string;
        bounds: { ne: { lat: number; lng: number }; sw: { lat: number; lng: number } };
        locales: Array<string>;
      }
    >;
    list: FunctionReference<
      "query",
      "public",
      { slug?: string; tenantId?: Id<"tenants"> },
      Array<{
        _id: Id<"serviceRegions">;
        name: string;
        cityName: string;
        country: string;
        currency: string;
        centerGeo: { lat: number; lng: number };
        bounds: { ne: { lat: number; lng: number }; sw: { lat: number; lng: number } };
        geofence: null | Array<{ lat: number; lng: number }>;
        locales: Array<string>;
        active: boolean;
        spotCount: number;
        priceFromMinor: number;
      }>
    >;
  };
  reports: {
    listOpen: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        _id: Id<"reports">;
        subjectType: "chat_message" | "review" | "user";
        subjectId: string;
        reservationId: null | Id<"reservations">;
        reason: string;
        note: null | string;
        preview: null | string;
        reporterName: string;
        createdAt: number;
      }>
    >;
    report: FunctionReference<
      "mutation",
      "public",
      {
        reservationId?: Id<"reservations">;
        note?: string;
        subjectType: "chat_message" | "review" | "user";
        subjectId: string;
        reason: string;
      },
      { ok: boolean; reportId: Id<"reports"> }
    >;
    resolve: FunctionReference<
      "mutation",
      "public",
      { action: "hide" | "dismiss"; reportId: Id<"reports"> },
      { ok: boolean }
    >;
  };
  reservations: {
    cancel: FunctionReference<
      "mutation",
      "public",
      { reservationId: Id<"reservations"> },
      {
        ok: boolean;
        chargeableDays: number;
        fullDays: number;
        retainedChargeMinor: number;
        cashRefundMinor: number;
        depositReleaseMinor: number;
        creditRestoredMinor: number;
        currency: string;
      }
    >;
    createReservation: FunctionReference<
      "mutation",
      "public",
      {
        quantity?: number;
        spotId?: Id<"spots">;
        deliveryAddressId?: Id<"addresses">;
        notes?: string;
        addOnIds?: Array<Id<"addOns">>;
        returnRegionId?: Id<"serviceRegions">;
        handlerSpotId?: Id<"spots">;
        returnSpotId?: Id<"spots">;
        deliveryDriverId?: Id<"users">;
        clientRequestId?: string;
        waiver?: boolean;
        applyCredit?: boolean;
        discountCode?: string;
        tierId: Id<"tiers">;
        fulfillmentMode: "spot_pickup" | "delivery" | "locker";
        startAt: number;
        endAt: number;
      },
      {
        reservationId: Id<"reservations">;
        totalMinor: number;
        depositMinor: number;
        currency: string;
        provider: null | "lemonsqueezy" | "stripe" | "paypal" | "wallet" | "cash";
        testMode: boolean;
        mode: "test" | "live";
        repeated: boolean;
      }
    >;
    listMine: FunctionReference<
      "query",
      "public",
      { limit?: number },
      Array<{
        _id: Id<"reservations">;
        status:
          | "active"
          | "staged"
          | "dispensed"
          | "pending_payment"
          | "confirmed"
          | "assigned_kit"
          | "dispatched"
          | "picked_up"
          | "return_initiated"
          | "returned_sealed"
          | "qc"
          | "returned"
          | "completed"
          | "cancelled"
          | "disputed";
        fulfillmentMode: "spot_pickup" | "delivery" | "locker";
        startAt: number;
        endAt: number;
        totalMinor: number;
        depositMinor: number;
        currency: string;
        qrCode: null | string;
        tierName: null | string;
        tierLevel: null | number;
        regionName: null | string;
        spotName: null | string;
      }>
    >;
    priceQuote: FunctionReference<
      "query",
      "public",
      {
        quantity?: number;
        spotId?: Id<"spots">;
        fulfillmentMode?: "spot_pickup" | "delivery" | "locker";
        deliveryAddressId?: Id<"addresses">;
        addOnIds?: Array<Id<"addOns">>;
        waiver?: boolean;
        applyCredit?: boolean;
        discountCode?: string;
        tierId: Id<"tiers">;
        startAt: number;
        endAt: number;
      },
      {
        currency: string;
        appliedCode: null | { code: string; kind: "fixed" | "percent"; value: number };
        appliedAddOnIds: Array<Id<"addOns">>;
        tier: {
          _id: Id<"tiers">;
          level: number;
          name: string;
          dailyPriceMinor: number;
          depositMinor: number;
        };
        days: number;
        quantity: number;
        rentalMinor: number;
        discountMinor: number;
        waiverMinor: number;
        deliveryFeeMinor: number;
        addOnsMinor: number;
        depositMinor: number;
        creditAppliedMinor: number;
        totalMinor: number;
      }
    >;
    tipDriver: FunctionReference<
      "mutation",
      "public",
      { reservationId: Id<"reservations">; amountMinor: number },
      { ok: boolean; tipMinor: number }
    >;
    tracking: FunctionReference<
      "query",
      "public",
      { reservationId: Id<"reservations"> },
      {
        _id: Id<"reservations">;
        status:
          | "active"
          | "staged"
          | "dispensed"
          | "pending_payment"
          | "confirmed"
          | "assigned_kit"
          | "dispatched"
          | "picked_up"
          | "return_initiated"
          | "returned_sealed"
          | "qc"
          | "returned"
          | "completed"
          | "cancelled"
          | "disputed";
        fulfillmentMode: "spot_pickup" | "delivery" | "locker";
        currency: string;
        qrCode: null | string;
        tierName: string;
        regionName: null | string;
        regionCenter: null | { lat: number; lng: number };
        spotName: null | string;
        addressFormatted: null | string;
        destination: null | { lat: number; lng: number };
        moverName: null | string;
        moverId: null | Id<"users">;
        spotId: null | Id<"spots">;
        moverKind: null | string;
        moverLocation: null | {
          geo: { lat: number; lng: number };
          heading: null | number;
          updatedAt: number;
        };
        journey: {
          handoverName: null | string;
          deliveryDriverName: null | string;
          returnPointName: null | string;
          returnRegionName: null | string;
          servicerName: null | string;
          crossCity: boolean;
        };
        deposit: { minor: number; currency: string; state: string };
        tipMinor: number;
        timeline: Array<{
          status:
            | "active"
            | "staged"
            | "dispensed"
            | "pending_payment"
            | "confirmed"
            | "assigned_kit"
            | "dispatched"
            | "picked_up"
            | "return_initiated"
            | "returned_sealed"
            | "qc"
            | "returned"
            | "completed"
            | "cancelled"
            | "disputed";
          at: number;
          note: null | string;
        }>;
      }
    >;
  };
  reviews: {
    create: FunctionReference<
      "mutation",
      "public",
      {
        text?: string;
        reservationId: Id<"reservations">;
        subjectType: "driver" | "servicer" | "agent" | "spot" | "experience";
        subjectId: string;
        stars: number;
      },
      { ok: boolean; reviewId: Id<"reviews"> }
    >;
    listForSubject: FunctionReference<
      "query",
      "public",
      {
        limit?: number;
        subjectType: "driver" | "servicer" | "agent" | "spot" | "experience";
        subjectId: string;
      },
      {
        reviews: Array<{
          _id: Id<"reviews">;
          stars: number;
          text: null | string;
          photos: number;
          agentResponse: null | string;
          authorName: string;
          createdAt: number;
        }>;
        count: number;
        averageStars: number;
      }
    >;
    rateableForReservation: FunctionReference<
      "query",
      "public",
      { reservationId: Id<"reservations"> },
      Array<{
        alreadyRated: boolean;
        canRate: boolean;
        subjectType: "driver" | "servicer" | "agent" | "spot" | "experience";
        subjectId: string;
        kind: string;
        name: string;
        ratingAvg: number;
        ratingCount: number;
      }>
    >;
    remove: FunctionReference<"mutation", "public", { reviewId: Id<"reviews"> }, { ok: boolean }>;
  };
  safety: {
    block: FunctionReference<
      "mutation",
      "public",
      { reservationId: Id<"reservations">; targetUserId: Id<"users"> },
      { ok: boolean; blockId: Id<"blocks"> }
    >;
    myBlocks: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{ blockId: Id<"blocks">; blockedId: Id<"users">; name: string; createdAt: number }>
    >;
    unblock: FunctionReference<"mutation", "public", { targetUserId: Id<"users"> }, { ok: boolean }>;
  };
  servicer: {
    completeJob: FunctionReference<
      "mutation",
      "public",
      {
        notes?: string;
        qualityPassed: boolean;
        outcome: "laundered_returned" | "recycled" | "disposed" | "returned_to_brand";
        jobId: Id<"serviceJobs">;
      },
      { ok: boolean; outcome: "laundered_returned" | "recycled" | "disposed" | "returned_to_brand" }
    >;
    earnings: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      { jobsPaid: number; byCurrency: Array<{ currency: string; amountMinor: number }> }
    >;
    getJob: FunctionReference<
      "query",
      "public",
      { jobId: Id<"serviceJobs"> },
      {
        _id: Id<"serviceJobs">;
        type: "replace" | "laundry" | "repair" | "recycle" | "qc_return";
        status: "completed" | "requested" | "in_progress";
        qualityPassed: null | boolean;
        outcome: null | "laundered_returned" | "recycled" | "disposed" | "returned_to_brand";
        inspectionNotes: null | string;
        qrCode: string;
        kitState:
          | "available"
          | "reserved"
          | "out"
          | "returned_dirty"
          | "in_stock"
          | "assembling"
          | "sealed_staged"
          | "dispensed"
          | "in_use"
          | "returning"
          | "received_sealed"
          | "in_qc"
          | "servicing"
          | "retired";
        tierName: string;
        currency: string;
        rentalMinor: number;
        assignedToMe: boolean;
        createdAt: number;
      }
    >;
    queue: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{
        _id: Id<"serviceJobs">;
        type: "replace" | "laundry" | "repair" | "recycle" | "qc_return";
        status: "completed" | "requested" | "in_progress";
        qualityPassed: null | boolean;
        outcome: null | "laundered_returned" | "recycled" | "disposed" | "returned_to_brand";
        inspectionNotes: null | string;
        qrCode: string;
        kitState:
          | "available"
          | "reserved"
          | "out"
          | "returned_dirty"
          | "in_stock"
          | "assembling"
          | "sealed_staged"
          | "dispensed"
          | "in_use"
          | "returning"
          | "received_sealed"
          | "in_qc"
          | "servicing"
          | "retired";
        tierName: string;
        currency: string;
        rentalMinor: number;
        assignedToMe: boolean;
        createdAt: number;
      }>
    >;
    startJob: FunctionReference<"mutation", "public", { jobId: Id<"serviceJobs"> }, { ok: boolean }>;
  };
  spots: {
    get: FunctionReference<
      "query",
      "public",
      { origin?: { lat: number; lng: number }; spotId: Id<"spots"> },
      {
        photoUrls: Array<string>;
        hours: {
          open24h: boolean;
          days: Array<{ closed?: boolean; open?: string; close?: string; day: number }>;
        };
        onlineBookingRequired: boolean;
        region: null | { _id: Id<"serviceRegions">; name: string; currency: string; country: string };
        reviews: Array<{
          _id: Id<"reviews">;
          stars: number;
          text: null | string;
          authorName: string;
          createdAt: number;
        }>;
        _id: Id<"spots">;
        serviceRegionId: Id<"serviceRegions">;
        name: string;
        type: "host" | "locker" | "cafe" | "shop" | "hotel" | "operated";
        description: null | string;
        photoUrl: null | string;
        geo: { lat: number; lng: number };
        addressFormatted: string;
        status: "active" | "paused" | "pending";
        badges: Array<"travellers_choice" | "new" | "eco">;
        discountPct: null | number;
        priceFromMinor: number;
        ratingAvg: number;
        ratingCount: number;
        open24h: boolean;
        openNow: boolean;
        distanceMeters: number;
        walkMinutes: number;
        availableByTier: Array<{ tierId: Id<"tiers">; level: null | number; available: number }>;
      }
    >;
    nearby: FunctionReference<
      "query",
      "public",
      {
        limit?: number;
        tierLevel?: number;
        origin?: { lat: number; lng: number };
        openNow?: boolean;
        regionId: Id<"serviceRegions">;
      },
      Array<{
        _id: Id<"spots">;
        serviceRegionId: Id<"serviceRegions">;
        name: string;
        type: "host" | "locker" | "cafe" | "shop" | "hotel" | "operated";
        description: null | string;
        photoUrl: null | string;
        geo: { lat: number; lng: number };
        addressFormatted: string;
        status: "active" | "paused" | "pending";
        badges: Array<"travellers_choice" | "new" | "eco">;
        discountPct: null | number;
        priceFromMinor: number;
        ratingAvg: number;
        ratingCount: number;
        open24h: boolean;
        openNow: boolean;
        distanceMeters: number;
        walkMinutes: number;
        availableByTier: Array<{ tierId: Id<"tiers">; level: null | number; available: number }>;
      }>
    >;
    ranked: FunctionReference<
      "query",
      "public",
      {
        purpose?: "handover" | "return";
        limit?: number;
        tierLevel?: number;
        origin?: { lat: number; lng: number };
        regionId: Id<"serviceRegions">;
      },
      Array<{
        rank: number;
        hasTierStock: boolean;
        score: number;
        _id: Id<"spots">;
        serviceRegionId: Id<"serviceRegions">;
        name: string;
        type: "host" | "locker" | "cafe" | "shop" | "hotel" | "operated";
        description: null | string;
        photoUrl: null | string;
        geo: { lat: number; lng: number };
        addressFormatted: string;
        status: "active" | "paused" | "pending";
        badges: Array<"travellers_choice" | "new" | "eco">;
        discountPct: null | number;
        priceFromMinor: number;
        ratingAvg: number;
        ratingCount: number;
        open24h: boolean;
        openNow: boolean;
        distanceMeters: number;
        walkMinutes: number;
        availableByTier: Array<{ tierId: Id<"tiers">; level: null | number; available: number }>;
      }>
    >;
    searchByRadius: FunctionReference<
      "query",
      "public",
      {
        slug?: string;
        tenantId?: Id<"tenants">;
        limit?: number;
        center: { lat: number; lng: number };
        radiusMeters: number;
      },
      Array<{
        _id: Id<"spots">;
        serviceRegionId: Id<"serviceRegions">;
        name: string;
        type: "host" | "locker" | "cafe" | "shop" | "hotel" | "operated";
        description: null | string;
        photoUrl: null | string;
        geo: { lat: number; lng: number };
        addressFormatted: string;
        status: "active" | "paused" | "pending";
        badges: Array<"travellers_choice" | "new" | "eco">;
        discountPct: null | number;
        priceFromMinor: number;
        ratingAvg: number;
        ratingCount: number;
        open24h: boolean;
        openNow: boolean;
        distanceMeters: number;
        walkMinutes: number;
        availableByTier: Array<{ tierId: Id<"tiers">; level: null | number; available: number }>;
      }>
    >;
  };
  storage: {
    generateUploadUrl: FunctionReference<
      "mutation",
      "public",
      {
        purpose:
          | "avatar"
          | "review_photo"
          | "chat_attachment"
          | "custody_photo"
          | "claim_photo"
          | "brand_asset"
          | "catalogue_asset"
          | "theme_asset";
      },
      { url: string; maxBytes: number; contentTypes: Array<string> }
    >;
    register: FunctionReference<
      "mutation",
      "public",
      {
        storageId: Id<"_storage">;
        purpose:
          | "avatar"
          | "review_photo"
          | "chat_attachment"
          | "custody_photo"
          | "claim_photo"
          | "brand_asset"
          | "catalogue_asset"
          | "theme_asset";
      },
      { storageId: Id<"_storage">; contentType: string; size: number }
    >;
    url: FunctionReference<"query", "public", { storageId: Id<"_storage"> }, null | string>;
  };
  tenants: {
    getCurrent: FunctionReference<
      "query",
      "public",
      { slug?: string; tenantId?: Id<"tenants"> },
      {
        _id: Id<"tenants">;
        name: string;
        slug: string;
        brandMode: "standalone" | "whitelabel";
        theme: null | {
          tokens?: Record<string, string>;
          typography?: { fontFamily?: string; headingFontFamily?: string };
          buttonStyle?: "pill" | "rounded" | "square";
          logos?: {
            wordmarkUrl?: string;
            iconUrl?: string;
            splashLogoUrl?: string;
            faviconUrl?: string;
            wordmarkStorageId?: Id<"_storage">;
            iconStorageId?: Id<"_storage">;
            splashLogoStorageId?: Id<"_storage">;
          };
        };
        defaultLocale: string;
        supportedLocales: Array<string>;
        defaultCurrency: string;
        featureFlags: Record<string, boolean>;
        fulfillmentModes: Array<"spot_pickup" | "delivery" | "locker">;
        enabledCountries: Array<string>;
        payments: {
          activeProvider: "lemonsqueezy" | "stripe" | "paypal";
          merchantOfRecord: boolean;
          subscriptionsEnabled: boolean;
          discountCodesEnabled: boolean;
          referralsEnabled: boolean;
        };
        status: "active" | "paused";
      }
    >;
    getTheme: FunctionReference<
      "query",
      "public",
      { slug?: string; tenantId?: Id<"tenants"> },
      {
        tenantId: Id<"tenants">;
        brandName: string;
        theme: null | {
          tokens?: Record<string, string>;
          typography?: { fontFamily?: string; headingFontFamily?: string };
          buttonStyle?: "pill" | "rounded" | "square";
          logos?: {
            wordmarkUrl?: string;
            iconUrl?: string;
            splashLogoUrl?: string;
            faviconUrl?: string;
            wordmarkStorageId?: Id<"_storage">;
            iconStorageId?: Id<"_storage">;
            splashLogoStorageId?: Id<"_storage">;
          };
        };
        buttonStyle: "pill" | "rounded" | "square";
        defaultLocale: string;
        supportedLocales: Array<string>;
        defaultCurrency: string;
      }
    >;
  };
  ugc: {
    recordShare: FunctionReference<
      "mutation",
      "public",
      { brandId?: Id<"brands">; text?: string; reservationId: Id<"reservations"> },
      { ok: boolean; alreadyRewarded: boolean; rewardMinor: number }
    >;
    requestShare: FunctionReference<
      "mutation",
      "public",
      { reservationId: Id<"reservations"> },
      {
        shareId: Id<"ugcShares">;
        status: "prompted" | "shared" | "rewarded";
        rewardMinor: number;
        currency: string;
      }
    >;
  };
  users: {
    joinTenant: FunctionReference<"mutation", "public", { slug: string }, { ok: boolean; moved: boolean }>;
    me: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      null | {
        avatarUrl: null | string;
        phone: null | string;
        tenant: null | { _id: Id<"tenants">; slug: string; name: string };
        walletCurrency: string;
        signInMethods: Array<string>;
        permissions: Array<string>;
        isPlatformStaff: boolean;
        pendingInvitations: number;
        _id: Id<"users">;
        name: null | string;
        email: null | string;
        emailVerified: boolean;
        locale: string;
        roles: Array<
          | "admin"
          | "driver"
          | "host"
          | "servicer"
          | "customer"
          | "agent"
          | "spot_owner"
          | "merchant"
          | "platform_admin"
          | "owner"
        >;
        customRoleKeys: Array<string>;
        isDemo: boolean;
        avatarStorageId: null | Id<"_storage">;
        providerProfile: null | {
          approvedCapabilities?: Array<string>;
          serviceTypes?: Array<"replace" | "laundry" | "repair" | "recycle">;
          vehicle?: string;
          homeNodeId?: Id<"nodes">;
          payoutAccountId?: string;
          ratingSum?: number;
          pausedByOperator?: boolean;
          type: "driver" | "host" | "servicer" | "agent" | "spot";
          status: "active" | "paused" | "pending";
          capabilities: Array<
            | "storage"
            | "delivery"
            | "concierge"
            | "handover"
            | "intake"
            | "pickup"
            | "assembler"
            | "qc_inspector"
            | "dispenser"
            | "receiver"
            | "courier"
          >;
          ratingAvg: number;
          ratingCount: number;
        };
        walletCreditMinor: number;
        referralCode: string;
        marketingOptIn: boolean;
        createdAt: number;
      }
    >;
    mySessions: FunctionReference<
      "query",
      "public",
      Record<string, never>,
      Array<{ current: boolean; signedInAt: number; lastActiveAt: number }>
    >;
    removeAvatar: FunctionReference<"mutation", "public", Record<string, never>, { ok: boolean }>;
    setAvatar: FunctionReference<"mutation", "public", { storageId: Id<"_storage"> }, { ok: boolean }>;
    signOutEverywhere: FunctionReference<
      "mutation",
      "public",
      Record<string, never>,
      { ok: boolean; sessionsEnded: number }
    >;
    syncEmail: FunctionReference<"mutation", "public", Record<string, never>, { email: null | string }>;
    updateProfile: FunctionReference<
      "mutation",
      "public",
      { name?: string; phone?: null | string; locale?: string; marketingOptIn?: boolean },
      { ok: boolean }
    >;
  };
};
