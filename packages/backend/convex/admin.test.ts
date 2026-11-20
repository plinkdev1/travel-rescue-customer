import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { as, asDemo, demoUser, newUser, secondTenant, seeded } from "./test.setup";

async function setup() {
  const t = await seeded();
  const admin = (await demoUser(t, "admin"));
  const customer = (await demoUser(t, "customer"));
  return { t, admin, customer };
}

/** A seeded reservation the customer has paid for and whose deposit is still held. */
async function paidReservation(t: Awaited<ReturnType<typeof seeded>>) {
  return await t.run(async (ctx) => {
    for (const r of await ctx.db.query("reservations").collect()) {
      const payments = await ctx.db.query("payments").withIndex("by_reservation", (q) => q.eq("reservationId", r._id)).collect();
      const paid = payments.some((p) => p.type === "rental" && p.status === "succeeded");
      const held = payments.some((p) => p.type === "deposit_hold") && !payments.some((p) => p.type === "deposit_release" || p.type === "deposit_capture");
      if (paid && held && !payments.some((p) => p.type === "refund")) {
        return { _id: r._id, totalMinor: payments.filter((p) => p.type === "rental").reduce((a, p) => a + p.amountMinor, 0) };
      }
    }
    throw new Error("the seed has no paid reservation with a held deposit");
  });
}

describe("admin API + RBAC", () => {
  test("privileged reads are denied to non-admins, allowed to admins", async () => {
    const { t, admin, customer } = await setup();
    await expect(
      (await as(t, customer._id)).query(api.admin.listIntegrations, {}),
    ).rejects.toThrow();
    const integrations = await (await as(t, admin._id)).query(api.admin.listIntegrations, {});
    expect(integrations.length).toBeGreaterThan(0);
  });

  test("integration secrets are encrypted at rest and never returned", async () => {
    const { t } = await setup();
    const admin = await as(t, (await newUser(t, { roles: ["admin"] }))._id);
    await admin.mutation(api.admin.setIntegration, { service: "stripe", secret: "sk_test_supersecret_123", enabled: true });
    const integrations = await admin.query(api.admin.listIntegrations, {});
    const stripe = integrations.find((i) => i.service === "stripe")!;
    expect(stripe.hasSecret).toBe(true);
    expect(stripe.secretMasked).toBe("••••••••");
    // The plaintext must not leak through the read API anywhere.
    expect(JSON.stringify(integrations)).not.toContain("supersecret");

    // At rest it is AES-GCM ciphertext bound to this tenant and service — not the
    // key, and not something the retired obfuscation would have produced.
    const row = await t.run(async (ctx) => (await ctx.db.query("integrations").collect()).find((i) => i.service === "stripe")!);
    expect(row.secretCiphertext).toMatch(/^v2\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(row.secretCiphertext).not.toContain("supersecret");
    const secret = await t.query(internal.integrations.getSecret, { tenantId: row.tenantId, service: "stripe" });
    expect(secret?.secret).toBe("sk_test_supersecret_123");
  });

  test("a key cannot be saved without the deployment's secrets key, and a moved ciphertext does not decrypt", async () => {
    const { t } = await setup();
    const admin = await as(t, (await newUser(t, { roles: ["admin"] }))._id);
    const key = process.env.SECRETS_KEY;
    process.env.SECRETS_KEY = "";
    try {
      await expect(admin.mutation(api.admin.setIntegration, { service: "stripe", secret: "sk_test_abcdefgh" })).rejects.toThrow(/SECRETS_KEY_MISSING/);
    } finally {
      process.env.SECRETS_KEY = key;
    }
    await admin.mutation(api.admin.setIntegration, { service: "stripe", secret: "sk_test_abcdefgh", enabled: true });
    // Copy the ciphertext onto another service's row: it must not open there.
    const tenantId = await t.run(async (ctx) => {
      const rows = await ctx.db.query("integrations").collect();
      const stripe = rows.find((i) => i.service === "stripe")!;
      const paypal = rows.find((i) => i.service === "paypal")!;
      await ctx.db.patch(paypal._id, { secretCiphertext: stripe.secretCiphertext });
      return stripe.tenantId;
    });
    await expect(t.query(internal.integrations.getSecret, { tenantId, service: "paypal" })).rejects.toThrow(/SECRET_UNREADABLE/);
  });

  test("the shared demo admin can use the console but cannot store a key", async () => {
    const { t } = await setup();
    const demoAdmin = await asDemo(t, "admin");
    await demoAdmin.mutation(api.admin.setIntegration, { service: "stripe", enabled: true }); // no secret: fine
    await expect(demoAdmin.mutation(api.admin.setIntegration, { service: "stripe", secret: "sk_test_abcdefgh" })).rejects.toThrow(/DEMO_ACCOUNT_RESTRICTED/);
  });

  test("exactly one payment provider is active; switching is mutually exclusive", async () => {
    const { t, admin } = await setup();
    await (await as(t, admin._id)).mutation(api.admin.setPaymentProvider, { provider: "stripe" });
    let cfg = await (await as(t, admin._id)).query(api.admin.getPaymentConfig, {});
    expect(cfg.config?.activeProvider).toBe("stripe");
    expect(cfg.config?.merchantOfRecord).toBe(false);
    let integrations = await (await as(t, admin._id)).query(api.admin.listIntegrations, {});
    expect(integrations.find((i) => i.service === "stripe")?.enabled).toBe(true);
    expect(integrations.find((i) => i.service === "lemonsqueezy")?.enabled).toBe(false);

    // Back to Lemon Squeezy → Merchant of Record returns.
    await (await as(t, admin._id)).mutation(api.admin.setPaymentProvider, { provider: "lemonsqueezy" });
    cfg = await (await as(t, admin._id)).query(api.admin.getPaymentConfig, {});
    expect(cfg.config?.activeProvider).toBe("lemonsqueezy");
    expect(cfg.config?.merchantOfRecord).toBe(true);
    integrations = await (await as(t, admin._id)).query(api.admin.listIntegrations, {});
    expect(integrations.find((i) => i.service === "lemonsqueezy")?.enabled).toBe(true);
    expect(integrations.find((i) => i.service === "stripe")?.enabled).toBe(false);
  });

  test("custom RBAC role grants its permission to a member", async () => {
    const { t, admin } = await setup();
    await (await as(t, admin._id)).mutation(api.admin.saveRole, {
      key: "auditor",
      name: "Auditor",
      permissions: ["audit:read", "integrations:manage"] });
    const roles = await (await as(t, admin._id)).query(api.admin.listRoles, {});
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
    const asAuditor = await (await as(t, auditorId)).query(api.admin.listIntegrations, {});
    expect(asAuditor.length).toBeGreaterThan(0);
  });

  test("brand portal: a merchant sees their brand + sponsored analytics; customer denied", async () => {
    const { t, customer } = await setup();
    const merchantId = await t.run(async (ctx) =>
      (await ctx.db.query("users").collect()).find((u) => u.roles.includes("merchant"))!._id,
    );
    const portal = await (await as(t, merchantId)).query(api.admin.brandPortal, {});
    expect(portal.brands.length).toBeGreaterThan(0); // Demo Merchant owns Vesta
    expect(portal.analytics.brandShareBps).toBeGreaterThan(0);
    expect(portal.analytics.totalItems).toBeGreaterThanOrEqual(0);
    // RBAC: a customer cannot open the brand portal.
    await expect((await as(t, customer._id)).query(api.admin.brandPortal, {})).rejects.toThrow();
  });

  test("users.me exposes a permission hint (wildcard for admin, scoped for merchant)", async () => {
    const { t } = await setup();
    const adminMe = await (await asDemo(t, "admin")).query(api.users.me, {});
    expect(adminMe?.permissions).toEqual(["*"]);

    const merchantMe = await (await asDemo(t, "merchant")).query(api.users.me, {});
    expect(merchantMe?.permissions).toContain("brand:portal");
    expect(merchantMe?.permissions).not.toContain("*");
  });

  test("reviews moderation: hiding a review removes it from customer reads; customer denied", async () => {
    const { t, admin, customer } = await setup();
    await expect((await as(t, customer._id)).query(api.admin.listReviews, {})).rejects.toThrow();

    const reviews = await (await as(t, admin._id)).query(api.admin.listReviews, {});
    const spotReview = reviews.find((r) => r.subjectType === "spot")!;
    expect(spotReview.hidden).toBe(false);

    // Count what the customer currently sees for that spot.
    const subjectId = await t.run(async (ctx) => (await ctx.db.get(spotReview._id as Id<"reviews">))!.subjectId);
    const before = await t.query(api.reviews.listForSubject, { subjectType: "spot", subjectId });
    expect(before.count).toBeGreaterThan(0);

    await (await as(t, admin._id)).mutation(api.admin.moderateReview, { reviewId: spotReview._id, hidden: true });
    const after = await t.query(api.reviews.listForSubject, { subjectType: "spot", subjectId });
    expect(after.count).toBe(before.count - 1);

    // Restore brings it back.
    await (await as(t, admin._id)).mutation(api.admin.moderateReview, { reviewId: spotReview._id, hidden: false });
    const restored = await t.query(api.reviews.listForSubject, { subjectType: "spot", subjectId });
    expect(restored.count).toBe(before.count);
  });

  test("admin money actions: refund + deposit release append ledger entries", async () => {
    const { t, admin } = await setup();
    const asAdmin = await as(t, admin._id);
    const target = await paidReservation(t);
    const refund = await asAdmin.mutation(api.admin.refundReservation, { reservationId: target._id });
    await asAdmin.mutation(api.admin.releaseDeposit, { reservationId: target._id });
    const detail = await asAdmin.query(api.admin.getReservation, { reservationId: target._id });
    expect(detail.payments.some((p) => p.type === "refund")).toBe(true);
    expect(detail.payments.some((p) => p.type === "deposit_release")).toBe(true);

    // A refund can never exceed what was paid: the whole amount went back, so
    // nothing is left to refund, and the deposit cannot be released twice.
    expect(refund.remainingMinor).toBe(0);
    await expect(asAdmin.mutation(api.admin.refundReservation, { reservationId: target._id })).rejects.toThrow(/NOTHING_TO_REFUND/);
    await expect(asAdmin.mutation(api.admin.releaseDeposit, { reservationId: target._id })).rejects.toThrow(/DEPOSIT_ALREADY_SETTLED/);
  });

  test("a partial refund is bounded by what remains", async () => {
    const { t, admin } = await setup();
    const asAdmin = await as(t, admin._id);
    const target = await paidReservation(t);
    for (const bad of [0, -5, 1.5, Number.NaN, Number.POSITIVE_INFINITY, target.totalMinor + 1]) {
      await expect(asAdmin.mutation(api.admin.refundReservation, { reservationId: target._id, amountMinor: bad })).rejects.toThrow();
    }
    const first = await asAdmin.mutation(api.admin.refundReservation, { reservationId: target._id, amountMinor: 100 });
    expect(first.remainingMinor).toBe(target.totalMinor - 100);
    await expect(asAdmin.mutation(api.admin.refundReservation, { reservationId: target._id, amountMinor: target.totalMinor })).rejects.toThrow();
  });

  test("every privileged write leaves an audit entry naming the real caller", async () => {
    const { t, admin } = await setup();
    const asAdmin = await as(t, admin._id);
    const target = await paidReservation(t);
    await asAdmin.mutation(api.admin.refundReservation, { reservationId: target._id, amountMinor: 100 });
    await asAdmin.mutation(api.admin.setPaymentProvider, { provider: "stripe" });
    const log = await asAdmin.query(api.admin.listAuditLogs, {});
    const refund = log.find((entry) => entry.action === "reservation.refund")!;
    expect(refund.actorName).toBe("Demo Admin");
    expect(refund.entityId).toBe(target._id);
    expect(log.some((entry) => entry.action === "payments.set_provider")).toBe(true);
  });

  test("another tenant's records are not found, whatever id is supplied", async () => {
    const { t, admin } = await setup();
    const other = await secondTenant(t);
    const outsider = await as(t, other.adminId); // an administrator — of a different tenant
    const target = (await (await as(t, admin._id)).query(api.admin.listReservations, {}))[0];
    await expect(outsider.query(api.admin.getReservation, { reservationId: target._id })).rejects.toThrow(/NOT_FOUND/);
    await expect(outsider.mutation(api.admin.refundReservation, { reservationId: target._id })).rejects.toThrow(/NOT_FOUND/);
    await expect(outsider.mutation(api.admin.releaseDeposit, { reservationId: target._id })).rejects.toThrow(/NOT_FOUND/);
    await expect(outsider.mutation(api.admin.overrideStatus, { reservationId: target._id, to: "cancelled" })).rejects.toThrow(/NOT_FOUND/);
    // …and their own lists are their own: empty, not ours.
    expect(await outsider.query(api.admin.listReservations, {})).toEqual([]);
    expect((await outsider.query(api.admin.listUsers, {})).map((u) => u.name).sort()).toEqual(["Other Admin", "Other Customer"]);
  });

  test("fee config is editable; payouts + providers reflect the multi-party model", async () => {
    const { t, admin, customer } = await setup();
    await expect((await as(t, customer._id)).query(api.admin.getFeeConfig, {})).rejects.toThrow();

    const fc = await (await as(t, admin._id)).query(api.admin.getFeeConfig, {});
    expect(fc.config.handlerFee.value).toBeGreaterThan(0);
    await (await as(t, admin._id)).mutation(api.admin.setFeeConfig, {
      config: { ...fc.config, handlerFee: { kind: "bps", value: 1800 } } });
    const fc2 = await (await as(t, admin._id)).query(api.admin.getFeeConfig, {});
    expect(fc2.config.handlerFee.value).toBe(1800);

    const payouts = await (await as(t, admin._id)).query(api.admin.listPayouts, {});
    expect(payouts.payouts.length).toBeGreaterThan(0);
    expect(payouts.totalsByRole.some((x: any) => x.role === "handler")).toBe(true);
    expect(payouts.totalsByRole.some((x: any) => x.role === "servicer")).toBe(true);

    const providers = await (await as(t, admin._id)).query(api.admin.listProviders, {});
    expect(providers.some((p: any) => p.type === "driver")).toBe(true);
    expect(providers.some((p: any) => p.type === "servicer")).toBe(true);
  });
});
