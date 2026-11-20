/**
 * TEMPORARY security-audit reproduction (deleted before the audit finishes).
 * Custody-evidence integrity, input validation, the integrations "encryption",
 * and a few remaining IDOR / cross-tenant primitives.
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import { encryptSecret } from "./lib/secret";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);
const DAY = 86_400_000;
const rows = (t: any, table: string) => t.run(async (ctx: any) => ctx.db.query(table).collect());

async function seeded() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.run, {});
  const ids = {
    admin: ((await t.query(api.admin.getDemoAdmin, {})) as any)._id,
    customer: ((await t.query(api.users.getDemoCustomer, {})) as any)._id,
    agent: ((await t.query(api.users.getDemoAgent, {})) as any)._id,
    servicer: ((await t.query(api.users.getDemoServicer, {})) as any)._id,
    driver: ((await t.query(api.users.getDemoDriver, {})) as any)._id,
  };
  return { t, ...ids };
}

describe("AUDIT integrity-1: sealed-custody evidence chain", () => {
  test("a seal MISMATCH at dispense is never recorded (insert-then-throw rolls back) and guesses are unlimited", async () => {
    const { t, agent } = await seeded();
    const work: any = await t.query(api.fulfilment.nodeWork, { agentId: agent });
    const item = work.toDispense[0];
    const before = (await rows(t, "custodyEvents")).length;

    for (let i = 0; i < 20; i++) {
      await expect(
        t.mutation(api.fulfilment.dispense, { actorUserId: agent, reservationId: item.reservationId, sealNumberSeen: `WRONG-${i}` }),
      ).rejects.toThrow(/SEAL_INTEGRITY_FAILED/);
    }
    const events = await rows(t, "custodyEvents");
    expect(events.length).toBe(before); // 20 tamper signals, zero evidence rows
    expect(events.some((e: any) => e.sealIntegrity !== "ok")).toBe(false);
    const r = await t.run(async (ctx: any) => ctx.db.get(item.reservationId));
    expect(r.status).toBe("staged"); // "reservation flagged" per the error text — nothing was flagged
    expect(r.outboundCustodyOk).toBeUndefined();

    // and the expected value is served by the read API to whoever asks, so the check is not a check
    await t.mutation(api.fulfilment.dispense, { actorUserId: agent, reservationId: item.reservationId, sealNumberSeen: item.outboundSeal });
    expect((await t.run(async (ctx: any) => ctx.db.get(item.reservationId))).status).toBe("dispensed");
  });

  test("a seal MISMATCH at return intake is logged but blocks nothing: the order still completes and pays out", async () => {
    const { t, agent, servicer } = await seeded();
    const work: any = await t.query(api.fulfilment.nodeWork, { agentId: agent });
    const item = work.toReceive[0]; // status returned_sealed
    const nodes: any[] = await t.query(api.nodes.list, {});
    const hub = nodes.find((n) => n.trustTier === "trusted")!;
    // the seeded kit is already "received_sealed"; put it back in flight so the intake hop is the one under test
    await t.run(async (ctx: any) => {
      const r = await ctx.db.get(item.reservationId);
      await ctx.db.patch(r.physicalKitId, { state: "returning" });
    });

    const got: any = await t.mutation(api.fulfilment.receiveAtNode, { actorUserId: agent, reservationId: item.reservationId, nodeId: hub._id, sealNumberSeen: "NOT-THE-CUSTOMERS-SEAL" });
    expect(got.integrity).toBe("mismatch");
    await t.mutation(api.fulfilment.qcOpen, { actorUserId: servicer, reservationId: item.reservationId, qcNodeId: hub._id });
    const done: any = await t.mutation(api.fulfilment.qcComplete, { actorUserId: servicer, reservationId: item.reservationId, passed: true });
    expect(done.passed).toBe(true);
    const r = await t.run(async (ctx: any) => ctx.db.get(item.reservationId));
    expect(r.status).toBe("completed");
    expect(r.returnCustodyOk).toBe(true); // still says the return custody was fine
    expect(r.timeline.at(-1).note).toContain("deposit released");
    const ev = (await rows(t, "custodyEvents")).filter((e: any) => e.reservationId === item.reservationId);
    expect(ev.some((e: any) => e.hop === "received_at_node" && e.sealIntegrity === "mismatch")).toBe(true);
  });
});

describe("AUDIT integrity-2: numeric / string input validation", () => {
  test("NaN dates and absurd quantities are accepted into the ledger and poison tenant metrics", async () => {
    const { t, customer } = await seeded();
    const tiers: any[] = await t.query(api.catalogue.listTiers, {});
    const out: Record<string, unknown> = {};

    let nanAccepted = true;
    try {
      const b: any = await t.mutation(api.reservations.createReservation, { userId: customer, tierId: tiers[0]._id, startAt: NaN, endAt: NaN, fulfillmentMode: "delivery" });
      out.nanTotal = b.totalMinor;
    } catch (e) {
      nanAccepted = false;
      out.nanError = String(e).slice(0, 160);
    }
    const huge: any = await t.mutation(api.reservations.createReservation, {
      userId: customer, tierId: tiers[3]._id, startAt: 0, endAt: 4_000 * 365 * DAY, quantity: 1e9, fulfillmentMode: "delivery",
    });
    out.hugeTotal = huge.totalMinor;
    out.hugeDeposit = huge.depositMinor;
    expect(huge.totalMinor).toBeGreaterThan(Number.MAX_SAFE_INTEGER); // "integer minor units" no longer exact

    const overview: any = await t.query(api.admin.overview, {});
    out.revenue = overview.revenueByCurrency;
    const snap: any = await t.query(api.metrics.opsSnapshot, {});
    out.gmv = snap.tenants[0].gmvMinor;
    console.log("[audit numeric]", JSON.stringify({ nanAccepted, ...out }));
    if (nanAccepted) expect(Number.isNaN(snap.tenants[0].gmvMinor) || Number.isNaN(out.nanTotal as number)).toBe(true);
  });

  test("negative money is accepted where a positive amount is assumed", async () => {
    const { t, admin, customer } = await seeded();
    const list: any[] = await t.query(api.admin.listReservations, {});
    const active = list.find((r) => r.status === "active")!;

    // negative + repeated refunds (no cap vs amount paid, no idempotency)
    for (const amountMinor of [-12_345, 5_000_000, 5_000_000]) {
      await t.mutation(api.admin.refundReservation, { actorUserId: admin, reservationId: active._id, amountMinor });
    }
    const life: any = await t.query(api.payments.lifecycle, { reservationId: active._id });
    const refunds = life.ledger.filter((p: any) => p.type === "refund").map((p: any) => p.amountMinor);
    expect(refunds).toEqual([-12_345, 5_000_000, 5_000_000]);
    const paid = life.ledger.find((p: any) => p.type === "rental").amountMinor;
    expect(refunds.reduce((a: number, b: number) => a + b, 0)).toBeGreaterThan(paid);

    // negative deposit capture
    const cap: any = await t.mutation(api.payments.captureDeposit, { actorUserId: admin, reservationId: active._id, amountMinor: -999_999 });
    expect(cap.amountMinor).toBe(-999_999);

    // negative UGC reward -> wallet debit for whoever "shares"
    const confirmed = list.find((r) => r.status === "confirmed")!;
    await t.mutation(api.ugc.requestShare, { reservationId: confirmed._id, rewardMinor: -1_000_000 });
    await t.mutation(api.ugc.recordShare, { actorUserId: customer, reservationId: confirmed._id });
    expect((await t.run(async (ctx: any) => ctx.db.get(customer))).walletCreditMinor).toBe(500 - 1_000_000);

    // fee config: any number goes (5,000% handler fee, negative commission)
    await t.mutation(api.admin.setFeeConfig, {
      actorUserId: admin,
      config: {
        platformCommissionBps: -1, handlerFee: { kind: "bps", value: 500_000 }, returnerFee: { kind: "bps", value: 500_000 },
        deliveryFee: { kind: "fixed", value: 1e12 }, pickupFee: { kind: "fixed", value: 1e12 }, storageFeePerDay: { kind: "fixed", value: 1e12 },
        servicerFee: { kind: "bps", value: 500_000 }, brandShareBps: 999_999,
      },
    });
    const cfg: any = await t.query(api.admin.getFeeConfig, { actorUserId: admin });
    expect(cfg.config.handlerFee.value).toBe(500_000);
  });

  test("no length limits on user text (chat / review / report / names)", async () => {
    const { t, customer } = await seeded();
    const list: any[] = await t.query(api.admin.listReservations, {});
    const active = list.find((r) => r.status === "active")!;
    const big = "A".repeat(900_000);
    await t.mutation(api.chat.send, { actorUserId: customer, reservationId: active._id, body: big });
    await t.mutation(api.reports.report, { reporterUserId: customer, subjectType: "user", subjectId: "not-even-an-id", reason: big, note: big });
    await t.mutation(api.reviews.create, { userId: customer, subjectType: "experience", subjectId: "anything", stars: 5, text: big });
    const chat: any = await t.query(api.chat.byReservation, { reservationId: active._id });
    expect(chat.messages.at(-1).body.length).toBe(900_000);
    // unauthenticated, unbounded insert target
    for (let i = 0; i < 100; i++) await t.mutation(api.healthcheck.record, { ok: false });
    expect(((await t.query(api.healthcheck.ping, {})) as any).count).toBe(100);
  });
});

describe("AUDIT integrity-3: integrations key store", () => {
  test("'encryption' is a repeating-key XOR with a key that ships in the source; any DB reader recovers every secret", async () => {
    const { t, admin } = await seeded();
    const secret = "sk_live_51NxExampleExampleExampleExample0000";
    await t.mutation(api.admin.setIntegration, { actorUserId: admin, service: "stripe", enabled: true, mode: "live", secret });
    const row = (await rows(t, "integrations")).find((i: any) => i.service === "stripe");
    const hex = row.secretCiphertext.slice(4);
    expect(hex.length).toBe(secret.length * 2); // length leaks; no IV, no MAC, deterministic
    expect(encryptSecret(secret)).toBe(row.secretCiphertext);

    // (1) decrypt with the default key that is committed in lib/secret.ts (used whenever REBOUND_SECRET_KEY is unset;
    //     that variable is not in .env.example nor in any setup doc)
    const KEY = "rebound-poc-secret-key";
    const bytes = hex.match(/../g)!.map((h: string) => parseInt(h, 16));
    const plain = bytes.map((b: number, i: number) => String.fromCharCode(b ^ KEY.charCodeAt(i % KEY.length))).join("");
    expect(plain).toBe(secret);

    // (2) even with a private key: a known prefix ("sk_live_") reveals the key stream for those positions,
    //     and two secrets under the same key cancel out (c1 XOR c2 = p1 XOR p2).
    const recoveredKeyPrefix = bytes.slice(0, 8).map((b: number, i: number) => String.fromCharCode(b ^ "sk_live_".charCodeAt(i))).join("");
    expect(recoveredKeyPrefix).toBe(KEY.slice(0, 8));

    // good: no client-facing read returns the ciphertext or the plaintext
    const listed: any[] = await t.query(api.admin.listIntegrations, { actorUserId: admin });
    expect(JSON.stringify(listed)).not.toContain(hex);
    expect(JSON.stringify(listed)).not.toContain(secret);
    expect(JSON.stringify(await t.query(api.auth.providers, {}))).not.toContain(hex);
  });
});

describe("AUDIT integrity-4: remaining IDOR / cross-tenant primitives", () => {
  test("attach someone else's saved address to my booking, then read it back through tracking", async () => {
    const { t, customer, admin } = await seeded();
    const victimAddressId = await t.run(async (ctx: any) => (await ctx.db.query("addresses").first())._id);
    const made: any = await t.mutation(api.admin.createUser, { actorUserId: admin, email: "eve@x.test", name: "Eve", roles: ["customer"] });
    const tiers: any[] = await t.query(api.catalogue.listTiers, {});
    const booked: any = await t.mutation(api.reservations.createReservation, {
      userId: made.userId, tierId: tiers[0]._id, startAt: Date.now(), endAt: Date.now() + DAY, fulfillmentMode: "delivery", deliveryAddressId: victimAddressId,
    });
    const track: any = await t.query(api.reservations.tracking, { reservationId: booked.reservationId });
    expect(track.addressFormatted).toBe("Rua Augusta 100, 1100-053 Lisboa");
    expect(track.destination).toEqual({ lat: expect.any(Number), lng: expect.any(Number) });
    // wallet balance of an arbitrary user via the public quote
    const quote: any = await t.query(api.reservations.priceQuote, { tierId: tiers[0]._id, startAt: Date.now(), endAt: Date.now() + DAY, userId: customer, applyCredit: true });
    expect(quote.creditAppliedMinor).toBe(500);
  });

  test("referral.redeem can be called FOR any user: free credit for them, a pending reward for the code owner, and a permanent referredBy link", async () => {
    const { t, customer } = await seeded();
    const others = (await rows(t, "users")).filter((u: any) => u._id !== customer);
    for (const u of others) {
      await t.mutation(api.referral.redeem, { userId: u._id, code: "REBOUND-CUSTOMER" });
    }
    const after = (await rows(t, "users")).filter((u: any) => u._id !== customer);
    expect(after.every((u: any) => u.referredBy === customer)).toBe(true);
    expect(after.reduce((s: number, u: any) => s + u.walletCreditMinor, 0)).toBe(others.length * 1000);
    const pending = (await rows(t, "referrals")).filter((r: any) => r.status === "pending" && r.referrerUserId === customer);
    expect(pending.length).toBeGreaterThanOrEqual(others.length);
    // victims can never redeem a real friend's code now
    await expect(t.mutation(api.referral.redeem, { userId: others[0]._id, code: "REBOUND-AGENT" })).rejects.toThrow(/ALREADY_REFERRED/);
  });

  test("reports.resolve patches whatever id the reporter typed: a moderator of tenant B hides tenant A's review", async () => {
    const { t } = await seeded();
    const B = await t.run(async (ctx: any) => {
      const a = await ctx.db.query("tenants").first();
      const { _id, _creationTime, ...rest } = a;
      const tenantId = await ctx.db.insert("tenants", { ...rest, name: "Other Brand", slug: "other-brand" });
      const mk = (roles: string[], name: string) => ctx.db.insert("users", {
        tenantId, roles, name, emailVerified: true, phoneVerified: false, authProviders: [], locale: "en", marketingOptIn: false,
        referralCode: "B" + name, walletCreditMinor: 0, pushTokens: [], createdAt: Date.now(),
      });
      return { admin: await mk(["admin"], "BAdmin"), user: await mk(["customer"], "BUser") };
    });
    const aReview = (await rows(t, "reviews")).find((r: any) => r.subjectType === "spot");
    expect(aReview.hidden).toBeUndefined();
    // B's customer files a "chat_message" report whose subjectId is A's REVIEW id (free-form string, never validated)
    const rep: any = await t.mutation(api.reports.report, { reporterUserId: B.user, subjectType: "chat_message", subjectId: aReview._id, reason: "spam" });
    const queue: any[] = await t.query(api.reports.listOpen, { actorUserId: B.admin });
    expect(queue.map((r) => r._id)).toContain(rep.reportId);
    await t.mutation(api.reports.resolve, { actorUserId: B.admin, reportId: rep.reportId, action: "hide" });
    expect((await t.run(async (ctx: any) => ctx.db.get(aReview._id))).hidden).toBe(true);
  });

  test("protection.decideClaim: the decider supplies the coverage cap; claim + decision need no relation to the tenant plan", async () => {
    const { t, admin, customer } = await seeded();
    const resId = await t.run(async (ctx: any) => {
      const r = (await ctx.db.query("reservations").collect()).find((x: any) => x.status === "completed");
      await ctx.db.patch(r._id, { protectionOptIn: true }); // no public function ever sets this flag; see report
      return r._id;
    });
    const plan = (await rows(t, "protectionPlans"))[0];
    const { claimId }: any = await t.mutation(api.protection.fileClaim, { actorUserId: customer, reservationId: resId, type: "lost", amountClaimedMinor: 900_000_000 });
    const out: any = await t.mutation(api.protection.decideClaim, { actorUserId: admin, claimId, approve: true, coverageCapMinor: 900_000_000 });
    expect(out.payoutMinor).toBe(900_000_000);
    expect(out.payoutMinor).toBeGreaterThan(plan.coverageCapMinor);
    expect((await t.run(async (ctx: any) => ctx.db.get(customer))).walletCreditMinor).toBe(500 + 900_000_000);
    // no audit row for a nine-figure wallet credit
    expect((await rows(t, "auditLogs")).length).toBe(0);
  });
});
