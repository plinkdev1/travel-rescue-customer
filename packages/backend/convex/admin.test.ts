import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

async function setup() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.run, {});
  const admin = (await t.query(api.admin.getDemoAdmin, {}))!;
  const customer = (await t.query(api.users.getDemoCustomer, {}))!;
  return { t, admin, customer };
}

describe("admin API + RBAC", () => {
  test("privileged reads are denied to non-admins, allowed to admins", async () => {
    const { t, admin, customer } = await setup();
    await expect(
      t.query(api.admin.listIntegrations, { actorUserId: customer._id }),
    ).rejects.toThrow();
    const integrations = await t.query(api.admin.listIntegrations, { actorUserId: admin._id });
    expect(integrations.length).toBeGreaterThan(0);
  });

  test("integration secrets are encrypted at rest and never returned", async () => {
    const { t, admin } = await setup();
    await t.mutation(api.admin.setIntegration, {
      actorUserId: admin._id,
      service: "stripe",
      secret: "sk_test_supersecret_123",
      enabled: true,
    });
    const integrations = await t.query(api.admin.listIntegrations, { actorUserId: admin._id });
    const stripe = integrations.find((i) => i.service === "stripe")!;
    expect(stripe.hasSecret).toBe(true);
    expect(stripe.secretMasked).toBe("••••••••");
    // The plaintext must not leak through the read API anywhere.
    expect(JSON.stringify(integrations)).not.toContain("supersecret");
  });

  test("exactly one payment provider is active; switching is mutually exclusive", async () => {
    const { t, admin } = await setup();
    await t.mutation(api.admin.setPaymentProvider, { actorUserId: admin._id, provider: "stripe" });
    let cfg = await t.query(api.admin.getPaymentConfig, { actorUserId: admin._id });
    expect(cfg.config?.activeProvider).toBe("stripe");
    expect(cfg.config?.merchantOfRecord).toBe(false);
    let integrations = await t.query(api.admin.listIntegrations, { actorUserId: admin._id });
    expect(integrations.find((i) => i.service === "stripe")?.enabled).toBe(true);
    expect(integrations.find((i) => i.service === "lemonsqueezy")?.enabled).toBe(false);

    // Back to Lemon Squeezy → Merchant of Record returns.
    await t.mutation(api.admin.setPaymentProvider, { actorUserId: admin._id, provider: "lemonsqueezy" });
    cfg = await t.query(api.admin.getPaymentConfig, { actorUserId: admin._id });
    expect(cfg.config?.activeProvider).toBe("lemonsqueezy");
    expect(cfg.config?.merchantOfRecord).toBe(true);
    integrations = await t.query(api.admin.listIntegrations, { actorUserId: admin._id });
    expect(integrations.find((i) => i.service === "lemonsqueezy")?.enabled).toBe(true);
    expect(integrations.find((i) => i.service === "stripe")?.enabled).toBe(false);
  });

  test("custom RBAC role grants its permission to a member", async () => {
    const { t, admin } = await setup();
    await t.mutation(api.admin.saveRole, {
      actorUserId: admin._id,
      key: "auditor",
      name: "Auditor",
      permissions: ["audit:read", "integrations:manage"],
    });
    const roles = await t.query(api.admin.listRoles, { actorUserId: admin._id });
    expect(roles.find((r) => r.key === "auditor")?.permissions).toContain("integrations:manage");

    // A user holding only the custom "auditor" role can now read integrations.
    const auditorId = await t.run(async (ctx) => {
      const t0 = (await ctx.db.query("tenants").first())!;
      return ctx.db.insert("users", {
        tenantId: t0._id,
        roles: [],
        customRoleKeys: ["auditor"],
        emailVerified: false,
        phoneVerified: false,
        authProviders: [],
        locale: "en",
        marketingOptIn: false,
        referralCode: "AUD",
        walletCreditMinor: 0,
        pushTokens: [],
        createdAt: Date.now(),
      });
    });
    const asAuditor = await t.query(api.admin.listIntegrations, { actorUserId: auditorId });
    expect(asAuditor.length).toBeGreaterThan(0);
  });

  test("brand portal: a merchant sees their brand + sponsored analytics; customer denied", async () => {
    const { t, customer } = await setup();
    const merchantId = await t.run(async (ctx) =>
      (await ctx.db.query("users").collect()).find((u) => u.roles.includes("merchant"))!._id,
    );
    const portal = await t.query(api.admin.brandPortal, { actorUserId: merchantId });
    expect(portal.brands.length).toBeGreaterThan(0); // Demo Merchant owns Vesta
    expect(portal.analytics.brandShareBps).toBeGreaterThan(0);
    expect(portal.analytics.totalItems).toBeGreaterThanOrEqual(0);
    // RBAC: a customer cannot open the brand portal.
    await expect(t.query(api.admin.brandPortal, { actorUserId: customer._id })).rejects.toThrow();
  });

  test("currentUser exposes a permission hint (wildcard for admin, scoped for merchant)", async () => {
    const { t } = await setup();
    const adminSession = await t.mutation(api.auth.signInDemo, { role: "admin" });
    const adminMe = await t.query(api.auth.currentUser, { token: adminSession.token });
    expect(adminMe?.permissions).toContain("*");

    const merchSession = await t.mutation(api.auth.signInDemo, { role: "merchant" });
    const merchMe = await t.query(api.auth.currentUser, { token: merchSession.token });
    expect(merchMe?.permissions).toContain("brand:portal");
    expect(merchMe?.permissions).not.toContain("*");
  });

  test("reviews moderation: hiding a review removes it from customer reads; customer denied", async () => {
    const { t, admin, customer } = await setup();
    await expect(t.query(api.admin.listReviews, { actorUserId: customer._id })).rejects.toThrow();

    const reviews = await t.query(api.admin.listReviews, { actorUserId: admin._id });
    const spotReview = reviews.find((r) => r.subjectType === "spot")!;
    expect(spotReview.hidden).toBe(false);

    // Count what the customer currently sees for that spot.
    const subjectId = await t.run(async (ctx) => (await ctx.db.get(spotReview._id as Id<"reviews">))!.subjectId);
    const before = await t.query(api.reviews.listForSubject, { subjectType: "spot", subjectId });
    expect(before.count).toBeGreaterThan(0);

    await t.mutation(api.admin.moderateReview, { actorUserId: admin._id, reviewId: spotReview._id, hidden: true });
    const after = await t.query(api.reviews.listForSubject, { subjectType: "spot", subjectId });
    expect(after.count).toBe(before.count - 1);

    // Restore brings it back.
    await t.mutation(api.admin.moderateReview, { actorUserId: admin._id, reviewId: spotReview._id, hidden: false });
    const restored = await t.query(api.reviews.listForSubject, { subjectType: "spot", subjectId });
    expect(restored.count).toBe(before.count);
  });

  test("admin money actions: refund + deposit release append ledger entries", async () => {
    const { t, admin } = await setup();
    const reservations = await t.query(api.admin.listReservations, {});
    const target = reservations[0];
    await t.mutation(api.admin.refundReservation, { actorUserId: admin._id, reservationId: target._id });
    await t.mutation(api.admin.releaseDeposit, { actorUserId: admin._id, reservationId: target._id });
    const detail = await t.query(api.admin.getReservation, { reservationId: target._id });
    expect(detail.payments.some((p) => p.type === "refund")).toBe(true);
    expect(detail.payments.some((p) => p.type === "deposit_release")).toBe(true);
  });

  test("fee config is editable; payouts + providers reflect the multi-party model", async () => {
    const { t, admin, customer } = await setup();
    await expect(t.query(api.admin.getFeeConfig, { actorUserId: customer._id })).rejects.toThrow();

    const fc = await t.query(api.admin.getFeeConfig, { actorUserId: admin._id });
    expect(fc.config.handlerFee.value).toBeGreaterThan(0);
    await t.mutation(api.admin.setFeeConfig, {
      actorUserId: admin._id,
      config: { ...fc.config, handlerFee: { kind: "bps", value: 1800 } },
    });
    const fc2 = await t.query(api.admin.getFeeConfig, { actorUserId: admin._id });
    expect(fc2.config.handlerFee.value).toBe(1800);

    const payouts = await t.query(api.admin.listPayouts, { actorUserId: admin._id });
    expect(payouts.payouts.length).toBeGreaterThan(0);
    expect(payouts.totalsByRole.some((x: any) => x.role === "handler")).toBe(true);
    expect(payouts.totalsByRole.some((x: any) => x.role === "servicer")).toBe(true);

    const providers = await t.query(api.admin.listProviders, { actorUserId: admin._id });
    expect(providers.some((p: any) => p.type === "driver")).toBe(true);
    expect(providers.some((p: any) => p.type === "servicer")).toBe(true);
  });
});
