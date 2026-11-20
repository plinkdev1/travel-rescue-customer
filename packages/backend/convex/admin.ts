/**
 * Admin / Merchant console API.
 *
 * Every function here is a staff function: the caller is the signed-in account,
 * must hold the stated permission in their own tenant, and only ever reads or
 * writes records of that tenant. There is no tenant or actor argument anywhere.
 * Every write is validated field by field and leaves an audit entry naming the
 * real caller. Secrets (integration keys) are encrypted at rest and never
 * returned.
 */
import { ConvexError, v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { displayName, getInTenant, notFound } from "./lib/access";
import { normalizeCode } from "./discounts";
import { deploymentChecks, emailDelivery, socialProviderConfigured } from "./lib/env";
import { DEFAULT_FEE_CONFIG, type FeeRule } from "./lib/fees";
import { staffMutation, staffQuery } from "./lib/functions";
import { endAllSessions, sessionSummary } from "./lib/identity";
import { runPaymentOp } from "./lib/paymentAdapter";
import {
  assertSinglePaymentProvider,
  normalizePaymentConfig,
  PAYMENT_PROVIDERS,
  PROVIDER_CAPABILITIES,
  type PaymentProvider,
} from "./lib/payments";
import {
  assertCanDelegatePermissions,
  assertCanGrantRoles,
  isSystemRole,
  isValidCustomRoleKey,
  PERMISSIONS,
} from "./lib/rbac";
import { assertTransition } from "./lib/reservationStateMachine";
import { encryptSecret, integrationContext, maskSecret, secretsKeyReady } from "./lib/secret";
import { customRolesOf, requireNotDemo, roleKeysOf, userCan } from "./lib/session";
import {
  basisPoints,
  boundedList,
  boundedNumber,
  boundedText,
  count,
  countryCode,
  currencyCode,
  latLng,
  localeCode,
  minorAmount,
  optionalText,
  pageSize,
  timestamp,
  webUrl,
} from "./lib/validators";
import { providerContext } from "./payments";
import { setReviewHidden } from "./reviews";
import { providerProfile, reservationStatusValidator, userRole } from "./schema";

const DAY_MS = 24 * 60 * 60 * 1000;
const geoArg = v.object({ lat: v.number(), lng: v.number() });
const providerArg = v.union(v.literal("lemonsqueezy"), v.literal("stripe"), v.literal("paypal"));
const feeRuleArg = v.object({ kind: v.union(v.literal("bps"), v.literal("fixed")), value: v.number() });
const feeConfigArg = v.object({
  platformCommissionBps: v.number(),
  handlerFee: feeRuleArg,
  returnerFee: feeRuleArg,
  deliveryFee: feeRuleArg,
  pickupFee: feeRuleArg,
  storageFeePerDay: feeRuleArg,
  servicerFee: feeRuleArg,
  brandShareBps: v.number(),
  // Driver gig economics (full model) — optional, tenant-tunable.
  perKmMinor: v.optional(v.number()),
  minDeliveryMinor: v.optional(v.number()),
  urgencyPremiumBps: v.optional(v.number()),
  customerDeliveryFee: v.optional(feeRuleArg),
});

// ---- Overview ------------------------------------------------------------

export const overview = staffQuery({
  permission: PERMISSIONS.ANALYTICS_READ,
  args: {},
  handler: async (ctx) => {
    const tenantId = ctx.user.tenantId;
    const tenant = (await ctx.db.get(tenantId))!;
    const reservations = await ctx.db
      .query("reservations")
      .withIndex("by_tenant", (q) => q.eq("tenantId", tenantId))
      .order("desc")
      .take(2000);
    const byStatus: Record<string, number> = {};
    const revenue: Record<string, number> = {};
    const deposits: Record<string, number> = {};
    for (const r of reservations) {
      byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
      const payments = await ctx.db.query("payments").withIndex("by_reservation", (q) => q.eq("reservationId", r._id)).collect();
      for (const p of payments) {
        if (p.type === "rental" && p.status === "succeeded") revenue[p.currency] = (revenue[p.currency] ?? 0) + p.amountMinor;
        if (p.type === "deposit_hold" && p.status === "pending") deposits[p.currency] = (deposits[p.currency] ?? 0) + p.amountMinor;
      }
    }
    const countOf = async (table: "spots" | "serviceRegions" | "tiers" | "users" | "brands") =>
      (await ctx.db.query(table).withIndex("by_tenant", (q) => q.eq("tenantId", tenantId)).collect()).length;

    return {
      tenantName: tenant.name,
      provider: tenant.paymentConfig.activeProvider,
      merchantOfRecord: tenant.paymentConfig.merchantOfRecord,
      reservationsTotal: reservations.length,
      activeReservations: (byStatus["active"] ?? 0) + (byStatus["confirmed"] ?? 0) + (byStatus["dispatched"] ?? 0),
      byStatus,
      revenueByCurrency: Object.entries(revenue).map(([currency, amountMinor]) => ({ currency, amountMinor })),
      depositsHeldByCurrency: Object.entries(deposits).map(([currency, amountMinor]) => ({ currency, amountMinor })),
      counts: {
        spots: await countOf("spots"),
        regions: await countOf("serviceRegions"),
        tiers: await countOf("tiers"),
        users: await countOf("users"),
        brands: await countOf("brands"),
      },
    };
  },
});

/** Activity over the last N days, read through the tenant index (no whole-table scan). */
export const metricsWindowed = staffQuery({
  permission: PERMISSIONS.ANALYTICS_READ,
  args: { windowDays: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const tenantId = ctx.user.tenantId;
    const days = args.windowDays === undefined ? 30 : count(args.windowDays, { field: "windowDays", min: 1, max: 365 });
    const cutoff = Date.now() - days * DAY_MS;
    const recent = await ctx.db
      .query("reservations")
      .withIndex("by_tenant", (q) => q.eq("tenantId", tenantId).gte("_creationTime", cutoff))
      .collect();
    const revenueByCurrency: Record<string, number> = {};
    const byStatus: Record<string, number> = {};
    for (const r of recent) {
      revenueByCurrency[r.currency] = (revenueByCurrency[r.currency] ?? 0) + r.totalMinor;
      byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    }
    const newUsers = (
      await ctx.db
        .query("users")
        .withIndex("by_tenant", (q) => q.eq("tenantId", tenantId).gte("_creationTime", cutoff))
        .collect()
    ).filter((u) => !u.isWalkIn).length;
    return {
      windowDays: days,
      reservations: recent.length,
      newUsers,
      revenueByCurrency: Object.entries(revenueByCurrency).map(([currency, amountMinor]) => ({ currency, amountMinor })),
      byStatus,
    };
  },
});

// ---- Reservations --------------------------------------------------------

async function reservationRow(ctx: QueryCtx, r: Doc<"reservations">) {
  const tier = await ctx.db.get(r.tierId);
  const region = await ctx.db.get(r.serviceRegionId);
  const spot = r.spotId !== undefined ? await ctx.db.get(r.spotId) : null;
  return {
    _id: r._id,
    status: r.status,
    fulfillmentMode: r.fulfillmentMode,
    startAt: r.startAt,
    endAt: r.endAt,
    totalMinor: r.totalMinor,
    depositMinor: r.depositMinor,
    currency: r.currency,
    qrCode: r.qrCode ?? null,
    customerName: displayName(await ctx.db.get(r.userId), "—"),
    tierName: tier?.name ?? "—",
    regionName: region?.name ?? "—",
    spotName: spot?.name ?? (r.fulfillmentMode === "delivery" ? "Delivery" : "—"),
    createdAt: r.createdAt,
  };
}

export const listReservations = staffQuery({
  permission: PERMISSIONS.RESERVATIONS_READ_ALL,
  args: { status: v.optional(reservationStatusValidator), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const tenantId = ctx.user.tenantId;
    const limit = pageSize(args.limit, 500, 200);
    const status = args.status;
    const rows =
      status !== undefined
        ? await ctx.db.query("reservations").withIndex("by_tenant_status", (q) => q.eq("tenantId", tenantId).eq("status", status)).order("desc").take(limit)
        : await ctx.db.query("reservations").withIndex("by_tenant", (q) => q.eq("tenantId", tenantId)).order("desc").take(limit);
    return await Promise.all(rows.map((r) => reservationRow(ctx, r)));
  },
});

/** Paginated reservations (by_tenant[_status] index + cursor). */
export const listReservationsPaged = staffQuery({
  permission: PERMISSIONS.RESERVATIONS_READ_ALL,
  args: { status: v.optional(reservationStatusValidator), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const tenantId = ctx.user.tenantId;
    const status = args.status;
    const base =
      status !== undefined
        ? ctx.db.query("reservations").withIndex("by_tenant_status", (q) => q.eq("tenantId", tenantId).eq("status", status)).order("desc")
        : ctx.db.query("reservations").withIndex("by_tenant", (q) => q.eq("tenantId", tenantId)).order("desc");
    const result = await base.paginate(args.paginationOpts);
    return { ...result, page: await Promise.all(result.page.map((r) => reservationRow(ctx, r))) };
  },
});

export const getReservation = staffQuery({
  permission: PERMISSIONS.RESERVATIONS_READ_ALL,
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, { reservationId }) => {
    const r = await getInTenant(ctx, ctx.user.tenantId, reservationId);
    const tier = await ctx.db.get(r.tierId);
    const region = await ctx.db.get(r.serviceRegionId);
    const customer = await ctx.db.get(r.userId);
    const spot = r.spotId !== undefined ? await ctx.db.get(r.spotId) : null;
    const payments = await ctx.db
      .query("payments")
      .withIndex("by_reservation", (q) => q.eq("reservationId", reservationId))
      .collect();
    return {
      ...r,
      tierName: tier?.name ?? null,
      regionName: region?.name ?? null,
      customerName: displayName(customer, "—"),
      customerEmail: customer?.email ?? null,
      spotName: spot?.name ?? null,
      payments,
    };
  },
});

/** What the customer has paid on a reservation, less what has already gone back. */
function refundable(payments: Doc<"payments">[]): number {
  const paid = payments
    .filter((p) => (p.type === "rental" || p.type === "waiver" || p.type === "tip") && p.status === "succeeded")
    .reduce((sum, p) => sum + p.amountMinor, 0);
  const refunded = payments.filter((p) => p.type === "refund" && p.status === "succeeded").reduce((sum, p) => sum + p.amountMinor, 0);
  return Math.max(0, paid - refunded);
}

export const refundReservation = staffMutation({
  permission: PERMISSIONS.RESERVATIONS_REFUND,
  audit: "reservation.refund",
  args: { reservationId: v.id("reservations"), amountMinor: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const r = await getInTenant(ctx, ctx.user.tenantId, args.reservationId);
    const payments = await ctx.db.query("payments").withIndex("by_reservation", (q) => q.eq("reservationId", r._id)).collect();
    // Never refund more than was paid, in total, however many times this is called.
    const available = refundable(payments);
    if (available <= 0) throw new ConvexError({ code: "NOTHING_TO_REFUND" });
    const amount = args.amountMinor === undefined ? available : minorAmount(args.amountMinor, { field: "amountMinor", min: 1, max: available });
    const tenant = (await ctx.db.get(r.tenantId))!;
    const pctx = await providerContext(ctx, tenant);
    // Route the refund through the tenant's ACTIVE provider (never hard-coded).
    const op = runPaymentOp({ provider: pctx.provider, op: "refund", live: pctx.live, idempotencyKey: `${r.qrCode ?? r._id}_${payments.length}` });
    await ctx.db.insert("payments", {
      reservationId: r._id,
      type: "refund",
      provider: op.provider,
      amountMinor: amount,
      currency: r.currency,
      providerRef: op.providerRef,
      status: "succeeded",
      createdAt: Date.now(),
    });
    await ctx.audit({ entityType: "reservations", entityId: r._id, metadata: { amountMinor: amount, currency: r.currency, provider: op.provider, mode: op.mode } });
    return { ok: true, amountMinor: amount, remainingMinor: available - amount, provider: op.provider, mode: op.mode };
  },
});

export const releaseDeposit = staffMutation({
  permission: PERMISSIONS.DEPOSIT_MANAGE,
  audit: "deposit.release",
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, args) => {
    const r = await getInTenant(ctx, ctx.user.tenantId, args.reservationId);
    const existing = await ctx.db
      .query("payments")
      .withIndex("by_reservation", (q) => q.eq("reservationId", r._id))
      .collect();
    const hold = existing.find((p) => p.type === "deposit_hold");
    if (hold === undefined) throw new ConvexError({ code: "NO_DEPOSIT_HOLD" });
    if (existing.some((p) => p.type === "deposit_release" || p.type === "deposit_capture")) {
      throw new ConvexError({ code: "DEPOSIT_ALREADY_SETTLED" });
    }
    const tenant = (await ctx.db.get(r.tenantId))!;
    const pctx = await providerContext(ctx, tenant);
    const op = runPaymentOp({ provider: pctx.provider, op: "release_deposit", live: pctx.live, idempotencyKey: r.qrCode ?? String(r._id) });
    await ctx.db.insert("payments", {
      reservationId: r._id,
      type: "deposit_release",
      provider: op.provider,
      amountMinor: hold.amountMinor,
      currency: r.currency,
      providerRef: op.providerRef,
      status: "released",
      createdAt: Date.now(),
    });
    await ctx.db.patch(hold._id, { status: "released" });
    await ctx.audit({ entityType: "reservations", entityId: r._id, metadata: { amountMinor: hold.amountMinor, currency: r.currency, provider: op.provider, mode: op.mode } });
    return { ok: true, provider: op.provider, mode: op.mode };
  },
});

/** Move a reservation to another status by hand. The state machine still decides what is legal. */
export const overrideStatus = staffMutation({
  permission: PERMISSIONS.RESERVATIONS_WRITE,
  audit: "reservation.override",
  args: { reservationId: v.id("reservations"), to: reservationStatusValidator, note: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const r = await getInTenant(ctx, ctx.user.tenantId, args.reservationId);
    const to = assertTransition(r.status, args.to);
    await ctx.db.patch(r._id, {
      status: to,
      timeline: [...r.timeline, { status: to, at: Date.now(), note: optionalText(args.note, { field: "note", max: 300 }), byUserId: ctx.user._id }],
    });
    await ctx.audit({ entityType: "reservations", entityId: r._id, metadata: { from: r.status, to } });
    return { ok: true, status: to };
  },
});

// ---- Integrations (API keys) -----------------------------------------------

/** The third-party services a tenant can hold a key for. */
const INTEGRATION_SERVICES: Record<string, string> = {
  lemonsqueezy: "Lemon Squeezy",
  stripe: "Stripe",
  paypal: "PayPal",
  google_maps: "Google Maps & Places",
  resend: "Resend (e-mail)",
  expo_push: "Expo Push Notifications",
  openai: "AI Assistant (LLM)",
};

export const listIntegrations = staffQuery({
  permission: PERMISSIONS.INTEGRATIONS_MANAGE,
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("integrations")
      .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId))
      .collect();
    return rows
      .filter((i) => i.service in INTEGRATION_SERVICES)
      .map((i) => ({
        _id: i._id,
        service: i.service,
        label: i.label,
        enabled: i.enabled,
        mode: i.mode,
        publicKey: i.publicKey ?? null,
        config: i.config ?? {},
        secretMasked: maskSecret(i.secretCiphertext),
        hasSecret: i.secretCiphertext !== undefined,
        updatedAt: i.updatedAt,
      }))
      .sort((a, b) => a.service.localeCompare(b.service));
  },
});

/**
 * Settings that live with the deployment rather than in this console: whether
 * keys can be stored at all, how e-mail is delivered, which sign-in providers
 * have credentials, and anything an operator should fix before real users
 * arrive. Values are never returned — only whether they are set.
 */
export const deploymentStatus = staffQuery({
  permission: PERMISSIONS.INTEGRATIONS_MANAGE,
  args: {},
  handler: async () => ({
    canStoreKeys: secretsKeyReady(),
    emailDelivery: emailDelivery(),
    signIn: { google: socialProviderConfigured("google"), apple: socialProviderConfigured("apple") },
    checks: deploymentChecks(),
  }),
});

export const setIntegration = staffMutation({
  permission: PERMISSIONS.INTEGRATIONS_MANAGE,
  audit: "integration.set",
  args: {
    service: v.string(),
    label: v.optional(v.string()),
    enabled: v.optional(v.boolean()),
    mode: v.optional(v.union(v.literal("test"), v.literal("live"))),
    publicKey: v.optional(v.string()),
    secret: v.optional(v.string()),
    config: v.optional(v.record(v.string(), v.string())),
  },
  handler: async (ctx, args) => {
    const actor = ctx.user;
    if (!(args.service in INTEGRATION_SERVICES)) throw new ConvexError({ code: "UNKNOWN_SERVICE", service: args.service });
    const secretGiven = args.secret !== undefined && args.secret.trim() !== "";
    // The shared demo accounts can see how this works but cannot store a key.
    if (secretGiven) requireNotDemo(actor);
    const existing = await ctx.db
      .query("integrations")
      .withIndex("by_tenant_service", (q) => q.eq("tenantId", actor.tenantId).eq("service", args.service))
      .unique();
    const config =
      args.config === undefined
        ? existing?.config
        : Object.fromEntries(
            boundedList(Object.entries(args.config), { field: "config", max: 20 }).map(([key, value]) => [
              boundedText(key, { field: "config.key", min: 1, max: 40 }),
              boundedText(value, { field: `config.${key}`, max: 500 }),
            ]),
          );
    const patch = {
      label: args.label !== undefined ? boundedText(args.label, { field: "label", min: 1, max: 80 }) : (existing?.label ?? INTEGRATION_SERVICES[args.service]),
      enabled: args.enabled ?? existing?.enabled ?? false,
      mode: args.mode ?? existing?.mode ?? ("test" as const),
      publicKey: args.publicKey !== undefined ? optionalText(args.publicKey, { field: "publicKey", max: 500 }) : existing?.publicKey,
      secretCiphertext: secretGiven
        ? await encryptSecret(boundedText(args.secret!, { field: "secret", min: 8, max: 8000, multiline: true }), integrationContext(actor.tenantId, args.service))
        : existing?.secretCiphertext,
      config,
      updatedByUserId: actor._id,
      updatedAt: Date.now(),
    };
    if (existing !== null) await ctx.db.patch(existing._id, patch);
    else await ctx.db.insert("integrations", { tenantId: actor.tenantId, service: args.service, ...patch });
    await ctx.audit({ entityType: "integrations", entityId: args.service, metadata: { enabled: patch.enabled, mode: patch.mode, secretChanged: secretGiven } });
    return { ok: true };
  },
});

/** Remove a stored key (the integration stays listed, without a secret, switched off). */
export const clearIntegrationSecret = staffMutation({
  permission: PERMISSIONS.INTEGRATIONS_MANAGE,
  audit: "integration.clear_secret",
  args: { service: v.string() },
  handler: async (ctx, { service }) => {
    const existing = await ctx.db
      .query("integrations")
      .withIndex("by_tenant_service", (q) => q.eq("tenantId", ctx.user.tenantId).eq("service", service))
      .unique();
    if (existing === null) notFound();
    await ctx.db.patch(existing._id, { secretCiphertext: undefined, enabled: false, mode: "test", updatedByUserId: ctx.user._id, updatedAt: Date.now() });
    await ctx.audit({ entityType: "integrations", entityId: service });
    return { ok: true };
  },
});

// ---- Payments — exactly one active provider --------------------------------

export const getPaymentConfig = staffQuery({
  permission: PERMISSIONS.PAYMENTS_CONFIG,
  args: {},
  handler: async (ctx) => {
    const tenant = await ctx.db.get(ctx.user.tenantId);
    return {
      config: tenant?.paymentConfig ?? null,
      providers: PAYMENT_PROVIDERS.map((p) => ({ id: p, capabilities: PROVIDER_CAPABILITIES[p] })),
    };
  },
});

export const setPaymentProvider = staffMutation({
  permission: PERMISSIONS.PAYMENTS_CONFIG,
  audit: "payments.set_provider",
  args: {
    provider: providerArg,
    subscriptionsEnabled: v.optional(v.boolean()),
    discountCodesEnabled: v.optional(v.boolean()),
    referralsEnabled: v.optional(v.boolean()),
    fraudPreventionEnabled: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const tenantId = ctx.user.tenantId;
    const config = normalizePaymentConfig(args.provider as PaymentProvider, {
      subscriptionsEnabled: args.subscriptionsEnabled,
      discountCodesEnabled: args.discountCodesEnabled,
      referralsEnabled: args.referralsEnabled,
      fraudPreventionEnabled: args.fraudPreventionEnabled,
    });
    assertSinglePaymentProvider(config); // hard rule: exactly one active provider
    await ctx.db.patch(tenantId, { paymentConfig: config });

    // Reflect in the key store: enable the chosen provider, disable the others.
    for (const p of PAYMENT_PROVIDERS) {
      const integration = await ctx.db
        .query("integrations")
        .withIndex("by_tenant_service", (q) => q.eq("tenantId", tenantId).eq("service", p))
        .unique();
      if (integration !== null) await ctx.db.patch(integration._id, { enabled: p === args.provider, updatedAt: Date.now() });
    }
    await ctx.audit({ entityType: "tenants", entityId: tenantId, metadata: { provider: args.provider } });
    return { ok: true, config };
  },
});

// ---- White-label theme ------------------------------------------------------

const themeArg = v.object({
  tokens: v.optional(v.record(v.string(), v.string())),
  typography: v.optional(v.object({ fontFamily: v.optional(v.string()), headingFontFamily: v.optional(v.string()) })),
  buttonStyle: v.optional(v.union(v.literal("pill"), v.literal("rounded"), v.literal("square"))),
  logos: v.optional(
    v.object({
      wordmarkUrl: v.optional(v.string()),
      iconUrl: v.optional(v.string()),
      splashLogoUrl: v.optional(v.string()),
      faviconUrl: v.optional(v.string()),
    }),
  ),
});

/** A colour a client may place in a style: hex, with or without alpha. */
function themeColor(value: string, field: string): string {
  if (!/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value)) {
    throw new ConvexError({ code: "INVALID_INPUT", field, reason: "INVALID_COLOR" });
  }
  return value.toUpperCase();
}

/** A font family name: letters, digits, spaces and hyphens. */
function fontFamily(value: string | undefined, field: string): string | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  const name = boundedText(value, { field, min: 1, max: 60 });
  if (!/^[A-Za-z0-9 \-]+$/.test(name)) throw new ConvexError({ code: "INVALID_INPUT", field, reason: "INVALID_FONT" });
  return name;
}

export const updateTheme = staffMutation({
  permission: PERMISSIONS.THEME_MANAGE,
  audit: "theme.update",
  args: { theme: themeArg },
  handler: async (ctx, args) => {
    const tenant = (await ctx.db.get(ctx.user.tenantId))!;
    const tokens: Record<string, string> = { ...(tenant.theme?.tokens ?? {}) };
    for (const [key, value] of boundedList(Object.entries(args.theme.tokens ?? {}), { field: "tokens", max: 80 })) {
      if (!/^[a-z][a-zA-Z0-9/_-]{1,40}$/.test(key)) throw new ConvexError({ code: "INVALID_INPUT", field: "tokens", reason: "INVALID_TOKEN_NAME" });
      tokens[key] = themeColor(value, `tokens.${key}`);
    }
    const logos = { ...(tenant.theme?.logos ?? {}) };
    for (const key of ["wordmarkUrl", "iconUrl", "splashLogoUrl", "faviconUrl"] as const) {
      const value = args.theme.logos?.[key];
      if (value !== undefined) logos[key] = value.trim() === "" ? undefined : webUrl(value, `logos.${key}`);
    }
    const typography = {
      fontFamily: args.theme.typography?.fontFamily !== undefined ? fontFamily(args.theme.typography.fontFamily, "typography.fontFamily") : tenant.theme?.typography?.fontFamily,
      headingFontFamily:
        args.theme.typography?.headingFontFamily !== undefined
          ? fontFamily(args.theme.typography.headingFontFamily, "typography.headingFontFamily")
          : tenant.theme?.typography?.headingFontFamily,
    };
    await ctx.db.patch(tenant._id, {
      theme: { tokens, typography, buttonStyle: args.theme.buttonStyle ?? tenant.theme?.buttonStyle, logos },
    });
    await ctx.audit({ entityType: "tenants", entityId: tenant._id, metadata: { changed: Object.keys(args.theme) } });
    return { ok: true };
  },
});

// ---- Countries & regions -----------------------------------------------------

export const listCountries = staffQuery({
  permission: PERMISSIONS.COUNTRIES_MANAGE,
  args: {},
  handler: async (ctx) =>
    await ctx.db
      .query("countries")
      .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId))
      .collect(),
});

export const setCountry = staffMutation({
  permission: PERMISSIONS.COUNTRIES_MANAGE,
  audit: "country.set",
  args: {
    code: v.string(),
    name: v.optional(v.string()),
    currency: v.optional(v.string()),
    defaultLocale: v.optional(v.string()),
    enabled: v.boolean(),
  },
  handler: async (ctx, args) => {
    const tenantId = ctx.user.tenantId;
    const code = countryCode(args.code, "code");
    const name = optionalText(args.name, { field: "name", max: 80 });
    const currency = args.currency === undefined ? undefined : currencyCode(args.currency);
    const defaultLocale = args.defaultLocale === undefined ? undefined : localeCode(args.defaultLocale, "defaultLocale");
    const existing = await ctx.db
      .query("countries")
      .withIndex("by_tenant_code", (q) => q.eq("tenantId", tenantId).eq("code", code))
      .unique();
    if (existing !== null) {
      await ctx.db.patch(existing._id, {
        enabled: args.enabled,
        name: name ?? existing.name,
        currency: currency ?? existing.currency,
        defaultLocale: defaultLocale ?? existing.defaultLocale,
      });
    } else {
      const tenant = (await ctx.db.get(tenantId))!;
      await ctx.db.insert("countries", {
        tenantId,
        code,
        name: name ?? code,
        currency: currency ?? tenant.defaultCurrency,
        defaultLocale: defaultLocale ?? tenant.defaultLocale,
        enabled: args.enabled,
      });
    }
    // Keep tenant.enabledCountries in sync.
    const tenant = (await ctx.db.get(tenantId))!;
    const enabled = new Set(tenant.enabledCountries);
    if (args.enabled) enabled.add(code);
    else enabled.delete(code);
    await ctx.db.patch(tenantId, { enabledCountries: [...enabled] });
    await ctx.audit({ entityType: "countries", entityId: code, metadata: { enabled: args.enabled } });
    return { ok: true };
  },
});

export const listRegionsAdmin = staffQuery({
  permission: PERMISSIONS.REGIONS_MANAGE,
  args: {},
  handler: async (ctx) => {
    const regions = await ctx.db
      .query("serviceRegions")
      .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId))
      .collect();
    const out = [];
    for (const r of regions) {
      const spots = await ctx.db
        .query("spots")
        .withIndex("by_region", (q) => q.eq("serviceRegionId", r._id))
        .collect();
      out.push({
        _id: r._id,
        name: r.name,
        country: r.country,
        currency: r.currency,
        active: r.active,
        hasGeofence: (r.geofence?.length ?? 0) > 0,
        centerGeo: r.centerGeo,
        spotCount: spots.length,
      });
    }
    return out;
  },
});

export const setRegionActive = staffMutation({
  permission: PERMISSIONS.REGIONS_MANAGE,
  audit: "region.set_active",
  args: { regionId: v.id("serviceRegions"), active: v.boolean() },
  handler: async (ctx, args) => {
    const region = await getInTenant(ctx, ctx.user.tenantId, args.regionId);
    await ctx.db.patch(region._id, { active: args.active });
    await ctx.audit({ entityType: "serviceRegions", entityId: region._id, metadata: { active: args.active } });
    return { ok: true };
  },
});

export const createRegion = staffMutation({
  permission: PERMISSIONS.REGIONS_MANAGE,
  audit: "region.create",
  args: {
    name: v.string(),
    country: v.string(),
    currency: v.string(),
    centerGeo: geoArg,
    bounds: v.object({ ne: geoArg, sw: geoArg }),
    geofence: v.optional(v.array(geoArg)),
    locales: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const name = boundedText(args.name, { field: "name", min: 2, max: 80 });
    const regionId = await ctx.db.insert("serviceRegions", {
      tenantId: ctx.user.tenantId,
      name,
      cityName: name,
      country: countryCode(args.country),
      currency: currencyCode(args.currency),
      centerGeo: latLng(args.centerGeo, "centerGeo"),
      bounds: { ne: latLng(args.bounds.ne, "bounds.ne"), sw: latLng(args.bounds.sw, "bounds.sw") },
      geofence:
        args.geofence === undefined ? undefined : boundedList(args.geofence, { field: "geofence", min: 3, max: 500 }).map((p) => latLng(p, "geofence")),
      locales: boundedList(args.locales ?? ["en"], { field: "locales", min: 1, max: 12 }).map((l) => localeCode(l, "locales")),
      active: true,
    });
    await ctx.audit({ entityType: "serviceRegions", entityId: regionId, metadata: { name } });
    return { ok: true, regionId };
  },
});

// ---- Roles --------------------------------------------------------------------

export const permissionsCatalog = staffQuery({
  permission: PERMISSIONS.ROLES_MANAGE,
  args: {},
  handler: async () => Object.entries(PERMISSIONS).map(([key, value]) => ({ key, value })),
});

export const listRoles = staffQuery({
  permission: PERMISSIONS.ROLES_MANAGE,
  args: {},
  handler: async (ctx) => {
    const roles = await ctx.db
      .query("roles")
      .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId))
      .collect();
    // A row stored under a system role's name has no effect; do not present it as a role.
    return roles.filter((r) => !isSystemRole(r.key));
  },
});

/**
 * Create or edit a custom role. Its key cannot be a system role's name, and it
 * can only contain permissions the editor holds — so editing roles is never a
 * way to gain or hand out more than one has.
 */
export const saveRole = staffMutation({
  permission: PERMISSIONS.ROLES_MANAGE,
  audit: "role.save",
  args: {
    key: v.string(),
    name: v.string(),
    description: v.optional(v.string()),
    permissions: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = ctx.user;
    const key = args.key.trim().toLowerCase();
    if (!isValidCustomRoleKey(key)) throw new ConvexError({ code: "ROLE_KEY_NOT_ALLOWED", key });
    const permissions = [...new Set(boundedList(args.permissions, { field: "permissions", max: 60 }))];
    const customRoles = await customRolesOf(ctx, actor.tenantId);
    assertCanDelegatePermissions(roleKeysOf(actor), permissions, customRoles);
    const fields = {
      name: boundedText(args.name, { field: "name", min: 1, max: 60 }),
      description: optionalText(args.description, { field: "description", max: 300 }),
      permissions,
    };
    const existing = await ctx.db
      .query("roles")
      .withIndex("by_tenant_key", (q) => q.eq("tenantId", actor.tenantId).eq("key", key))
      .unique();
    if (existing !== null) await ctx.db.patch(existing._id, fields);
    else await ctx.db.insert("roles", { tenantId: actor.tenantId, key, ...fields, isSystem: false });
    await ctx.audit({ entityType: "roles", entityId: key, metadata: { permissions } });
    return { ok: true, key };
  },
});

export const deleteRole = staffMutation({
  permission: PERMISSIONS.ROLES_MANAGE,
  audit: "role.delete",
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    const actor = ctx.user;
    const role = await ctx.db
      .query("roles")
      .withIndex("by_tenant_key", (q) => q.eq("tenantId", actor.tenantId).eq("key", key))
      .unique();
    if (role === null) notFound();
    // Removing a role takes its permissions from everyone who holds it, so the
    // same rule applies as for granting it.
    assertCanDelegatePermissions(roleKeysOf(actor), role.permissions, await customRolesOf(ctx, actor.tenantId));
    await ctx.db.delete(role._id);
    const holders = (await ctx.db.query("users").withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId)).collect()).filter((u) =>
      (u.customRoleKeys ?? []).includes(key),
    );
    for (const user of holders) {
      const rest = (user.customRoleKeys ?? []).filter((k) => k !== key);
      await ctx.db.patch(user._id, { customRoleKeys: rest.length > 0 ? rest : undefined });
    }
    await ctx.audit({ entityType: "roles", entityId: key, metadata: { holders: holders.length } });
    return { ok: true };
  },
});

// ---- Fees & payouts ---------------------------------------------------------

function feeRule(rule: FeeRule, field: string): FeeRule {
  return rule.kind === "bps"
    ? { kind: "bps", value: basisPoints(rule.value, field) }
    : { kind: "fixed", value: minorAmount(rule.value, { field, max: 1_000_000 }) };
}

export const getFeeConfig = staffQuery({
  permission: PERMISSIONS.FEES_CONFIG,
  args: {},
  handler: async (ctx) => {
    const tenant = await ctx.db.get(ctx.user.tenantId);
    return { config: tenant?.feeConfig ?? DEFAULT_FEE_CONFIG, isDefault: tenant?.feeConfig === undefined };
  },
});

export const setFeeConfig = staffMutation({
  permission: PERMISSIONS.FEES_CONFIG,
  audit: "fees.update",
  args: { config: feeConfigArg },
  handler: async (ctx, { config }) => {
    const clean = {
      platformCommissionBps: basisPoints(config.platformCommissionBps, "platformCommissionBps"),
      handlerFee: feeRule(config.handlerFee, "handlerFee"),
      returnerFee: feeRule(config.returnerFee, "returnerFee"),
      deliveryFee: feeRule(config.deliveryFee, "deliveryFee"),
      pickupFee: feeRule(config.pickupFee, "pickupFee"),
      storageFeePerDay: feeRule(config.storageFeePerDay, "storageFeePerDay"),
      servicerFee: feeRule(config.servicerFee, "servicerFee"),
      brandShareBps: basisPoints(config.brandShareBps, "brandShareBps"),
      perKmMinor: config.perKmMinor === undefined ? undefined : minorAmount(config.perKmMinor, { field: "perKmMinor", max: 100_000 }),
      minDeliveryMinor: config.minDeliveryMinor === undefined ? undefined : minorAmount(config.minDeliveryMinor, { field: "minDeliveryMinor", max: 1_000_000 }),
      urgencyPremiumBps: config.urgencyPremiumBps === undefined ? undefined : basisPoints(config.urgencyPremiumBps, "urgencyPremiumBps"),
      customerDeliveryFee: config.customerDeliveryFee === undefined ? undefined : feeRule(config.customerDeliveryFee, "customerDeliveryFee"),
    };
    // The shares taken as a percentage of the rental cannot add up to more than the rental.
    const percentShares = [clean.handlerFee, clean.returnerFee, clean.servicerFee]
      .filter((rule) => rule.kind === "bps")
      .reduce((sum, rule) => sum + rule.value, clean.platformCommissionBps + clean.brandShareBps);
    if (percentShares > 10_000) throw new ConvexError({ code: "FEES_EXCEED_RENTAL", totalBps: percentShares });
    await ctx.db.patch(ctx.user.tenantId, { feeConfig: clean });
    await ctx.audit({ entityType: "tenants", entityId: ctx.user.tenantId, metadata: { platformCommissionBps: clean.platformCommissionBps } });
    return { ok: true };
  },
});

async function payoutRow(ctx: QueryCtx, p: Doc<"payouts">) {
  const payee = p.payeeUserId !== undefined ? await ctx.db.get(p.payeeUserId) : null;
  return {
    _id: p._id,
    reservationId: p.reservationId,
    payeeRole: p.payeeRole,
    payeeName: payee === null ? "—" : displayName(payee, "—"),
    amountMinor: p.amountMinor,
    currency: p.currency,
    status: p.status,
    createdAt: p.createdAt,
  };
}

export const listPayouts = staffQuery({
  permission: PERMISSIONS.PAYOUTS_MANAGE,
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("payouts")
      .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId))
      .order("desc")
      .take(2000);
    // Totals are per role AND currency: amounts in different currencies are never added.
    const totals = new Map<string, { role: string; currency: string; amountMinor: number }>();
    for (const p of rows) {
      const key = `${p.payeeRole}:${p.currency}`;
      const total = totals.get(key) ?? { role: p.payeeRole, currency: p.currency, amountMinor: 0 };
      total.amountMinor += p.amountMinor;
      totals.set(key, total);
    }
    return { payouts: await Promise.all(rows.slice(0, 500).map((p) => payoutRow(ctx, p))), totalsByRole: [...totals.values()] };
  },
});

/** Paginated payouts ledger (rows; aggregate totals stay in `listPayouts`). */
export const listPayoutsPaged = staffQuery({
  permission: PERMISSIONS.PAYOUTS_MANAGE,
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const result = await ctx.db
      .query("payouts")
      .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId))
      .order("desc")
      .paginate(args.paginationOpts);
    return { ...result, page: await Promise.all(result.page.map((p) => payoutRow(ctx, p))) };
  },
});

// ---- Monetisation (subscriptions / discount codes / referrals) ---------------

export const listMonetization = staffQuery({
  permission: PERMISSIONS.PAYMENTS_CONFIG,
  args: {},
  handler: async (ctx) => {
    const tenantId = ctx.user.tenantId;
    const tenant = await ctx.db.get(tenantId);
    const discounts = await ctx.db.query("discountCodes").withIndex("by_tenant", (q) => q.eq("tenantId", tenantId)).collect();
    const referralRows = await ctx.db.query("referrals").withIndex("by_tenant", (q) => q.eq("tenantId", tenantId)).order("desc").take(500);
    const subscriptionRows = await ctx.db.query("subscriptions").withIndex("by_tenant", (q) => q.eq("tenantId", tenantId)).order("desc").take(500);
    const referrals = [];
    for (const r of referralRows) {
      referrals.push({ _id: r._id, code: r.code, status: r.status, rewardMinor: r.rewardMinor, currency: r.currency, referrerName: displayName(await ctx.db.get(r.referrerUserId), "—") });
    }
    const subscriptions = [];
    for (const s of subscriptionRows) {
      subscriptions.push({ _id: s._id, plan: s.plan, status: s.status, provider: s.provider, userName: displayName(await ctx.db.get(s.userId), "—"), currentPeriodEnd: s.currentPeriodEnd ?? null });
    }
    return {
      provider: tenant?.paymentConfig.activeProvider ?? null,
      flags: {
        subscriptions: tenant?.paymentConfig.subscriptionsEnabled ?? false,
        discountCodes: tenant?.paymentConfig.discountCodesEnabled ?? false,
        referrals: tenant?.paymentConfig.referralsEnabled ?? false,
      },
      discounts: discounts.map((d) => ({
        _id: d._id,
        code: d.code,
        kind: d.kind,
        value: d.value,
        currency: d.currency ?? null,
        redeemedCount: d.redeemedCount,
        maxRedemptions: d.maxRedemptions ?? null,
        expiresAt: d.expiresAt ?? null,
        active: d.active,
      })),
      referrals,
      subscriptions,
    };
  },
});

/** Create a discount code, or change one (matched by its code). */
export const saveDiscountCode = staffMutation({
  permission: PERMISSIONS.PAYMENTS_CONFIG,
  audit: "discount.save",
  args: {
    code: v.string(),
    kind: v.union(v.literal("percent"), v.literal("fixed")),
    value: v.number(),
    currency: v.optional(v.string()),
    maxRedemptions: v.optional(v.number()),
    expiresAt: v.optional(v.number()),
    active: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const tenantId = ctx.user.tenantId;
    const code = normalizeCode(args.code);
    if (!/^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(code)) throw new ConvexError({ code: "INVALID_INPUT", field: "code", reason: "INVALID_CODE" });
    const tenant = (await ctx.db.get(tenantId))!;
    const fields = {
      kind: args.kind,
      value: args.kind === "percent" ? boundedNumber(args.value, { field: "value", min: 1, max: 100, integer: true }) : minorAmount(args.value, { field: "value", min: 1 }),
      // A fixed amount is money, so it always has a currency.
      currency: args.kind === "fixed" ? currencyCode(args.currency ?? tenant.defaultCurrency) : undefined,
      maxRedemptions: args.maxRedemptions === undefined ? undefined : count(args.maxRedemptions, { field: "maxRedemptions", min: 1, max: 10_000_000 }),
      expiresAt: args.expiresAt === undefined ? undefined : timestamp(args.expiresAt, { field: "expiresAt" }),
      active: args.active ?? true,
    };
    const existing = await ctx.db
      .query("discountCodes")
      .withIndex("by_tenant_code", (q) => q.eq("tenantId", tenantId).eq("code", code))
      .unique();
    let discountCodeId: Id<"discountCodes">;
    if (existing !== null) {
      await ctx.db.patch(existing._id, fields);
      discountCodeId = existing._id;
    } else {
      discountCodeId = await ctx.db.insert("discountCodes", { tenantId, code, ...fields, redeemedCount: 0 });
    }
    await ctx.audit({ entityType: "discountCodes", entityId: discountCodeId, metadata: { code, kind: fields.kind, value: fields.value, active: fields.active } });
    return { ok: true, discountCodeId };
  },
});

// ---- Audit & diagnostics -----------------------------------------------------

/**
 * Who or what an audit entry is about, looked up when the trail is read. The
 * entry itself stores only ids, so a person who has been erased is no longer
 * named by entries about them.
 */
async function auditSubject(ctx: QueryCtx, r: Doc<"auditLogs">): Promise<string | null> {
  if (r.entityType === "users") {
    const id = ctx.db.normalizeId("users", r.entityId);
    const user = id === null ? null : await ctx.db.get(id);
    return user === null || user.tenantId !== r.tenantId ? null : displayName(user, "Deleted account");
  }
  if (r.entityType === "invitations") {
    const id = ctx.db.normalizeId("invitations", r.entityId);
    const invitation = id === null ? null : await ctx.db.get(id);
    return invitation === null || invitation.tenantId !== r.tenantId ? null : invitation.email;
  }
  return null;
}

async function auditRow(ctx: QueryCtx, r: Doc<"auditLogs">) {
  const actor = r.actorUserId !== undefined ? await ctx.db.get(r.actorUserId) : null;
  return {
    _id: r._id,
    action: r.action,
    entityType: r.entityType,
    entityId: r.entityId,
    entityLabel: await auditSubject(ctx, r),
    actorName: actor === null ? "system" : displayName(actor, "Deleted account"),
    metadata: r.metadata ?? null,
    createdAt: r.createdAt,
  };
}

export const listAuditLogs = staffQuery({
  permission: PERMISSIONS.AUDIT_READ,
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("auditLogs")
      .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId))
      .order("desc")
      .take(pageSize(args.limit, 500, 60));
    return await Promise.all(rows.map((r) => auditRow(ctx, r)));
  },
});

/** Paginated audit log (by_tenant index + cursor). */
export const listAuditLogsPaged = staffQuery({
  permission: PERMISSIONS.AUDIT_READ,
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const result = await ctx.db
      .query("auditLogs")
      .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId))
      .order("desc")
      .paginate(args.paginationOpts);
    return { ...result, page: await Promise.all(result.page.map((r) => auditRow(ctx, r))) };
  },
});

/** The tenant's recent operational errors (errors with no tenant belong to the platform and are not shown here). */
export const listErrorsWindowed = staffQuery({
  permission: PERMISSIONS.AUDIT_READ,
  args: { windowDays: v.optional(v.number()), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const days = args.windowDays === undefined ? 7 : count(args.windowDays, { field: "windowDays", min: 1, max: 90 });
    const cutoff = Date.now() - days * DAY_MS;
    const rows = await ctx.db
      .query("errorLogs")
      .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId).gte("_creationTime", cutoff))
      .order("desc")
      .take(pageSize(args.limit, 500, 100));
    return rows.map((r) => ({ _id: r._id, scope: r.scope, level: r.level, message: r.message, meta: r.meta ?? null, createdAt: r.createdAt }));
  },
});

// ---- Reviews moderation -------------------------------------------------------

async function reviewRow(ctx: QueryCtx, r: Doc<"reviews">) {
  let subjectName: string = r.subjectType;
  if (r.subjectType === "spot") {
    const spotId = ctx.db.normalizeId("spots", r.subjectId);
    subjectName = (spotId === null ? null : await ctx.db.get(spotId))?.name ?? "Spot";
  } else if (r.subjectType === "experience") {
    subjectName = "Experience";
  } else {
    const userId = ctx.db.normalizeId("users", r.subjectId);
    subjectName = displayName(userId === null ? null : await ctx.db.get(userId), r.subjectType);
  }
  return {
    _id: r._id,
    subjectType: r.subjectType,
    subjectName,
    stars: r.stars,
    text: r.text ?? null,
    authorName: displayName(await ctx.db.get(r.userId), "Traveller"),
    hidden: r.hidden === true,
    createdAt: r.createdAt,
  };
}

/** The tenant's reviews, subject + author resolved, for moderation. */
export const listReviews = staffQuery({
  permission: PERMISSIONS.REVIEWS_MODERATE,
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("reviews")
      .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId))
      .order("desc")
      .take(pageSize(args.limit, 500, 200));
    return await Promise.all(rows.map((r) => reviewRow(ctx, r)));
  },
});

/** Paginated reviews for moderation (by_tenant + cursor). */
export const listReviewsPaged = staffQuery({
  permission: PERMISSIONS.REVIEWS_MODERATE,
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const result = await ctx.db
      .query("reviews")
      .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId))
      .order("desc")
      .paginate(args.paginationOpts);
    return { ...result, page: await Promise.all(result.page.map((r) => reviewRow(ctx, r))) };
  },
});

/** Hide or restore a review. A hidden review is not shown and does not count in the ratings. */
export const moderateReview = staffMutation({
  permission: PERMISSIONS.REVIEWS_MODERATE,
  audit: "review.moderate",
  args: { reviewId: v.id("reviews"), hidden: v.boolean() },
  handler: async (ctx, args) => {
    const review = await getInTenant(ctx, ctx.user.tenantId, args.reviewId);
    await setReviewHidden(ctx, review, args.hidden);
    await ctx.audit({ action: args.hidden ? "review.hide" : "review.restore", entityType: "reviews", entityId: review._id, metadata: { subjectType: review.subjectType } });
    return { ok: true, hidden: args.hidden };
  },
});

// ---- Merchant / brand portal ---------------------------------------------------

/**
 * The brand portal (brand:portal). A merchant sees the brands they own; staff who
 * manage brands (brands:manage) see all of the tenant's. Returns the brands,
 * their catalogue items and placement analytics: how many reservations feature
 * their items and the brand's revenue share (`feeConfig.brandShareBps`).
 */
export const brandPortal = staffQuery({
  permission: PERMISSIONS.BRAND_PORTAL,
  args: {},
  handler: async (ctx) => {
    const actor = ctx.user;
    const tenant = await ctx.db.get(actor.tenantId);
    const allBrands = await ctx.db
      .query("brands")
      .withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId))
      .collect();
    // What decides the view is a permission, not a role's name.
    const managesBrands = await userCan(ctx, actor, PERMISSIONS.BRANDS_MANAGE);
    const brands = managesBrands ? allBrands : allBrands.filter((b) => b.ownerUserId === actor._id);

    const items: { _id: Id<"kitItems">; name: string; category: string; isSponsored: boolean; brandId: Id<"brands">; brandName: string }[] = [];
    for (const b of brands) {
      for (const item of await ctx.db.query("kitItems").withIndex("by_brand", (q) => q.eq("brandId", b._id)).collect()) {
        items.push({ _id: item._id, name: item.name, category: item.category, isSponsored: item.isSponsored, brandId: b._id, brandName: b.name });
      }
    }

    // Which tiers feature those items, then which reservations used those tiers.
    const tierIds = new Set<Id<"tiers">>();
    for (const item of items) {
      for (const link of await ctx.db.query("tierItems").withIndex("by_kitItem", (q) => q.eq("kitItemId", item._id)).collect()) {
        tierIds.add(link.tierId);
      }
    }
    const reservations =
      tierIds.size === 0
        ? []
        : (await ctx.db.query("reservations").withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId)).order("desc").take(5000)).filter(
            (r) => tierIds.has(r.tierId) && r.status !== "cancelled",
          );
    const featured = new Map<string, number>();
    for (const r of reservations) featured.set(r.currency, (featured.get(r.currency) ?? 0) + r.rentalMinor);
    const brandShareBps = tenant?.feeConfig?.brandShareBps ?? DEFAULT_FEE_CONFIG.brandShareBps;

    return {
      brands: brands.map((b) => ({
        _id: b._id,
        name: b.name,
        partnershipType: b.partnershipType,
        status: b.status,
        tierLevelsAllowed: b.tierLevelsAllowed,
        analyticsOptIn: b.analyticsOptIn,
        itemCount: items.filter((i) => i.brandId === b._id).length,
      })),
      items: items.map(({ brandId: _brandId, ...item }) => item),
      analytics: {
        sponsoredItems: items.filter((i) => i.isSponsored).length,
        totalItems: items.length,
        tiersFeatured: tierIds.size,
        placements: reservations.length,
        brandShareBps,
        // One line per currency: amounts in different currencies are never added.
        byCurrency: [...featured.entries()].map(([currency, grossFeaturedMinor]) => ({
          currency,
          grossFeaturedMinor,
          brandShareMinor: Math.round((grossFeaturedMinor * brandShareBps) / 10_000),
        })),
      },
    };
  },
});

// ---- Users & access -------------------------------------------------------------
// Accounts are created by their owners (sign-up). Staff and provider roles are
// granted by invitation (invitations.ts) and managed here.

type AccountStatus = "active" | "disabled" | "erased";

function statusOf(user: Doc<"users">): AccountStatus {
  return user.deletedAt !== undefined ? "erased" : user.disabledAt !== undefined ? "disabled" : "active";
}

function userRow(user: Doc<"users">) {
  return {
    _id: user._id,
    name: user.name ?? "—",
    email: user.email ?? null,
    roles: user.roles,
    customRoleKeys: user.customRoleKeys ?? [],
    status: statusOf(user),
    isDemo: user.isDemo ?? false,
    isWalkIn: user.isWalkIn ?? false,
    hasProviderProfile: user.providerProfile !== undefined,
    lastSignInAt: user.lastSignInAt ?? null,
    createdAt: user.createdAt,
  };
}

/** The tenant's accounts ("Users & access"). */
export const listUsers = staffQuery({
  permission: PERMISSIONS.USERS_MANAGE,
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const users = await ctx.db
      .query("users")
      .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId))
      .order("desc")
      .take(pageSize(args.limit, 1000, 500));
    return users.map(userRow);
  },
});

/** Paginated accounts (by_tenant + cursor). */
export const listUsersPaged = staffQuery({
  permission: PERMISSIONS.USERS_MANAGE,
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const result = await ctx.db
      .query("users")
      .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId))
      .order("desc")
      .paginate(args.paginationOpts);
    return { ...result, page: result.page.map(userRow) };
  },
});

/** One account of the caller's tenant, with its sessions. */
export const getUser = staffQuery({
  permission: PERMISSIONS.USERS_MANAGE,
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const user = await getInTenant(ctx, ctx.user.tenantId, userId);
    return {
      ...userRow(user),
      phone: user.phone ?? null,
      locale: user.locale,
      providerProfile: user.providerProfile ?? null,
      signInMethods: user.authProviders,
      disabledReason: user.disabledReason ?? null,
      sessions: await sessionSummary(ctx, user._id),
    };
  },
});

/**
 * An account of the caller's tenant that the caller may manage: not their own,
 * not a shared demo account, not erased, and holding no role the caller could
 * not grant — an admin cannot manage an owner.
 */
async function manageable(ctx: QueryCtx, actor: Doc<"users">, userId: Id<"users">): Promise<Doc<"users">> {
  const user = await getInTenant(ctx, actor.tenantId, userId);
  if (user.deletedAt !== undefined) notFound();
  if (user._id === actor._id) throw new ConvexError({ code: "CANNOT_MANAGE_SELF" });
  if (user.isDemo) throw new ConvexError({ code: "DEMO_ACCOUNT_RESTRICTED" });
  assertCanGrantRoles(roleKeysOf(actor), roleKeysOf(user).filter((r) => r !== "platform_admin"), await customRolesOf(ctx, actor.tenantId));
  if (user.roles.includes("platform_admin") && !actor.roles.includes("platform_admin")) {
    throw new ConvexError({ code: "ROLE_NOT_GRANTABLE", role: "platform_admin" });
  }
  return user;
}

/** Throws LAST_OWNER if `user` is the tenant's only active owner and would stop being one. */
async function assertNotLastOwner(ctx: QueryCtx, user: Doc<"users">): Promise<void> {
  if (!user.roles.includes("owner")) return;
  const others = (await ctx.db.query("users").withIndex("by_tenant", (q) => q.eq("tenantId", user.tenantId)).collect()).filter(
    (u) => u._id !== user._id && u.roles.includes("owner") && statusOf(u) === "active" && !u.isDemo,
  );
  if (others.length === 0) throw new ConvexError({ code: "LAST_OWNER" });
}

/** Replace an account's roles. Every role added or removed must be one the caller could grant. */
export const setUserRoles = staffMutation({
  permission: PERMISSIONS.USERS_MANAGE,
  audit: "user.set_roles",
  args: { userId: v.id("users"), roles: v.array(userRole), customRoleKeys: v.optional(v.array(v.string())) },
  handler: async (ctx, args) => {
    const actor = ctx.user;
    requireNotDemo(actor);
    const user = await manageable(ctx, actor, args.userId);
    const customRoles = await customRolesOf(ctx, actor.tenantId);
    const roles = [...new Set(args.roles)];
    const customRoleKeys = [...new Set(boundedList(args.customRoleKeys ?? [], { field: "customRoleKeys", max: 10 }))];
    for (const key of customRoleKeys) {
      if (isSystemRole(key) || !(key in customRoles)) throw new ConvexError({ code: "ROLE_NOT_FOUND", role: key });
    }
    if (roles.length === 0) throw new ConvexError({ code: "ROLE_REQUIRED" });
    // Only what changes needs to be grantable (platform staff keep that role untouched).
    const before = new Set(roleKeysOf(user));
    const after = new Set<string>([...roles, ...customRoleKeys]);
    if (before.has("platform_admin") !== after.has("platform_admin")) throw new ConvexError({ code: "ROLE_NOT_GRANTABLE", role: "platform_admin" });
    const changed = [...after].filter((r) => !before.has(r)).concat([...before].filter((r) => !after.has(r)));
    assertCanGrantRoles(roleKeysOf(actor), changed, customRoles);
    if (!roles.includes("owner")) await assertNotLastOwner(ctx, user);

    await ctx.db.patch(user._id, { roles, customRoleKeys: customRoleKeys.length > 0 ? customRoleKeys : undefined });
    await ctx.audit({ entityType: "users", entityId: user._id, metadata: { before: [...before], after: [...after] } });
    return { ok: true };
  },
});

/** Stop an account from signing in or doing anything, and end its sessions now. */
export const disableUser = staffMutation({
  permission: PERMISSIONS.USERS_MANAGE,
  audit: "user.disable",
  args: { userId: v.id("users"), reason: v.optional(v.string()) },
  handler: async (ctx, args) => {
    requireNotDemo(ctx.user);
    const user = await manageable(ctx, ctx.user, args.userId);
    await assertNotLastOwner(ctx, user);
    if (user.disabledAt === undefined) {
      await ctx.db.patch(user._id, {
        disabledAt: Date.now(),
        disabledReason: optionalText(args.reason, { field: "reason", max: 300 }),
        disabledByUserId: ctx.user._id,
      });
    }
    const sessionsEnded = await endAllSessions(ctx, user._id);
    await ctx.audit({ entityType: "users", entityId: user._id, metadata: { sessionsEnded } });
    return { ok: true, sessionsEnded };
  },
});

export const enableUser = staffMutation({
  permission: PERMISSIONS.USERS_MANAGE,
  audit: "user.enable",
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    requireNotDemo(ctx.user);
    const user = await manageable(ctx, ctx.user, args.userId);
    await ctx.db.patch(user._id, { disabledAt: undefined, disabledReason: undefined, disabledByUserId: undefined });
    await ctx.audit({ entityType: "users", entityId: user._id });
    return { ok: true };
  },
});

/** Sign an account out everywhere (a lost phone, a suspected takeover). */
export const endUserSessions = staffMutation({
  permission: PERMISSIONS.USERS_MANAGE,
  audit: "user.end_sessions",
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    requireNotDemo(ctx.user);
    const user = await manageable(ctx, ctx.user, args.userId);
    const sessionsEnded = await endAllSessions(ctx, user._id);
    await ctx.audit({ entityType: "users", entityId: user._id, metadata: { sessionsEnded } });
    return { ok: true, sessionsEnded };
  },
});

export const listProviders = staffQuery({
  permission: PERMISSIONS.USERS_MANAGE,
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db
      .query("users")
      .withIndex("by_tenant", (q) => q.eq("tenantId", ctx.user.tenantId))
      .collect();
    const out = [];
    for (const u of users) {
      const profile = u.providerProfile;
      if (profile === undefined || u.deletedAt !== undefined) continue;
      const node = profile.homeNodeId !== undefined ? await ctx.db.get(profile.homeNodeId) : null;
      out.push({
        _id: u._id,
        name: u.name ?? "Provider",
        accountStatus: statusOf(u),
        type: profile.type,
        capabilities: profile.capabilities,
        approvedCapabilities: profile.approvedCapabilities ?? profile.capabilities,
        serviceTypes: profile.serviceTypes ?? [],
        vehicle: profile.vehicle ?? null,
        homeNodeId: profile.homeNodeId ?? null,
        homeNodeName: node?.name ?? null,
        ratingAvg: profile.ratingAvg,
        ratingCount: profile.ratingCount,
        status: profile.status,
      });
    }
    return out;
  },
});

/**
 * Set what a provider is approved to do: their type, the capabilities they may
 * offer (each one is a kind of fee they can earn), where they work, and whether
 * they are live. Providers cannot change these themselves.
 */
export const updateProvider = staffMutation({
  permission: PERMISSIONS.USERS_MANAGE,
  audit: "provider.update",
  args: { userId: v.id("users"), profile: providerProfile },
  handler: async (ctx, args) => {
    requireNotDemo(ctx.user);
    const user = await manageable(ctx, ctx.user, args.userId);
    const profile = args.profile;
    if (profile.homeNodeId !== undefined) await getInTenant(ctx, ctx.user.tenantId, profile.homeNodeId);
    const capabilities = [...new Set(profile.capabilities)];
    const previous = user.providerProfile;
    await ctx.db.patch(user._id, {
      providerProfile: {
        type: profile.type,
        capabilities,
        // What the back office sets here is, by definition, what is approved.
        approvedCapabilities: capabilities,
        serviceTypes: profile.serviceTypes,
        vehicle: optionalText(profile.vehicle, { field: "vehicle", max: 60 }),
        homeNodeId: profile.homeNodeId,
        payoutAccountId: previous?.payoutAccountId,
        // Ratings belong to reviews, not to this form.
        ratingAvg: previous?.ratingAvg ?? 0,
        ratingCount: previous?.ratingCount ?? 0,
        ratingSum: previous?.ratingSum,
        status: profile.status,
        // Paused here means suspended: only the back office lifts it.
        pausedByOperator: profile.status === "paused" ? true : undefined,
      },
    });
    await ctx.audit({ entityType: "users", entityId: user._id, metadata: { type: profile.type, capabilities, status: profile.status, homeNodeId: profile.homeNodeId ?? null } });
    return { ok: true };
  },
});
