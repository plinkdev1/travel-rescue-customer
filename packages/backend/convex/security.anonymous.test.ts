/**
 * Regression tests for the November 2026 audit — "no session needed" attacks.
 *
 * Each test is one attack that was reproduced against the old backend
 * (docs/audit/01-backend-security.md; the original reproductions are in
 * packages/backend/audit-repros/__audit_authz_anon.test.ts). Here each one
 * asserts that the attack is refused.
 */
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { as, asDemo, day, demoUser, newUser, secondTenant, seeded, type Backend } from "./test.setup";

/** A booking of the demo customer with the demo driver and agent on it. */
async function victimBooking(t: Backend) {
  return await t.run(async (ctx) => {
    const users = await ctx.db.query("users").collect();
    const customer = users.find((u) => u.isDemo && u.roles.includes("customer"))!;
    const driver = users.find((u) => u.isDemo && u.roles.includes("driver"))!;
    const agent = users.find((u) => u.isDemo && u.roles.includes("agent"))!;
    const reservation = (await ctx.db.query("reservations").withIndex("by_user", (q) => q.eq("userId", customer._id)).collect())[0];
    await ctx.db.patch(reservation._id, { status: "confirmed", agentId: agent._id, deliveryDriverId: driver._id });
    const address = (await ctx.db.query("addresses").withIndex("by_user", (q) => q.eq("userId", customer._id)).first())!;
    return { customerId: customer._id, driverId: driver._id, agentId: agent._id, reservationId: reservation._id, addressId: address._id };
  });
}

describe("audit — anonymous access", () => {
  test("A1. there is no public query that hands out an administrator's id, and an id is not a credential", async () => {
    const t = await seeded();
    const admin = await demoUser(t, "admin");
    // The old `getDemo*` queries are gone.
    for (const [module, name] of [["admin", "getDemoAdmin"], ["users", "getDemoCustomer"], ["users", "getDemoAgent"], ["users", "getDemoDriver"], ["users", "getDemoServicer"]] as const) {
      await expect(t.query((api as any)[module][name], {})).rejects.toThrow(/no such export|Could not find|not found/i);
    }
    // Knowing an administrator's id gives nothing: it cannot be passed as proof of identity…
    await expect(t.query(api.admin.listIntegrations, { actorUserId: admin._id } as never)).rejects.toThrow();
    // …and without a session every privileged function refuses.
    await expect(t.query(api.admin.listIntegrations, {})).rejects.toThrow(/UNAUTHENTICATED/);
    await expect(t.query(api.admin.listUsers, {})).rejects.toThrow(/UNAUTHENTICATED/);
    await expect(t.mutation(api.admin.setPaymentProvider, { provider: "stripe" })).rejects.toThrow(/UNAUTHENTICATED/);
  });

  test("A2. demo sign-in opens demo accounts only — never the first real account holding the role", async () => {
    const t = await seeded();
    const realAdmin = await newUser(t, { roles: ["admin"], name: "Real Admin" });
    await t.run(async (ctx) => {
      // Remove every demo admin, leaving only the real one.
      for (const u of await ctx.db.query("users").collect()) if (u.isDemo && u.roles.includes("admin")) await ctx.db.delete(u._id);
    });
    const result = await t.mutation(api.auth.signInDemo, { role: "admin" });
    expect(result).toMatchObject({ status: "error", userError: { error: "NO_DEMO_ACCOUNT" } });
    expect(realAdmin.isDemo).toBeUndefined();
  });

  test("A3. reservations, addresses, chat, notifications, seal numbers and ledgers are closed without a session", async () => {
    const t = await seeded();
    const v = await victimBooking(t);
    const reservationId = v.reservationId;
    // Each call is made only when it is its turn (a refused call must be awaited where it is made).
    const closed: (() => Promise<unknown>)[] = [
      () => t.query(api.reservations.listMine, {}),
      () => t.query(api.reservations.tracking, { reservationId }),
      () => t.query(api.chat.byReservation, { reservationId }),
      () => t.query(api.notifications.list, {}),
      () => t.query(api.notifications.unreadCount, {}),
      () => t.query(api.fulfilment.custodyTimeline, { reservationId }),
      () => t.query(api.fulfilment.custodyAudit, {}),
      () => t.query(api.fulfilment.nodeWork, {}),
      () => t.query(api.payments.lifecycle, { reservationId }),
      () => t.query(api.payouts.listForReservation, { reservationId }),
      () => t.query(api.admin.listReservations, {}),
      () => t.query(api.admin.getReservation, { reservationId }),
      () => t.query(api.admin.overview, {}),
      () => t.query(api.partner.queue, {}),
      () => t.query(api.partner.getJob, { reservationId }),
      () => t.query(api.driver.legQueue, {}),
      () => t.query(api.driver.getLeg, { reservationId }),
      () => t.query(api.servicer.queue, {}),
      () => t.query(api.protection.myClaims, {}),
      () => t.query(api.referral.myReferral, {}),
      () => t.query(api.safety.myBlocks, {}),
      () => t.query(api.reviews.rateableForReservation, { reservationId }),
      () => t.query(api.invitations.mine, {}),
    ];
    for (const call of closed) await expect(call()).rejects.toThrow(/UNAUTHENTICATED/);
    // Signed in as someone with no part in the booking, it does not exist.
    const stranger = await as(t, (await newUser(t))._id);
    for (const call of [
      () => stranger.query(api.reservations.tracking, { reservationId }),
      () => stranger.query(api.chat.byReservation, { reservationId }),
      () => stranger.query(api.payments.lifecycle, { reservationId }),
      () => stranger.query(api.fulfilment.custodyTimeline, { reservationId }),
      () => stranger.query(api.reviews.rateableForReservation, { reservationId }),
    ]) {
      await expect(call()).rejects.toThrow(/NOT_FOUND/);
    }
    expect(await stranger.query(api.reservations.listMine, {})).toEqual([]);
  });

  test("A4. nobody can book with another person's wallet, cancel their booking, speak as them, mark their inbox or change their avatar", async () => {
    const t = await seeded();
    const v = await victimBooking(t);
    const attacker = await as(t, (await newUser(t))._id);
    const tiers = await t.query(api.catalogue.listTiers, {});
    const spot = await t.run(async (ctx) => (await ctx.db.query("spots").collect()).find((s) => s.status === "active")!);
    const walletBefore = (await demoUser(t, "customer")).walletCreditMinor;
    expect(walletBefore).toBeGreaterThan(0);

    // There is no way to name another customer: the booking is the attacker's own, paid from their own (empty) wallet.
    const booking = { tierId: tiers[0]._id, startAt: day(30), endAt: day(31), fulfillmentMode: "spot_pickup" as const, spotId: spot._id, applyCredit: true };
    await expect(attacker.mutation(api.reservations.createReservation, { ...booking, userId: v.customerId } as never)).rejects.toThrow();
    const mine = await attacker.mutation(api.reservations.createReservation, booking);
    const row = await t.run(async (ctx) => (await ctx.db.get(mine.reservationId))!);
    expect(row.userId).not.toBe(v.customerId);
    expect(row.creditAppliedMinor).toBe(0);
    expect((await demoUser(t, "customer")).walletCreditMinor).toBe(walletBefore);

    await expect(attacker.mutation(api.reservations.cancel, { reservationId: v.reservationId })).rejects.toThrow(/NOT_FOUND/);
    await expect(attacker.mutation(api.chat.send, { reservationId: v.reservationId, body: "it's me, honest" })).rejects.toThrow(/NOT_FOUND/);
    const notification = await t.run(async (ctx) => (await ctx.db.query("notifications").withIndex("by_user", (q) => q.eq("userId", v.customerId)).first())!);
    await expect(attacker.mutation(api.notifications.markRead, { notificationId: notification._id })).rejects.toThrow(/NOT_FOUND/);
    expect((await attacker.mutation(api.notifications.markAllRead, {})).marked).toBeLessThanOrEqual(1); // only their own inbox
    expect((await t.run(async (ctx) => (await ctx.db.get(notification._id))!)).readAt).toBeUndefined();
    // setAvatar has no user argument, and only takes a file the caller registered.
    const file = await t.run(async (ctx) => (await ctx.storage.store(new Blob(["x"], { type: "image/png" }))) as Id<"_storage">);
    await expect(attacker.mutation(api.users.setAvatar, { userId: v.customerId, storageId: file } as never)).rejects.toThrow();
    expect((await demoUser(t, "customer")).avatarStorageId).toBeUndefined();
  });

  test("A5. a third party cannot silence a booking's chat with a block, nor delete someone else's block", async () => {
    const t = await seeded();
    const v = await victimBooking(t);
    const customer = await as(t, v.customerId);
    const attacker = await as(t, (await newUser(t))._id);
    await expect(attacker.mutation(api.safety.block, { reservationId: v.reservationId, targetUserId: v.customerId })).rejects.toThrow(/NOT_FOUND/);
    expect((await customer.mutation(api.chat.send, { reservationId: v.reservationId, body: "still here" })).ok).toBe(true);
    // The customer blocks the agent; the attacker's "unblock" touches only the attacker's own (non-existent) block.
    await customer.mutation(api.safety.block, { reservationId: v.reservationId, targetUserId: v.agentId });
    await attacker.mutation(api.safety.unblock, { targetUserId: v.agentId });
    expect((await customer.query(api.safety.myBlocks, {})).length).toBe(1);
  });

  test("A6. a review needs a finished booking with the subject, once; the author is the caller; averages are exact", async () => {
    const t = await seeded();
    const spot = await t.run(async (ctx) => (await ctx.db.query("spots").collect()).find((s) => s.status === "active")!);
    const review = { subjectType: "spot" as const, subjectId: spot._id, stars: 1, text: "terrible" };
    await expect(t.mutation(api.reviews.create, { ...review, reservationId: "x" } as never)).rejects.toThrow();
    // A stranger with no booking cannot review at all.
    const stranger = await newUser(t);
    const someBooking = await t.run(async (ctx) => (await ctx.db.query("reservations").first())!);
    await expect((await as(t, stranger._id)).mutation(api.reviews.create, { ...review, reservationId: someBooking._id })).rejects.toThrow(/NOT_FOUND/);

    // A real customer: only once their booking is over, only about a party to it, only once.
    const customer = await demoUser(t, "customer");
    const client = await as(t, customer._id);
    const reservationId = await t.run(async (ctx) => {
      const r = (await ctx.db.query("reservations").withIndex("by_user", (q) => q.eq("userId", customer._id)).collect())[0];
      await ctx.db.patch(r._id, { status: "confirmed", spotId: spot._id, handlerSpotId: spot._id });
      return r._id;
    });
    await expect(client.mutation(api.reviews.create, { ...review, reservationId })).rejects.toThrow(/REVIEW_NOT_OPEN_YET/);
    await t.run(async (ctx) => ctx.db.patch(reservationId, { status: "completed" }));
    const other = await t.run(async (ctx) => (await ctx.db.query("spots").collect()).find((s) => s._id !== spot._id)!);
    await expect(client.mutation(api.reviews.create, { ...review, subjectId: other._id, reservationId })).rejects.toThrow(/NOT_A_PARTY_TO_THIS_BOOKING/);
    for (const stars of [0, 6, 4.5, -1, Number.NaN]) {
      await expect(client.mutation(api.reviews.create, { ...review, stars, reservationId })).rejects.toThrow(/INVALID_INPUT/);
    }
    const before = { sum: spot.ratingSum ?? spot.ratingAvg * spot.ratingCount, count: spot.ratingCount };
    await client.mutation(api.reviews.create, { ...review, reservationId });
    await expect(client.mutation(api.reviews.create, { ...review, reservationId })).rejects.toThrow(/ALREADY_REVIEWED/);
    const after = await t.run(async (ctx) => (await ctx.db.get(spot._id))!);
    expect(after.ratingCount).toBe(before.count + 1);
    expect(after.ratingSum).toBeCloseTo(before.sum + 1, 5);
    expect(after.ratingAvg).toBe(Math.round(((before.sum + 1) / (before.count + 1)) * 10) / 10);
    // The stored review belongs to the caller and the booking's tenant.
    const stored = await t.run(async (ctx) => (await ctx.db.query("reviews").withIndex("by_reservation", (q) => q.eq("reservationId", reservationId)).collect())[0]);
    expect(stored).toMatchObject({ userId: customer._id, tenantId: customer.tenantId, stars: 1 });
  });

  test("A7. the UGC reward is the tenant's setting, paid once, only to the booking's own customer", async () => {
    const t = await seeded();
    const customer = await demoUser(t, "customer");
    const reservationId = await t.run(async (ctx) => {
      const r = (await ctx.db.query("reservations").withIndex("by_user", (q) => q.eq("userId", customer._id)).collect()).find((x) => x.currency === "EUR")!;
      await ctx.db.patch(r._id, { status: "completed" });
      for (const s of await ctx.db.query("ugcShares").collect()) await ctx.db.delete(s._id);
      return r._id;
    });
    await expect(t.mutation(api.ugc.requestShare, { reservationId, rewardMinor: 1_000_000 } as never)).rejects.toThrow();
    const client = await as(t, customer._id);
    await expect(client.mutation(api.ugc.requestShare, { reservationId, rewardMinor: 1_000_000 } as never)).rejects.toThrow(); // no such argument
    const before = customer.walletCreditMinor;
    expect((await client.mutation(api.ugc.requestShare, { reservationId })).rewardMinor).toBe(500);
    await client.mutation(api.ugc.recordShare, { reservationId, text: "Saved my trip" });
    await client.mutation(api.ugc.recordShare, { reservationId, text: "again" });
    expect((await demoUser(t, "customer")).walletCreditMinor).toBe(before + 500);
    // Not for a booking that has not finished.
    const open = await t.run(async (ctx) => {
      const r = (await ctx.db.query("reservations").withIndex("by_user", (q) => q.eq("userId", customer._id)).collect()).find((x) => x._id !== reservationId)!;
      await ctx.db.patch(r._id, { status: "active" });
      return r._id;
    });
    await expect(client.mutation(api.ugc.requestShare, { reservationId: open })).rejects.toThrow(/RESERVATION_NOT_COMPLETED/);
  });

  test("A8. a tip is the booking's own customer thanking the driver who delivered it, within a limit", async () => {
    const t = await seeded();
    const v = await victimBooking(t);
    const attacker = await as(t, (await newUser(t))._id);
    await expect(t.mutation(api.reservations.tipDriver, { reservationId: v.reservationId, amountMinor: 500 })).rejects.toThrow(/UNAUTHENTICATED/);
    await expect(attacker.mutation(api.reservations.tipDriver, { reservationId: v.reservationId, amountMinor: 500 })).rejects.toThrow(/NOT_FOUND/);
    const customer = await as(t, v.customerId);
    // Not before the delivery was made…
    await expect(customer.mutation(api.reservations.tipDriver, { reservationId: v.reservationId, amountMinor: 500 })).rejects.toThrow(/NOT_DELIVERED_YET/);
    await t.run(async (ctx) => {
      const r = (await ctx.db.get(v.reservationId))!;
      await ctx.db.patch(r._id, { status: "active" });
      await ctx.db.insert("payouts", { tenantId: r.tenantId, reservationId: r._id, payeeUserId: v.driverId, payeeRole: "delivery", amountMinor: 400, currency: r.currency, status: "paid", createdAt: Date.now() });
    });
    // …and never a nonsense amount.
    for (const amountMinor of [0, -100, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 50_001, 10_000_000]) {
      await expect(customer.mutation(api.reservations.tipDriver, { reservationId: v.reservationId, amountMinor })).rejects.toThrow(/INVALID_INPUT/);
    }
    expect((await customer.mutation(api.reservations.tipDriver, { reservationId: v.reservationId, amountMinor: 300 })).tipMinor).toBe(300);
  });

  test("A9. platform metrics need platform staff, and an unknown tenant slug is an error — not another tenant", async () => {
    const t = await seeded();
    await secondTenant(t);
    await expect(t.query(api.metrics.opsSnapshot, {})).rejects.toThrow(/UNAUTHENTICATED/);
    await expect((await asDemo(t, "admin")).query(api.metrics.opsSnapshot, {})).rejects.toThrow(/FORBIDDEN/);
    await expect(t.query(api.tenants.getTheme, { slug: "no-such-brand" })).rejects.toThrow(/TENANT_NOT_FOUND/);
    await expect(t.query(api.catalogue.listTiers, { slug: "no-such-brand" })).rejects.toThrow(/TENANT_NOT_FOUND/);
    expect((await t.query(api.tenants.getTheme, { slug: "other-brand" })).brandName).toBe("Other Brand");
    expect((await t.query(api.tenants.getTheme, {})).brandName).toBe("Travel Rescue");
  });
});
