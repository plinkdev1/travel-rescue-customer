/**
 * Regression tests for the November 2026 audit — evidence, input and key-store
 * integrity, and the remaining "act on someone else's record" primitives.
 *
 * Each test is one attack that was reproduced against the old backend
 * (docs/audit/01-backend-security.md; the original reproductions are in
 * packages/backend/audit-repros/__audit_authz_integrity.test.ts). Here each one
 * asserts that the attack is refused.
 */
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Doc, Id, TableNames } from "./_generated/dataModel";
import * as healthcheck from "./healthcheck";
import { decryptSecret, integrationContext } from "./lib/secret";
import { as, asDemo, day, demoUser, newUser, secondTenant, seeded, type Backend } from "./test.setup";

const rows = <T extends TableNames>(t: Backend, table: T) => t.run(async (ctx) => (await ctx.db.query(table).collect()) as Doc<T>[]);
const reservationByCode = async (t: Backend, qrCode: string) => (await rows(t, "reservations")).find((r) => r.qrCode === qrCode)!;
const reservation = (t: Backend, id: Id<"reservations">) => t.run(async (ctx) => (await ctx.db.get(id))!);

/** A booking made (and paid, in test mode) by the demo customer. */
async function paidBooking(t: Backend) {
  const customer = await asDemo(t, "customer");
  const tiers = await t.query(api.catalogue.listTiers, {});
  const spot = (await rows(t, "spots")).find((s) => s.status === "active")!;
  return await customer.mutation(api.reservations.createReservation, {
    tierId: tiers[0]._id,
    startAt: day(20),
    endAt: day(22),
    fulfillmentMode: "spot_pickup",
    spotId: spot._id,
  });
}

describe("audit — sealed-custody evidence", () => {
  test("I1. a wrong seal at the handover is recorded and blocks it; three wrong ones lock it; the number on file is never sent to the person checking", async () => {
    const t = await seeded();
    const staged = await reservationByCode(t, "RBND-STAGED");
    // A real (non-demo) agent working at the node where the sealed bag is waiting.
    const agent = await newUser(t, { roles: ["agent"], name: "Counter Staff", providerProfile: (await demoUser(t, "agent")).providerProfile });
    const counter = await as(t, agent._id);

    // The station shows the job — without the seal number the bag must carry.
    const work = await counter.query(api.fulfilment.nodeWork, {});
    expect(work.toDispense.find((d) => d.reservationId === staged._id)).toMatchObject({ hasOutboundSeal: true, demoOutboundSeal: null });
    expect(JSON.stringify(work)).not.toContain("SEED-SEAL");

    for (const guess of ["WRONG-1", "WRONG-2", "WRONG-3"]) {
      expect(await counter.mutation(api.fulfilment.dispense, { reservationId: staged._id, sealNumberSeen: guess })).toEqual({ ok: false, code: "SEAL_INTEGRITY_FAILED" });
    }
    // Every refused attempt is evidence: who, where, and what they typed.
    const attempts = (await rows(t, "custodyEvents")).filter((e) => e.reservationId === staged._id && e.hop === "dispensed");
    expect(attempts.map((e) => [e.sealIntegrity, e.sealNumberSeen, e.actorUserId])).toEqual([
      ["mismatch", "WRONG-1", agent._id],
      ["mismatch", "WRONG-2", agent._id],
      ["mismatch", "WRONG-3", agent._id],
    ]);
    // After three, the handover is locked for the counter — even with the right number.
    expect(await counter.mutation(api.fulfilment.dispense, { reservationId: staged._id, sealNumberSeen: "SEED-SEAL-0" })).toEqual({ ok: false, code: "SEAL_ATTEMPTS_EXCEEDED" });
    const still = await reservation(t, staged._id);
    expect(still.status).toBe("staged");
    expect(still.outboundCustodyOk).toBeUndefined();
    const blocked = (await rows(t, "auditLogs")).filter((a) => a.action === "fulfilment.dispense" && a.entityId === staged._id);
    expect(blocked.map((a) => (a.metadata as { blocked?: string }).blocked)).toEqual(["SEAL_INTEGRITY_FAILED", "SEAL_INTEGRITY_FAILED", "SEAL_INTEGRITY_FAILED", "SEAL_ATTEMPTS_EXCEEDED"]);
    expect(blocked.every((a) => a.actorUserId === agent._id && a.tenantId === still.tenantId)).toBe(true);

    // The counter's own view of the custody trail shows the hops, not the numbers…
    const trail = await counter.query(api.fulfilment.custodyTimeline, { reservationId: staged._id });
    expect(trail.length).toBe(3);
    expect(trail.every((e) => e.sealNumberSeen === null && e.sealIntegrity === "mismatch")).toBe(true);
    // …the customer, who checks the bag against them, and the back office see them.
    const mine = await (await asDemo(t, "customer")).query(api.fulfilment.custodyTimeline, { reservationId: staged._id });
    expect(mine.map((e) => e.sealNumberSeen)).toEqual(["WRONG-1", "WRONG-2", "WRONG-3"]);

    // The back office looks at it and, with the bag in hand, completes the handover.
    const admin = await asDemo(t, "admin");
    expect(await admin.mutation(api.fulfilment.dispense, { reservationId: staged._id, sealNumberSeen: "SEED-SEAL-0" })).toEqual({ ok: true });
    expect((await reservation(t, staged._id)).status).toBe("dispensed");
  });

  test("I2. a wrong seal on a returned bag is recorded, and the booking can no longer simply complete and pay out", async () => {
    const t = await seeded();
    const returned = await reservationByCode(t, "RBND-QC");
    const hubId = returned.returnNodeId!;
    // The seeded kit is already at the hub; put it back in flight so the intake hop is the one under test.
    await t.run(async (ctx) => ctx.db.patch(returned.physicalKitId!, { state: "returning" }));
    const hubStaff = await asDemo(t, "spot_owner"); // works at the hub
    const inspector = await asDemo(t, "servicer"); // the QC inspector there

    const intake = await hubStaff.mutation(api.fulfilment.receiveAtNode, { reservationId: returned._id, nodeId: hubId, sealNumberSeen: "NOT-THE-CUSTOMERS-SEAL" });
    expect(intake.integrity).toBe("mismatch");
    expect((await reservation(t, returned._id)).returnCustodyOk).toBe(false);
    const evidence = (await rows(t, "custodyEvents")).filter((e) => e.reservationId === returned._id && e.sealIntegrity === "mismatch");
    expect(evidence).toHaveLength(1);
    expect(evidence[0]).toMatchObject({ hop: "received_at_node", sealNumberSeen: "NOT-THE-CUSTOMERS-SEAL", nodeId: hubId });

    await inspector.mutation(api.fulfilment.qcOpen, { reservationId: returned._id, qcNodeId: hubId });
    // "Passed" would release the deposit and pay everyone: not the inspector's call any more.
    await expect(inspector.mutation(api.fulfilment.qcComplete, { reservationId: returned._id, passed: true })).rejects.toThrow(/CUSTODY_REVIEW_REQUIRED/);
    const held = await reservation(t, returned._id);
    expect(held.status).toBe("qc");
    expect((await rows(t, "payouts")).filter((p) => p.reservationId === returned._id)).toEqual([]);

    // Whoever may decide about deposits can, on the record.
    const admin = await asDemo(t, "admin");
    expect((await admin.mutation(api.fulfilment.qcComplete, { reservationId: returned._id, passed: true })).passed).toBe(true);
    expect((await reservation(t, returned._id)).status).toBe("completed");
    expect((await reservation(t, returned._id)).returnCustodyOk).toBe(false); // the record still says the seal did not match
  });
});

describe("audit — input bounds", () => {
  test("I3. dates and quantities that make no sense never reach the ledger or the dashboards", async () => {
    const t = await seeded();
    const customer = await asDemo(t, "customer");
    const tiers = await t.query(api.catalogue.listTiers, {});
    const spot = (await rows(t, "spots")).find((s) => s.status === "active")!;
    const before = { reservations: (await rows(t, "reservations")).length, payments: (await rows(t, "payments")).length };
    const DAY = 86_400_000;
    const nonsense: { startAt: number; endAt: number; quantity?: number }[] = [
      { startAt: Number.NaN, endAt: Number.NaN },
      { startAt: Number.POSITIVE_INFINITY, endAt: Number.POSITIVE_INFINITY },
      { startAt: 0, endAt: 4_000 * 365 * DAY },
      { startAt: day(5), endAt: day(4) }, // ends before it starts
      { startAt: day(5), endAt: day(5) + 91 * DAY }, // longer than any rental
      { startAt: day(5), endAt: day(6), quantity: 1e9 },
      { startAt: day(5), endAt: day(6), quantity: 0 },
      { startAt: day(5), endAt: day(6), quantity: -2 },
      { startAt: day(5), endAt: day(6), quantity: 1.5 },
    ];
    for (const bad of nonsense) {
      await expect(customer.mutation(api.reservations.createReservation, { tierId: tiers[0]._id, fulfillmentMode: "spot_pickup", spotId: spot._id, ...bad })).rejects.toThrow(/INVALID_INPUT/);
      await expect(t.query(api.reservations.priceQuote, { tierId: tiers[0]._id, ...bad })).rejects.toThrow(/INVALID_INPUT/);
    }
    // A booking that started long ago is refused too.
    await expect(customer.mutation(api.reservations.createReservation, { tierId: tiers[0]._id, fulfillmentMode: "spot_pickup", spotId: spot._id, startAt: day(-30), endAt: day(-28) })).rejects.toThrow(/IN_THE_PAST/);
    expect({ reservations: (await rows(t, "reservations")).length, payments: (await rows(t, "payments")).length }).toEqual(before);

    // Every amount on file is an exact whole number of minor units, so the dashboards add up.
    for (const r of await rows(t, "reservations")) {
      for (const amount of [r.totalMinor, r.rentalMinor, r.depositMinor]) expect(Number.isSafeInteger(amount)).toBe(true);
    }
    const overview = await (await asDemo(t, "admin")).query(api.admin.overview, {});
    expect(overview.revenueByCurrency.length).toBeGreaterThan(0);
    for (const { amountMinor } of [...overview.revenueByCurrency, ...overview.depositsHeldByCurrency]) expect(Number.isSafeInteger(amountMinor)).toBe(true);
  });

  test("I4. money that is negative, fractional or more than was paid is refused", async () => {
    const t = await seeded();
    const admin = await asDemo(t, "admin");
    const booking = await paidBooking(t);
    const reservationId = booking.reservationId;

    // Refunds: never negative, never fractional, never more than is left of the charge.
    for (const amountMinor of [-12_345, 0, 0.5, Number.NaN, booking.totalMinor + 1, 5_000_000]) {
      await expect(admin.mutation(api.admin.refundReservation, { reservationId, amountMinor })).rejects.toThrow(/INVALID_INPUT/);
    }
    const part = await admin.mutation(api.admin.refundReservation, { reservationId, amountMinor: 1000 });
    expect(part.remainingMinor).toBe(booking.totalMinor - 1000);
    await expect(admin.mutation(api.admin.refundReservation, { reservationId, amountMinor: booking.totalMinor })).rejects.toThrow(/INVALID_INPUT/);
    await admin.mutation(api.admin.refundReservation, { reservationId }); // the rest
    await expect(admin.mutation(api.admin.refundReservation, { reservationId })).rejects.toThrow(/NOTHING_TO_REFUND/);
    const ledger = (await admin.query(api.payments.lifecycle, { reservationId })).ledger;
    const refunded = ledger.filter((p) => p.type === "refund").reduce((sum, p) => sum + p.amountMinor, 0);
    expect(refunded).toBe(booking.totalMinor);

    // Deposit capture: a positive amount no larger than the hold.
    for (const amountMinor of [-999_999, 0, 0.5, booking.depositMinor + 1]) {
      await expect(admin.mutation(api.payments.captureDeposit, { reservationId, amountMinor })).rejects.toThrow(/INVALID_INPUT/);
    }

    // Fee configuration: shares are 0–100 %, amounts are bounded, and together they cannot exceed the rental.
    const fair = (await admin.query(api.admin.getFeeConfig, {})).config;
    const attempts = [
      { ...fair, platformCommissionBps: -1 },
      { ...fair, brandShareBps: 999_999 },
      { ...fair, handlerFee: { kind: "bps" as const, value: 500_000 } },
      { ...fair, deliveryFee: { kind: "fixed" as const, value: 1e12 } },
      { ...fair, storageFeePerDay: { kind: "fixed" as const, value: -5 } },
      { ...fair, servicerFee: { kind: "bps" as const, value: Number.NaN } },
    ];
    for (const config of attempts) {
      await expect(admin.mutation(api.admin.setFeeConfig, { config })).rejects.toThrow(/INVALID_INPUT/);
    }
    await expect(
      admin.mutation(api.admin.setFeeConfig, { config: { ...fair, platformCommissionBps: 6000, handlerFee: { kind: "bps", value: 3000 }, returnerFee: { kind: "bps", value: 2000 } } }),
    ).rejects.toThrow(/FEES_EXCEED_RENTAL/);
    expect((await admin.query(api.admin.getFeeConfig, {})).config).toEqual(fair);
  });

  test("I5. user text has a length limit everywhere, and nobody without a session can write a row", async () => {
    const t = await seeded();
    const customer = await demoUser(t, "customer");
    const client = await as(t, customer._id);
    const active = (await rows(t, "reservations")).find((r) => r.userId === customer._id && r.status === "active")!;
    const big = "A".repeat(900_000);

    await expect(client.mutation(api.chat.send, { reservationId: active._id, body: big })).rejects.toThrow(/INVALID_INPUT/);
    await expect(client.mutation(api.chat.send, { reservationId: active._id, body: "A".repeat(2001) })).rejects.toThrow(/INVALID_INPUT/);
    await expect(client.mutation(api.chat.send, { reservationId: active._id, body: "   " })).rejects.toThrow(/INVALID_INPUT/);
    expect((await client.mutation(api.chat.send, { reservationId: active._id, body: "A".repeat(2000) })).ok).toBe(true);

    const review = (await rows(t, "reviews")).find((r) => !r.hidden)!;
    await expect(client.mutation(api.reports.report, { subjectType: "review", subjectId: review._id, reason: big })).rejects.toThrow(/INVALID_INPUT/);
    await expect(client.mutation(api.reports.report, { subjectType: "review", subjectId: review._id, reason: "spam", note: big })).rejects.toThrow(/INVALID_INPUT/);
    // What is reported must exist and be visible to the reporter: a made-up id is nothing.
    await expect(client.mutation(api.reports.report, { subjectType: "user", subjectId: "not-even-an-id", reason: "spam", reservationId: active._id })).rejects.toThrow(/NOT_FOUND/);
    await expect(client.mutation(api.reports.report, { subjectType: "chat_message", subjectId: "not-even-an-id", reason: "spam" })).rejects.toThrow(/NOT_FOUND/);

    const done = await reservationByCode(t, "RES-LIS-DONE");
    const rateable = await client.query(api.reviews.rateableForReservation, { reservationId: done._id });
    const open = rateable.find((e) => !e.alreadyRated)!;
    await expect(client.mutation(api.reviews.create, { reservationId: done._id, subjectType: open.subjectType, subjectId: open.subjectId, stars: 5, text: big })).rejects.toThrow(/INVALID_INPUT/);

    const real = await as(t, (await newUser(t))._id); // (the shared demo account cannot be renamed at all)
    await expect(real.mutation(api.users.updateProfile, { name: "N".repeat(81) })).rejects.toThrow(/INVALID_INPUT/);
    await expect(real.mutation(api.users.updateProfile, { name: big })).rejects.toThrow(/INVALID_INPUT/);
    await expect(real.mutation(api.users.updateProfile, { phone: "not a phone number" })).rejects.toThrow(/INVALID_INPUT/);

    // The health probe's writer was a public, unbounded insert. It is internal now.
    expect((healthcheck.record as unknown as { isInternal?: boolean; isPublic?: boolean }).isInternal).toBe(true);
    expect((healthcheck.record as unknown as { isPublic?: boolean }).isPublic).not.toBe(true);
    expect(await t.query(api.healthcheck.ping, {})).toEqual({ ok: true, lastProbeAt: null });
  });
});

describe("audit — the integrations key store", () => {
  test("I6. stored keys are encrypted with a key that is in neither the code nor the database", async () => {
    const t = await seeded();
    const owner = await newUser(t, { roles: ["owner"], name: "Real Owner" });
    const client = await as(t, owner._id);
    const secret = "sk_test_51NxExampleExampleExampleExample0000";
    const stored = async () => (await rows(t, "integrations")).find((i) => i.tenantId === owner.tenantId && i.service === "stripe")!.secretCiphertext!;

    await client.mutation(api.admin.setIntegration, { service: "stripe", enabled: true, mode: "test", secret });
    const first = await stored();
    expect(first).toMatch(/^v2\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(first).not.toContain(secret);
    // The old scheme was a repeating-key XOR with a key committed in the source:
    // deterministic, as long as the secret, and openable by anyone with the code.
    const oldKey = "rebound-poc-secret-key";
    const xorHex = [...secret].map((c, i) => (c.charCodeAt(0) ^ oldKey.charCodeAt(i % oldKey.length)).toString(16).padStart(2, "0")).join("");
    expect(first).not.toContain(xorHex);
    // Saving the same key again gives a different value (a fresh nonce every time).
    await client.mutation(api.admin.setIntegration, { service: "stripe", secret });
    const second = await stored();
    expect(second).not.toBe(first);

    // It opens with the deployment's key, and only as this tenant's key for this service.
    const other = await secondTenant(t);
    expect(await decryptSecret(second, integrationContext(owner.tenantId, "stripe"))).toBe(secret);
    await expect(decryptSecret(second, integrationContext(owner.tenantId, "paypal"))).rejects.toThrow(/SECRET_UNREADABLE/);
    await expect(decryptSecret(second, integrationContext(other.tenantId, "stripe"))).rejects.toThrow(/SECRET_UNREADABLE/);
    // A changed byte is detected rather than decrypted to something else.
    const tampered = second.slice(0, -2) + (second.endsWith("AA") ? "BB" : "AA");
    await expect(decryptSecret(tampered, integrationContext(owner.tenantId, "stripe"))).rejects.toThrow(/SECRET_UNREADABLE|SECRET_CORRUPT/);

    const deploymentKey = process.env.SECRETS_KEY;
    try {
      // Another deployment's key cannot read it…
      process.env.SECRETS_KEY = btoa("another-key-32-bytes-long-000000");
      await expect(decryptSecret(second, integrationContext(owner.tenantId, "stripe"))).rejects.toThrow(/SECRET_UNREADABLE/);
      // …and with no key configured a secret is refused, never stored in the clear.
      delete process.env.SECRETS_KEY;
      await expect(client.mutation(api.admin.setIntegration, { service: "stripe", secret })).rejects.toThrow(/SECRETS_KEY_MISSING/);
    } finally {
      process.env.SECRETS_KEY = deploymentKey;
    }
    expect(await stored()).toBe(second);

    // No function a client can call returns the key or its stored form.
    const listed = JSON.stringify(await client.query(api.admin.listIntegrations, {}));
    expect(listed).not.toContain(secret);
    expect(listed).not.toContain(second);
    expect(JSON.stringify(await t.query(api.auth.providers, {}))).not.toContain(second);
    // The shared demo accounts can look at the screen but cannot store a key.
    await expect((await asDemo(t, "admin")).mutation(api.admin.setIntegration, { service: "stripe", secret })).rejects.toThrow(/DEMO_ACCOUNT_RESTRICTED/);
  });
});

describe("audit — acting on someone else's record", () => {
  test("I7. a booking is delivered only to the caller's own address, and a quote never reveals another person's wallet", async () => {
    const t = await seeded();
    const victim = await demoUser(t, "customer");
    const victimAddress = (await rows(t, "addresses")).find((a) => a.userId === victim._id)!;
    const eve = await as(t, (await newUser(t, { name: "Eve" }))._id);
    const tiers = await t.query(api.catalogue.listTiers, {});
    const dates = { tierId: tiers[0]._id, startAt: day(10), endAt: day(11) };

    await expect(eve.mutation(api.reservations.createReservation, { ...dates, fulfillmentMode: "delivery", deliveryAddressId: victimAddress._id })).rejects.toThrow(/NOT_FOUND/);
    expect((await rows(t, "reservations")).some((r) => r.deliveryAddressId === victimAddress._id && r.userId !== victim._id)).toBe(false);

    // The quote takes no user: wallet credit is the caller's own or nothing.
    await expect(t.query(api.reservations.priceQuote, { ...dates, applyCredit: true, userId: victim._id } as never)).rejects.toThrow();
    expect((await t.query(api.reservations.priceQuote, { ...dates, applyCredit: true })).creditAppliedMinor).toBe(0);
    expect((await eve.query(api.reservations.priceQuote, { ...dates, applyCredit: true })).creditAppliedMinor).toBe(0);
    expect((await (await as(t, victim._id)).query(api.reservations.priceQuote, { ...dates, applyCredit: true })).creditAppliedMinor).toBe(victim.walletCreditMinor);
  });

  test("I8. a referral code is redeemed by the caller, for the caller, once", async () => {
    const t = await seeded();
    const referrer = await demoUser(t, "customer");
    const before = await rows(t, "users");
    const eve = await newUser(t, { name: "Eve" });
    const client = await as(t, eve._id);

    // There is no way to name the account that redeems.
    await expect(t.mutation(api.referral.redeem, { code: referrer.referralCode })).rejects.toThrow(/UNAUTHENTICATED/);
    for (const other of before.filter((u) => u._id !== referrer._id).slice(0, 5)) {
      await expect(client.mutation(api.referral.redeem, { userId: other._id, code: referrer.referralCode } as never)).rejects.toThrow();
    }
    const untouched = (await rows(t, "users")).filter((u) => u._id !== eve._id);
    expect(untouched.map((u) => [u._id, u.referredBy, u.walletCreditMinor])).toEqual(before.map((u) => [u._id, u.referredBy, u.walletCreditMinor]));
    expect((await rows(t, "referrals")).some((r) => r.refereeUserId !== eve._id && r.createdAt > Date.now() - 60_000 && r.code === referrer.referralCode && r.status === "pending" && before.every((u) => u._id !== r.refereeUserId))).toBe(false);

    // Eve can redeem for herself — once.
    expect(await client.mutation(api.referral.redeem, { code: referrer.referralCode })).toMatchObject({ ok: true, creditMinor: 1000 });
    await expect(client.mutation(api.referral.redeem, { code: referrer.referralCode })).rejects.toThrow(/ALREADY_REFERRED/);
    const mine = (await rows(t, "referrals")).filter((r) => r.refereeUserId === eve._id);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ referrerUserId: referrer._id, status: "pending" });
  });

  test("I9. a moderator cannot hide another tenant's review through a report that names it", async () => {
    const t = await seeded();
    const other = await secondTenant(t);
    const review = (await rows(t, "reviews")).find((r) => r.subjectType === "spot" && !r.hidden)!;
    const outsider = await as(t, other.customerId);
    const outsideModerator = await as(t, other.adminId);

    // The outsider cannot even report it: to them it does not exist — under any label.
    for (const subjectType of ["review", "chat_message", "user"] as const) {
      await expect(outsider.mutation(api.reports.report, { subjectType, subjectId: review._id, reason: "spam" })).rejects.toThrow(/NOT_FOUND|INVALID_INPUT/);
    }
    expect(await outsideModerator.query(api.reports.listOpen, {})).toEqual([]);

    // Even with such a report planted directly in the database, resolving it changes nothing outside the moderator's tenant.
    const planted = await t.run(async (ctx) =>
      ctx.db.insert("reports", { tenantId: other.tenantId, reporterUserId: other.customerId, subjectType: "review", subjectId: review._id, reason: "spam", status: "open", createdAt: Date.now() }),
    );
    await outsideModerator.mutation(api.reports.resolve, { reportId: planted, action: "hide" });
    expect((await t.run(async (ctx) => (await ctx.db.get(review._id))!)).hidden).not.toBe(true);

    // And a moderator cannot resolve a report that belongs to another tenant.
    const local = await (await asDemo(t, "customer")).mutation(api.reports.report, { subjectType: "review", subjectId: review._id, reason: "spam" });
    await expect(outsideModerator.mutation(api.reports.resolve, { reportId: local.reportId, action: "hide" })).rejects.toThrow(/NOT_FOUND/);
    // The review's own tenant can.
    await (await asDemo(t, "admin")).mutation(api.reports.resolve, { reportId: local.reportId, action: "hide" });
    expect((await t.run(async (ctx) => (await ctx.db.get(review._id))!)).hidden).toBe(true);
  });

  test("I10. a protection claim is paid up to the tenant's plan, decided by staff of that tenant, and recorded", async () => {
    const t = await seeded();
    const customer = await demoUser(t, "customer");
    const client = await as(t, customer._id);
    const admin = await asDemo(t, "admin");
    const plan = (await rows(t, "protectionPlans"))[0];
    const covered = (await rows(t, "reservations")).find((r) => r.userId === customer._id && r.status === "completed")!;

    // Without protection bought for the booking there is nothing to claim.
    await expect(client.mutation(api.protection.fileClaim, { reservationId: covered._id, type: "lost", amountClaimedMinor: 5000 })).rejects.toThrow(/NO_PROTECTION/);
    await t.run(async (ctx) => ctx.db.patch(covered._id, { protectionOptIn: true }));
    // Not for someone else's booking, and not for an amount that is not money.
    await expect((await as(t, (await newUser(t))._id)).mutation(api.protection.fileClaim, { reservationId: covered._id, type: "lost", amountClaimedMinor: 5000 })).rejects.toThrow(/NOT_FOUND/);
    for (const amountClaimedMinor of [0, -1, 1.5, Number.NaN, 900_000_000]) {
      await expect(client.mutation(api.protection.fileClaim, { reservationId: covered._id, type: "lost", amountClaimedMinor })).rejects.toThrow(/INVALID_INPUT/);
    }

    const walletBefore = (await demoUser(t, "customer")).walletCreditMinor;
    const { claimId } = await client.mutation(api.protection.fileClaim, { reservationId: covered._id, type: "lost", amountClaimedMinor: plan.coverageCapMinor * 3 });
    await expect(client.mutation(api.protection.fileClaim, { reservationId: covered._id, type: "damaged", amountClaimedMinor: 100 })).rejects.toThrow(/CLAIM_ALREADY_OPEN/);

    // The decision takes no limit from the person deciding…
    await expect(admin.mutation(api.protection.decideClaim, { claimId, approve: true, coverageCapMinor: 900_000_000 } as never)).rejects.toThrow();
    // …needs the permission and the tenant…
    await expect(client.mutation(api.protection.decideClaim, { claimId, approve: true })).rejects.toThrow(/FORBIDDEN/);
    const other = await secondTenant(t);
    await expect((await as(t, other.adminId)).mutation(api.protection.decideClaim, { claimId, approve: true })).rejects.toThrow(/NOT_FOUND/);
    // …and pays no more than the plan covers.
    const decided = await admin.mutation(api.protection.decideClaim, { claimId, approve: true });
    expect(decided.payoutMinor).toBe(plan.coverageCapMinor);
    expect((await demoUser(t, "customer")).walletCreditMinor).toBe(walletBefore + plan.coverageCapMinor);
    await expect(admin.mutation(api.protection.decideClaim, { claimId, approve: true })).rejects.toThrow(/ALREADY_DECIDED/);

    const audit = (await rows(t, "auditLogs")).filter((a) => a.action === "claim.decide");
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entityId: claimId, tenantId: customer.tenantId, actorUserId: (await demoUser(t, "admin"))._id });
    expect(audit[0].metadata).toMatchObject({ status: "approved", payoutMinor: plan.coverageCapMinor });
  });
});
