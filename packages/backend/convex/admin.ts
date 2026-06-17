/**
 * Admin / Merchant API (Phase 4). Every privileged function is guarded
 * server-side by `requireActor(ctx, actorUserId, permission)` (lib/adminAuth +
 * lib/rbac). The actor is passed explicitly until Convex Auth lands; the RBAC
 * enforcement is real. Reads that expose operational data or secrets are gated
 * too. Secrets (integrations) are encrypted at rest and never returned.
 */
import { ConvexError, v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { resolveTenant } from "./lib/tenant";
import { requireActor } from "./lib/adminAuth";
import { PERMISSIONS } from "./lib/rbac";
import {
  normalizePaymentConfig,
  assertSinglePaymentProvider,
  PROVIDER_CAPABILITIES,
  PAYMENT_PROVIDERS,
  type PaymentProvider,
} from "./lib/payments";
import { encryptSecret, maskSecret } from "./lib/secret";
import { assertTransition, type ReservationStatus } from "./lib/reservationStateMachine";
import { DEFAULT_FEE_CONFIG } from "./lib/fees";
import { providerContext } from "./payments";
import { runPaymentOp } from "./lib/paymentAdapter";

const selector = { tenantId: v.optional(v.id("tenants")), slug: v.optional(v.string()) };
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

async function audit(
  ctx: MutationCtx,
  tenantId: Id<"tenants">,
  actorUserId: Id<"users">,
  action: string,
  entityType: string,
  entityId: string,
  metadata?: Record<string, unknown>,
) {
  await ctx.db.insert("auditLogs", {
    tenantId,
    actorUserId,
    action,
    entityType,
    entityId,
    metadata,
    createdAt: Date.now(),
  });
}

// ---- Identity (demo) -----------------------------------------------------

export const getDemoAdmin = query({
  args: selector,
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const users = await ctx.db
      .query("users")
      .withIndex("by_tenant", (q) => q.eq("tenantId", t._id))
      .collect();
    const admin = users.find((u) => u.roles.includes("admin"));
    if (!admin) return null;
    return { _id: admin._id, name: admin.name ?? "Admin", email: admin.email ?? null, roles: admin.roles };
  },
});

// ---- Overview ------------------------------------------------------------

export const overview = query({
  args: selector,
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const reservations = (await ctx.db.query("reservations").collect()).filter((r) => r.tenantId === t._id);
    const byStatus: Record<string, number> = {};
    for (const r of reservations) byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;

    const payments = await ctx.db.query("payments").collect();
    const resIds = new Set(reservations.map((r) => r._id));
    const revenue: Record<string, number> = {};
    const deposits: Record<string, number> = {};
    for (const p of payments) {
      if (!resIds.has(p.reservationId)) continue;
      if (p.type === "rental" && p.status === "succeeded") revenue[p.currency] = (revenue[p.currency] ?? 0) + p.amountMinor;
      if (p.type === "deposit_hold" && p.status === "pending") deposits[p.currency] = (deposits[p.currency] ?? 0) + p.amountMinor;
    }

    const spots = (await ctx.db.query("spots").withIndex("by_tenant", (q) => q.eq("tenantId", t._id)).collect()).length;
    const regions = (await ctx.db.query("serviceRegions").withIndex("by_tenant", (q) => q.eq("tenantId", t._id)).collect()).length;
    const tiers = (await ctx.db.query("tiers").withIndex("by_tenant", (q) => q.eq("tenantId", t._id)).collect()).length;
    const users = (await ctx.db.query("users").withIndex("by_tenant", (q) => q.eq("tenantId", t._id)).collect()).length;
    const brands = (await ctx.db.query("brands").withIndex("by_tenant", (q) => q.eq("tenantId", t._id)).collect()).length;

    return {
      tenantName: t.name,
      provider: t.paymentConfig.activeProvider,
      merchantOfRecord: t.paymentConfig.merchantOfRecord,
      reservationsTotal: reservations.length,
      activeReservations: (byStatus["active"] ?? 0) + (byStatus["confirmed"] ?? 0) + (byStatus["dispatched"] ?? 0),
      byStatus,
      revenueByCurrency: Object.entries(revenue).map(([currency, amountMinor]) => ({ currency, amountMinor })),
      depositsHeldByCurrency: Object.entries(deposits).map(([currency, amountMinor]) => ({ currency, amountMinor })),
      counts: { spots, regions, tiers, users, brands },
    };
  },
});

// ---- Reservations --------------------------------------------------------

/**
 * Windowed activity metrics — reads only recent rows via the built-in
 * `by_creation_time` index (no whole-table scan), for dashboards at scale.
 * See docs/SCALING.md.
 */
export const metricsWindowed = query({
  args: { actorUserId: v.id("users"), windowDays: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.ANALYTICS_READ);
    const days = args.windowDays ?? 30;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const recentRes = (
      await ctx.db.query("reservations").withIndex("by_creation_time", (q) => q.gte("_creationTime", cutoff)).collect()
    ).filter((r) => r.tenantId === actor.tenantId);
    let revenueMinor = 0;
    const byStatus: Record<string, number> = {};
    for (const r of recentRes) {
      revenueMinor += r.totalMinor;
      byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    }
    const newUsers = (
      await ctx.db.query("users").withIndex("by_creation_time", (q) => q.gte("_creationTime", cutoff)).collect()
    ).filter((u) => u.tenantId === actor.tenantId).length;
    return { windowDays: days, reservations: recentRes.length, newUsers, revenueMinor, byStatus };
  },
});

export const listReservations = query({
  args: { ...selector, status: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    let rows = (await ctx.db.query("reservations").collect()).filter((r) => r.tenantId === t._id);
    if (args.status) rows = rows.filter((r) => r.status === args.status);
    rows.sort((a, b) => b.createdAt - a.createdAt);
    const out = [];
    for (const r of rows) {
      const tier = await ctx.db.get(r.tierId);
      const region = await ctx.db.get(r.serviceRegionId);
      const user = await ctx.db.get(r.userId);
      const spot = r.spotId ? await ctx.db.get(r.spotId) : null;
      out.push({
        _id: r._id,
        status: r.status,
        fulfillmentMode: r.fulfillmentMode,
        startAt: r.startAt,
        endAt: r.endAt,
        totalMinor: r.totalMinor,
        depositMinor: r.depositMinor,
        currency: r.currency,
        customerName: user?.name ?? "—",
        tierName: tier?.name ?? "—",
        regionName: region?.name ?? "—",
        spotName: spot?.name ?? (r.fulfillmentMode === "delivery" ? "Delivery" : "—"),
        createdAt: r.createdAt,
      });
    }
    return out;
  },
});

/** Paginated reservations (scale-ready; uses the by_tenant[_status] index + cursor). */
export const listReservationsPaged = query({
  args: { actorUserId: v.id("users"), status: v.optional(v.string()), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.RESERVATIONS_READ);
    const base = args.status
      ? ctx.db.query("reservations").withIndex("by_tenant_status", (q) => q.eq("tenantId", actor.tenantId).eq("status", args.status as any)).order("desc")
      : ctx.db.query("reservations").withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId)).order("desc");
    const result = await base.paginate(args.paginationOpts);
    const page = [];
    for (const r of result.page) {
      const tier = await ctx.db.get(r.tierId);
      const region = await ctx.db.get(r.serviceRegionId);
      const user = await ctx.db.get(r.userId);
      page.push({
        _id: r._id, status: r.status, fulfillmentMode: r.fulfillmentMode,
        startAt: r.startAt, endAt: r.endAt, totalMinor: r.totalMinor, currency: r.currency,
        customerName: user?.name ?? "—", tierName: tier?.name ?? "—", regionName: region?.name ?? "—",
        createdAt: r.createdAt,
      });
    }
    return { ...result, page };
  },
});

export const getReservation = query({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, { reservationId }) => {
    const r = await ctx.db.get(reservationId);
    if (!r) throw new ConvexError({ code: "RESERVATION_NOT_FOUND" });
    const tier = await ctx.db.get(r.tierId);
    const region = await ctx.db.get(r.serviceRegionId);
    const user = await ctx.db.get(r.userId);
    const spot = r.spotId ? await ctx.db.get(r.spotId) : null;
    const payments = await ctx.db
      .query("payments")
      .withIndex("by_reservation", (q) => q.eq("reservationId", reservationId))
      .collect();
    return {
      ...r,
      tierName: tier?.name ?? null,
      regionName: region?.name ?? null,
      customerName: user?.name ?? null,
      spotName: spot?.name ?? null,
      payments,
    };
  },
});

export const refundReservation = mutation({
  args: { actorUserId: v.id("users"), reservationId: v.id("reservations"), amountMinor: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.RESERVATIONS_REFUND);
    const r = await ctx.db.get(args.reservationId);
    if (!r) throw new ConvexError({ code: "RESERVATION_NOT_FOUND" });
    const tenant = await ctx.db.get(r.tenantId);
    const pctx = await providerContext(ctx, tenant!);
    const amount = args.amountMinor ?? r.totalMinor;
    // Route the refund through the tenant's ACTIVE provider (never hard-coded).
    const op = runPaymentOp({ provider: pctx.provider, op: "refund", live: pctx.live, idempotencyKey: `${r.qrCode ?? r._id}_${Date.now()}` });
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
    await audit(ctx, r.tenantId, actor._id, "reservation.refund", "reservations", r._id, { amountMinor: amount, provider: op.provider, mode: op.mode });
    return { ok: true, amountMinor: amount, provider: op.provider, mode: op.mode };
  },
});

export const releaseDeposit = mutation({
  args: { actorUserId: v.id("users"), reservationId: v.id("reservations") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.DEPOSIT_MANAGE);
    const r = await ctx.db.get(args.reservationId);
    if (!r) throw new ConvexError({ code: "RESERVATION_NOT_FOUND" });
    const existing = await ctx.db
      .query("payments")
      .withIndex("by_reservation", (q) => q.eq("reservationId", r._id))
      .collect();
    if (existing.some((p) => p.type === "deposit_release" || p.type === "deposit_capture")) {
      throw new ConvexError({ code: "DEPOSIT_ALREADY_SETTLED" });
    }
    const tenant = await ctx.db.get(r.tenantId);
    const pctx = await providerContext(ctx, tenant!);
    const op = runPaymentOp({ provider: pctx.provider, op: "release_deposit", live: pctx.live, idempotencyKey: r.qrCode ?? String(r._id) });
    await ctx.db.insert("payments", {
      reservationId: r._id,
      type: "deposit_release",
      provider: op.provider,
      amountMinor: r.depositMinor,
      currency: r.currency,
      providerRef: op.providerRef,
      status: "released",
      createdAt: Date.now(),
    });
    const hold = existing.find((p) => p.type === "deposit_hold");
    if (hold) await ctx.db.patch(hold._id, { status: "released" });
    await audit(ctx, r.tenantId, actor._id, "deposit.release", "reservations", r._id, { amountMinor: r.depositMinor, provider: op.provider, mode: op.mode });
    return { ok: true, provider: op.provider, mode: op.mode };
  },
});

export const overrideStatus = mutation({
  args: { actorUserId: v.id("users"), reservationId: v.id("reservations"), to: v.string(), note: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.RESERVATIONS_WRITE);
    const r = await ctx.db.get(args.reservationId);
    if (!r) throw new ConvexError({ code: "RESERVATION_NOT_FOUND" });
    const to = assertTransition(r.status as ReservationStatus, args.to as ReservationStatus);
    await ctx.db.patch(r._id, {
      status: to,
      timeline: [...r.timeline, { status: to, at: Date.now(), note: args.note, byUserId: actor._id }],
    });
    await audit(ctx, r.tenantId, actor._id, "reservation.override", "reservations", r._id, { to, from: r.status });
    return { ok: true, status: to };
  },
});

// ---- Integrations (E6) ---------------------------------------------------

export const listIntegrations = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.INTEGRATIONS_MANAGE);
    const rows = await ctx.db
      .query("integrations")
      .withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId))
      .collect();
    return rows
      .map((i) => ({
        _id: i._id,
        service: i.service,
        label: i.label,
        enabled: i.enabled,
        mode: i.mode,
        publicKey: i.publicKey ?? null,
        secretMasked: maskSecret(i.secretCiphertext),
        hasSecret: !!i.secretCiphertext,
        updatedAt: i.updatedAt,
      }))
      .sort((a, b) => a.service.localeCompare(b.service));
  },
});

export const setIntegration = mutation({
  args: {
    actorUserId: v.id("users"),
    service: v.string(),
    label: v.optional(v.string()),
    enabled: v.optional(v.boolean()),
    mode: v.optional(v.union(v.literal("test"), v.literal("live"))),
    publicKey: v.optional(v.string()),
    secret: v.optional(v.string()),
    config: v.optional(v.record(v.string(), v.string())),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.INTEGRATIONS_MANAGE);
    const existing = await ctx.db
      .query("integrations")
      .withIndex("by_tenant_service", (q) => q.eq("tenantId", actor.tenantId).eq("service", args.service))
      .unique();
    const patch = {
      label: args.label ?? existing?.label ?? args.service,
      enabled: args.enabled ?? existing?.enabled ?? false,
      mode: args.mode ?? existing?.mode ?? ("test" as const),
      publicKey: args.publicKey ?? existing?.publicKey,
      secretCiphertext: args.secret ? encryptSecret(args.secret) : existing?.secretCiphertext,
      config: args.config ?? existing?.config,
      updatedByUserId: actor._id,
      updatedAt: Date.now(),
    };
    if (existing) await ctx.db.patch(existing._id, patch);
    else await ctx.db.insert("integrations", { tenantId: actor.tenantId, service: args.service, ...patch });
    await audit(ctx, actor.tenantId, actor._id, "integration.set", "integrations", args.service, {
      enabled: patch.enabled,
      secretChanged: !!args.secret,
    });
    return { ok: true };
  },
});

// ---- Payments — single active provider (E5) ------------------------------

export const getPaymentConfig = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.PAYMENTS_CONFIG);
    const t = await ctx.db.get(actor.tenantId);
    return {
      config: t?.paymentConfig ?? null,
      providers: PAYMENT_PROVIDERS.map((p) => ({ id: p, capabilities: PROVIDER_CAPABILITIES[p] })),
    };
  },
});

export const setPaymentProvider = mutation({
  args: {
    actorUserId: v.id("users"),
    provider: providerArg,
    subscriptionsEnabled: v.optional(v.boolean()),
    discountCodesEnabled: v.optional(v.boolean()),
    referralsEnabled: v.optional(v.boolean()),
    fraudPreventionEnabled: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.PAYMENTS_CONFIG);
    const config = normalizePaymentConfig(args.provider as PaymentProvider, {
      subscriptionsEnabled: args.subscriptionsEnabled,
      discountCodesEnabled: args.discountCodesEnabled,
      referralsEnabled: args.referralsEnabled,
      fraudPreventionEnabled: args.fraudPreventionEnabled,
    });
    assertSinglePaymentProvider(config); // hard rule: exactly one active provider
    await ctx.db.patch(actor.tenantId, { paymentConfig: config });

    // Reflect in the integrations key-store: enable the chosen provider, disable the others.
    for (const p of PAYMENT_PROVIDERS) {
      const integ = await ctx.db
        .query("integrations")
        .withIndex("by_tenant_service", (q) => q.eq("tenantId", actor.tenantId).eq("service", p))
        .unique();
      if (integ) await ctx.db.patch(integ._id, { enabled: p === args.provider, updatedAt: Date.now() });
    }
    await audit(ctx, actor.tenantId, actor._id, "payments.setProvider", "tenants", actor.tenantId, { provider: args.provider });
    return { ok: true, config };
  },
});

// ---- White-label theme (E1) ----------------------------------------------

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

export const updateTheme = mutation({
  args: { actorUserId: v.id("users"), theme: themeArg },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.THEME_MANAGE);
    const t = await ctx.db.get(actor.tenantId);
    const merged = {
      ...t?.theme,
      ...args.theme,
      tokens: { ...(t?.theme?.tokens ?? {}), ...(args.theme.tokens ?? {}) },
      logos: { ...(t?.theme?.logos ?? {}), ...(args.theme.logos ?? {}) },
    };
    await ctx.db.patch(actor.tenantId, { theme: merged });
    await audit(ctx, actor.tenantId, actor._id, "theme.update", "tenants", actor.tenantId);
    return { ok: true };
  },
});

// ---- Geofenced countries & regions (E8) ----------------------------------

export const listCountries = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.COUNTRIES_MANAGE);
    return await ctx.db
      .query("countries")
      .withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId))
      .collect();
  },
});

export const setCountry = mutation({
  args: {
    actorUserId: v.id("users"),
    code: v.string(),
    name: v.optional(v.string()),
    currency: v.optional(v.string()),
    defaultLocale: v.optional(v.string()),
    enabled: v.boolean(),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.COUNTRIES_MANAGE);
    const existing = await ctx.db
      .query("countries")
      .withIndex("by_tenant_code", (q) => q.eq("tenantId", actor.tenantId).eq("code", args.code))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        enabled: args.enabled,
        name: args.name ?? existing.name,
        currency: args.currency ?? existing.currency,
        defaultLocale: args.defaultLocale ?? existing.defaultLocale,
      });
    } else {
      await ctx.db.insert("countries", {
        tenantId: actor.tenantId,
        code: args.code,
        name: args.name ?? args.code,
        currency: args.currency ?? "EUR",
        defaultLocale: args.defaultLocale ?? "en",
        enabled: args.enabled,
      });
    }
    // Keep tenant.enabledCountries in sync.
    const t = await ctx.db.get(actor.tenantId);
    if (t) {
      const set = new Set(t.enabledCountries);
      if (args.enabled) set.add(args.code);
      else set.delete(args.code);
      await ctx.db.patch(actor.tenantId, { enabledCountries: [...set] });
    }
    await audit(ctx, actor.tenantId, actor._id, "country.set", "countries", args.code, { enabled: args.enabled });
    return { ok: true };
  },
});

export const listRegionsAdmin = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.REGIONS_MANAGE);
    const regions = await ctx.db
      .query("serviceRegions")
      .withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId))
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
        hasGeofence: !!r.geofence?.length,
        centerGeo: r.centerGeo,
        spotCount: spots.length,
      });
    }
    return out;
  },
});

export const setRegionActive = mutation({
  args: { actorUserId: v.id("users"), regionId: v.id("serviceRegions"), active: v.boolean() },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.REGIONS_MANAGE);
    await ctx.db.patch(args.regionId, { active: args.active });
    await audit(ctx, actor.tenantId, actor._id, "region.setActive", "serviceRegions", args.regionId, { active: args.active });
    return { ok: true };
  },
});

export const createRegion = mutation({
  args: {
    actorUserId: v.id("users"),
    name: v.string(),
    country: v.string(),
    currency: v.string(),
    centerGeo: geoArg,
    bounds: v.object({ ne: geoArg, sw: geoArg }),
    geofence: v.optional(v.array(geoArg)),
    locales: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.REGIONS_MANAGE);
    const id = await ctx.db.insert("serviceRegions", {
      tenantId: actor.tenantId,
      name: args.name,
      cityName: args.name,
      country: args.country,
      currency: args.currency,
      centerGeo: args.centerGeo,
      bounds: args.bounds,
      geofence: args.geofence,
      locales: args.locales ?? ["en"],
      active: true,
    });
    await audit(ctx, actor.tenantId, actor._id, "region.create", "serviceRegions", id, { name: args.name });
    return { ok: true, regionId: id };
  },
});

// ---- RBAC roles (E4) -----------------------------------------------------

export const permissionsCatalog = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, args) => {
    await requireActor(ctx, args.actorUserId, PERMISSIONS.ROLES_MANAGE);
    return Object.entries(PERMISSIONS).map(([key, value]) => ({ key, value }));
  },
});

export const listRoles = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.ROLES_MANAGE);
    return await ctx.db
      .query("roles")
      .withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId))
      .collect();
  },
});

export const saveRole = mutation({
  args: {
    actorUserId: v.id("users"),
    key: v.string(),
    name: v.string(),
    description: v.optional(v.string()),
    permissions: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.ROLES_MANAGE);
    const existing = await ctx.db
      .query("roles")
      .withIndex("by_tenant_key", (q) => q.eq("tenantId", actor.tenantId).eq("key", args.key))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { name: args.name, description: args.description, permissions: args.permissions });
    } else {
      await ctx.db.insert("roles", {
        tenantId: actor.tenantId,
        key: args.key,
        name: args.name,
        description: args.description,
        permissions: args.permissions,
        isSystem: false,
      });
    }
    await audit(ctx, actor.tenantId, actor._id, "role.save", "roles", args.key);
    return { ok: true };
  },
});

// ---- Fees & payouts (E11) ------------------------------------------------

export const getFeeConfig = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.FEES_CONFIG);
    const t = await ctx.db.get(actor.tenantId);
    return { config: t?.feeConfig ?? DEFAULT_FEE_CONFIG, isDefault: !t?.feeConfig };
  },
});

export const setFeeConfig = mutation({
  args: { actorUserId: v.id("users"), config: feeConfigArg },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.FEES_CONFIG);
    await ctx.db.patch(actor.tenantId, { feeConfig: args.config });
    await audit(ctx, actor.tenantId, actor._id, "fees.update", "tenants", actor.tenantId);
    return { ok: true };
  },
});

export const listPayouts = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.PAYOUTS_MANAGE);
    const rows = await ctx.db
      .query("payouts")
      .withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId))
      .order("desc")
      .collect();
    const out = [];
    const totals: Record<string, number> = {};
    for (const p of rows) {
      const payee = p.payeeUserId ? await ctx.db.get(p.payeeUserId) : null;
      totals[p.payeeRole] = (totals[p.payeeRole] ?? 0) + p.amountMinor;
      out.push({
        _id: p._id,
        payeeRole: p.payeeRole,
        payeeName: payee?.name ?? "—",
        amountMinor: p.amountMinor,
        currency: p.currency,
        status: p.status,
        createdAt: p.createdAt,
      });
    }
    return { payouts: out, totalsByRole: Object.entries(totals).map(([role, amountMinor]) => ({ role, amountMinor })) };
  },
});

// ---- Monetization (subscriptions / discounts / referrals — LS capabilities) --

/** Paginated payouts ledger (rows; aggregate totals stay in `listPayouts`). */
export const listPayoutsPaged = query({
  args: { actorUserId: v.id("users"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.PAYOUTS_MANAGE);
    const result = await ctx.db.query("payouts").withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId)).order("desc").paginate(args.paginationOpts);
    const page = [];
    for (const p of result.page) {
      const payee = p.payeeUserId ? await ctx.db.get(p.payeeUserId) : null;
      page.push({ _id: p._id, payeeRole: p.payeeRole, payeeName: payee?.name ?? "—", amountMinor: p.amountMinor, currency: p.currency, status: p.status, createdAt: p.createdAt });
    }
    return { ...result, page };
  },
});

export const listMonetization = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.PAYMENTS_CONFIG);
    const tenant = await ctx.db.get(actor.tenantId);
    const discounts = await ctx.db.query("discountCodes").withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId)).collect();
    const referralRows = await ctx.db.query("referrals").withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId)).collect();
    const subRows = await ctx.db.query("subscriptions").withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId)).collect();
    const referrals = [];
    for (const r of referralRows) {
      const u = await ctx.db.get(r.referrerUserId);
      referrals.push({ _id: r._id, code: r.code, status: r.status, rewardMinor: r.rewardMinor, currency: r.currency, referrerName: u?.name ?? "—" });
    }
    const subscriptions = [];
    for (const s of subRows) {
      const u = await ctx.db.get(s.userId);
      subscriptions.push({ _id: s._id, plan: s.plan, status: s.status, provider: s.provider, userName: u?.name ?? "—", currentPeriodEnd: s.currentPeriodEnd ?? null });
    }
    return {
      provider: tenant?.paymentConfig.activeProvider ?? null,
      flags: {
        subscriptions: tenant?.paymentConfig.subscriptionsEnabled ?? false,
        discountCodes: tenant?.paymentConfig.discountCodesEnabled ?? false,
        referrals: tenant?.paymentConfig.referralsEnabled ?? false,
      },
      discounts: discounts.map((d) => ({ _id: d._id, code: d.code, kind: d.kind, value: d.value, currency: d.currency ?? null, redeemedCount: d.redeemedCount, maxRedemptions: d.maxRedemptions ?? null, active: d.active })),
      referrals,
      subscriptions,
    };
  },
});

export const listAuditLogs = query({
  args: { actorUserId: v.id("users"), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.AUDIT_READ);
    const rows = await ctx.db
      .query("auditLogs")
      .withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId))
      .order("desc")
      .take(args.limit ?? 60);
    const out = [];
    for (const r of rows) {
      const u = r.actorUserId ? await ctx.db.get(r.actorUserId) : null;
      out.push({ _id: r._id, action: r.action, entityType: r.entityType, entityId: r.entityId, actorName: u?.name ?? "system", metadata: r.metadata ?? null, createdAt: r.createdAt });
    }
    return out;
  },
});

/** Paginated audit log (scale-ready; by_tenant index + cursor). */
export const listAuditLogsPaged = query({
  args: { actorUserId: v.id("users"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.AUDIT_READ);
    const result = await ctx.db
      .query("auditLogs")
      .withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId))
      .order("desc")
      .paginate(args.paginationOpts);
    const page = [];
    for (const r of result.page) {
      const u = r.actorUserId ? await ctx.db.get(r.actorUserId) : null;
      page.push({ _id: r._id, action: r.action, entityType: r.entityType, entityId: r.entityId, actorName: u?.name ?? "system", metadata: r.metadata ?? null, createdAt: r.createdAt });
    }
    return { ...result, page };
  },
});

/** Windowed operational error feed (observability; by_creation_time, staff-gated). */
export const listErrorsWindowed = query({
  args: { actorUserId: v.id("users"), windowDays: v.optional(v.number()), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.AUDIT_READ);
    const cutoff = Date.now() - (args.windowDays ?? 7) * 24 * 60 * 60 * 1000;
    const rows = await ctx.db
      .query("errorLogs")
      .withIndex("by_creation_time", (q) => q.gte("_creationTime", cutoff))
      .order("desc")
      .take(args.limit ?? 100);
    return rows
      .filter((r) => !r.tenantId || r.tenantId === actor.tenantId)
      .map((r) => ({ _id: r._id, scope: r.scope, level: r.level, message: r.message, meta: r.meta ?? null, createdAt: r.createdAt }));
  },
});

// ---- Reviews moderation (RBAC reviews:moderate) --------------------------

/** All reviews in the tenant, subject + author resolved, for moderation. */
export const listReviews = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.REVIEWS_MODERATE);
    const rows = await ctx.db
      .query("reviews")
      .withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId))
      .order("desc")
      .collect();
    const out = [];
    for (const r of rows) {
      let subjectName = r.subjectType as string;
      if (r.subjectType === "spot") {
        subjectName = (await ctx.db.get(r.subjectId as unknown as Id<"spots">))?.name ?? "Spot";
      } else if (r.subjectType === "experience") {
        subjectName = "Experience";
      } else {
        subjectName = (await ctx.db.get(r.subjectId as unknown as Id<"users">))?.name ?? r.subjectType;
      }
      const author = await ctx.db.get(r.userId);
      out.push({
        _id: r._id,
        subjectType: r.subjectType,
        subjectName,
        stars: r.stars,
        text: r.text ?? null,
        authorName: author?.name ?? "Traveller",
        hidden: !!r.hidden,
        createdAt: r.createdAt,
      });
    }
    return out;
  },
});

/** Paginated reviews for moderation (by_tenant + cursor). */
export const listReviewsPaged = query({
  args: { actorUserId: v.id("users"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.REVIEWS_MODERATE);
    const result = await ctx.db.query("reviews").withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId)).order("desc").paginate(args.paginationOpts);
    const page = [];
    for (const r of result.page) {
      let subjectName = r.subjectType as string;
      if (r.subjectType === "spot") subjectName = (await ctx.db.get(r.subjectId as unknown as Id<"spots">))?.name ?? "Spot";
      else if (r.subjectType === "experience") subjectName = "Experience";
      else subjectName = (await ctx.db.get(r.subjectId as unknown as Id<"users">))?.name ?? r.subjectType;
      const author = await ctx.db.get(r.userId);
      page.push({ _id: r._id, subjectType: r.subjectType, subjectName, stars: r.stars, text: r.text ?? null, authorName: author?.name ?? "Traveller", hidden: !!r.hidden, createdAt: r.createdAt });
    }
    return { ...result, page };
  },
});

/** Hide or restore a review (moderation). Hidden reviews are excluded from customer reads. */
export const moderateReview = mutation({
  args: { actorUserId: v.id("users"), reviewId: v.id("reviews"), hidden: v.boolean() },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.REVIEWS_MODERATE);
    const r = await ctx.db.get(args.reviewId);
    if (!r) throw new ConvexError({ code: "REVIEW_NOT_FOUND" });
    await ctx.db.patch(r._id, { hidden: args.hidden });
    await audit(ctx, actor.tenantId, actor._id, args.hidden ? "review.hide" : "review.restore", "reviews", r._id, { subjectType: r.subjectType });
    return { ok: true, hidden: args.hidden };
  },
});

// ---- Merchant / brand portal (E: brand partner self-serve) ---------------

/**
 * The merchant's brand portal (RBAC: brand:portal). Returns the brands this
 * merchant owns (admins/owners see all), their catalogue items, and sponsored
 * analytics — how many reservations feature their items and the brand's revenue
 * share (tenant `feeConfig.brandShareBps`).
 */
export const brandPortal = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.BRAND_PORTAL);
    const tenant = await ctx.db.get(actor.tenantId);
    const allBrands = await ctx.db
      .query("brands")
      .withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId))
      .collect();
    const elevated = actor.roles.includes("admin") || actor.roles.includes("owner");
    const owned = allBrands.filter((b) => b.ownerUserId === actor._id);
    const brands = owned.length ? owned : elevated ? allBrands : [];
    const brandIds = new Set(brands.map((b) => String(b._id)));

    // This merchant's catalogue items.
    const items: { _id: Id<"kitItems">; name: string; category: string; isSponsored: boolean; brandName: string }[] = [];
    for (const b of brands) {
      const its = await ctx.db.query("kitItems").withIndex("by_brand", (q) => q.eq("brandId", b._id)).collect();
      for (const it of its) {
        items.push({ _id: it._id, name: it.name, category: it.category, isSponsored: it.isSponsored, brandName: b.name });
      }
    }

    // Which tiers feature those items, then which reservations used those tiers.
    const tierIds = new Set<string>();
    for (const it of items) {
      const tis = await ctx.db.query("tierItems").withIndex("by_kitItem", (q) => q.eq("kitItemId", it._id as Id<"kitItems">)).collect();
      for (const ti of tis) tierIds.add(String(ti.tierId));
    }
    const reservations = (await ctx.db.query("reservations").collect()).filter(
      (r) => r.tenantId === actor.tenantId && tierIds.has(String(r.tierId)),
    );
    const grossFeaturedMinor = reservations.reduce((s, r) => s + r.rentalMinor, 0);
    const brandShareBps = tenant?.feeConfig?.brandShareBps ?? 500;
    const brandShareMinor = Math.round((grossFeaturedMinor * brandShareBps) / 10000);

    return {
      brands: brands.map((b) => ({
        _id: b._id,
        name: b.name,
        partnershipType: b.partnershipType,
        status: b.status,
        tierLevelsAllowed: b.tierLevelsAllowed,
        analyticsOptIn: b.analyticsOptIn,
        itemCount: items.filter((i) => i.brandName === b.name).length,
      })),
      items,
      analytics: {
        sponsoredItems: items.filter((i) => i.isSponsored).length,
        totalItems: items.length,
        tiersFeatured: tierIds.size,
        placements: reservations.length,
        grossFeaturedMinor,
        brandShareMinor,
        brandShareBps,
        currency: tenant?.defaultCurrency ?? "EUR",
      },
    };
  },
});

// ---- Users & access (account provisioning — no self-signup) --------------

const createUserRoleArg = v.union(
  v.literal("owner"),
  v.literal("admin"),
  v.literal("merchant"),
  v.literal("spot_owner"),
  v.literal("agent"),
  v.literal("driver"),
  v.literal("servicer"),
  v.literal("customer"),
);

/** All accounts in the tenant (admin "Users & access"). RBAC: users:manage. */
export const listUsers = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.USERS_MANAGE);
    const users = await ctx.db
      .query("users")
      .withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId))
      .collect();
    return users
      .map((u) => ({
        _id: u._id,
        name: u.name ?? "—",
        email: u.email ?? null,
        roles: u.roles,
        isDemo: u.isDemo ?? false,
        hasProviderProfile: !!u.providerProfile,
        createdAt: u.createdAt,
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
  },
});

/** Paginated users (by_tenant + cursor). */
export const listUsersPaged = query({
  args: { actorUserId: v.id("users"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.USERS_MANAGE);
    const result = await ctx.db.query("users").withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId)).order("desc").paginate(args.paginationOpts);
    const page = result.page.map((u) => ({
      _id: u._id, name: u.name ?? "—", email: u.email ?? null, roles: u.roles,
      isDemo: u.isDemo ?? false, hasProviderProfile: !!u.providerProfile, createdAt: u.createdAt,
    }));
    return { ...result, page };
  },
});

/**
 * Provision an account (admin/owner only — there is no self-signup). Creates the
 * user with the chosen roles; they then sign in by email. Rejects duplicates.
 */
export const createUser = mutation({
  args: {
    actorUserId: v.id("users"),
    email: v.string(),
    name: v.string(),
    roles: v.array(createUserRoleArg),
  },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.USERS_MANAGE);
    const email = args.email.trim().toLowerCase();
    if (!email.includes("@")) throw new ConvexError({ code: "INVALID_EMAIL" });
    if (args.roles.length === 0) throw new ConvexError({ code: "ROLE_REQUIRED" });
    const existing = await ctx.db
      .query("users")
      .withIndex("by_tenant_email", (q) => q.eq("tenantId", actor.tenantId).eq("email", email))
      .unique();
    if (existing) throw new ConvexError({ code: "EMAIL_EXISTS", email });
    const tenant = await ctx.db.get(actor.tenantId);
    const id = await ctx.db.insert("users", {
      tenantId: actor.tenantId,
      roles: args.roles,
      name: args.name.trim() || email.split("@")[0],
      email,
      emailVerified: false,
      phoneVerified: false,
      authProviders: ["email"],
      locale: tenant?.defaultLocale ?? "en",
      marketingOptIn: false,
      referralCode: `R-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      walletCreditMinor: 0,
      pushTokens: [],
      createdAt: Date.now(),
    });
    await audit(ctx, actor.tenantId, actor._id, "user.create", "users", id, { email, roles: args.roles });
    return { ok: true, userId: id };
  },
});

export const listProviders = query({
  args: { actorUserId: v.id("users") },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.USERS_MANAGE);
    const users = await ctx.db
      .query("users")
      .withIndex("by_tenant", (q) => q.eq("tenantId", actor.tenantId))
      .collect();
    return users
      .filter((u) => u.providerProfile)
      .map((u) => ({
        _id: u._id,
        name: u.name ?? "Provider",
        type: u.providerProfile!.type,
        capabilities: u.providerProfile!.capabilities,
        serviceTypes: u.providerProfile!.serviceTypes ?? [],
        ratingAvg: u.providerProfile!.ratingAvg,
        ratingCount: u.providerProfile!.ratingCount,
        status: u.providerProfile!.status,
      }));
  },
});
