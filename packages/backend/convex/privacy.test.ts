/**
 * Privacy — the caller's own data: export and erasure.
 */
import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { asDemo, DAY_MS, newUser, registerAccount, as, seeded, TEST_PASSWORD, type Backend } from "./test.setup";

afterEach(() => vi.useRealTimers());

/** Give an account a finished booking, a review of its spot, a chat message and some personal rows. */
async function withHistory(t: Backend, userId: Id<"users">) {
  return await t.run(async (ctx) => {
    const user = (await ctx.db.get(userId))!;
    const spot = (await ctx.db.query("spots").collect()).find((s) => s.tenantId === user.tenantId)!;
    const tier = (await ctx.db.query("tiers").collect()).find((x) => x.tenantId === user.tenantId)!;
    const addressId = await ctx.db.insert("addresses", { userId, label: "Home", formatted: "1 Demo St", geo: { lat: 38.7, lng: -9.1 }, isDefault: true });
    await ctx.db.insert("favorites", { userId, subjectType: "spot", subjectId: spot._id });
    await ctx.db.insert("notifications", { userId, type: "test", title: "t", body: "b", channels: ["inapp"], createdAt: Date.now() });
    const reservationId = await ctx.db.insert("reservations", {
      tenantId: user.tenantId, userId, tierId: tier._id, serviceRegionId: spot.serviceRegionId, fulfillmentMode: "delivery",
      spotId: spot._id, deliveryAddressId: addressId, notes: "Ring twice, flat 3B", startAt: Date.now() - 5 * DAY_MS, endAt: Date.now() - 2 * DAY_MS,
      variationSelections: [], quantity: 1, rentalMinor: 6000, depositMinor: 5000, waiverMinor: 0, discountMinor: 0, creditAppliedMinor: 0,
      totalMinor: 6000, currency: "EUR", status: "completed", timeline: [{ status: "completed", at: Date.now() }], createdAt: Date.now() - 6 * DAY_MS,
    });
    await ctx.db.insert("payments", { reservationId, type: "rental", provider: "stripe", amountMinor: 6000, currency: "EUR", status: "succeeded", createdAt: Date.now() });
    const threadId = await ctx.db.insert("chatThreads", { tenantId: user.tenantId, reservationId, participantUserIds: [userId], lastMessageAt: Date.now(), status: "closed" });
    await ctx.db.insert("chatMessages", { threadId, senderUserId: userId, body: "My passport number is X1234567", attachments: [], readBy: [userId], createdAt: Date.now() });
    return { reservationId, spotId: spot._id, before: { ratingCount: spot.ratingCount, ratingSum: spot.ratingSum ?? spot.ratingAvg * spot.ratingCount } };
  });
}

describe("privacy", () => {
  test("export returns everything held about the caller", async () => {
    const t = await seeded();
    const { client, userId } = await registerAccount(t, "eva@example.com");
    const history = await withHistory(t, userId);
    await client.mutation(api.reviews.create, { reservationId: history.reservationId, subjectType: "spot", subjectId: history.spotId, stars: 4, text: "Saved my trip" });

    const data = await client.mutation(api.privacy.exportMyData, {});
    expect(data.account).toMatchObject({ email: "eva@example.com", emailVerified: true, verifiedEmails: [{ email: "eva@example.com", isPrimary: true }], signInMethods: ["emailPassword"] });
    expect(data.account.sessions.count).toBe(1);
    expect(data.addresses.length).toBe(1);
    expect(data.reservations.map((r) => r._id)).toEqual([history.reservationId]);
    expect(data.payments.length).toBe(1);
    expect(data.reviews.length).toBe(1);
    expect(data.favorites.length).toBe(1);
    expect(data.notifications.length).toBe(1);
    expect(data.chatMessages).toEqual([expect.objectContaining({ body: "My passport number is X1234567" })]);
    // It is the caller's data and nobody else's.
    expect(JSON.stringify(data)).not.toContain("Demo Traveller");
    await expect(t.mutation(api.privacy.exportMyData, {})).rejects.toThrow(/UNAUTHENTICATED/);
  });

  test("erasure removes the person and keeps the records", async () => {
    const t = await seeded();
    const email = "gone@example.com";
    const { client, userId } = await registerAccount(t, email);
    const history = await withHistory(t, userId);
    await client.mutation(api.reviews.create, { reservationId: history.reservationId, subjectType: "spot", subjectId: history.spotId, stars: 1, text: "x" });

    const result = await client.mutation(api.privacy.deleteMyAccount, {});
    expect(result.ok).toBe(true);
    expect(result.deleted).toMatchObject({ addresses: 1, favorites: 1, notifications: 1, reviews: 1, chatMessagesScrubbed: 1 });
    expect(result.retainedForRecords).toBe(1);

    await t.run(async (ctx) => {
      const tombstone = (await ctx.db.get(userId))!;
      // No name, contact detail, credential, role or credit…
      expect(tombstone).toMatchObject({ roles: [], authProviders: [], emailVerified: false, walletCreditMinor: 0, pushTokens: [] });
      for (const field of ["name", "email", "phone", "avatarStorageId", "providerProfile", "referredBy", "stripeCustomerId"] as const) {
        expect(tombstone[field]).toBeUndefined();
      }
      expect(tombstone.deletedAt).toBeTypeOf("number");
      // …personal rows are gone…
      expect(await ctx.db.query("addresses").withIndex("by_user", (q) => q.eq("userId", userId)).collect()).toEqual([]);
      expect(await ctx.db.query("reviews").withIndex("by_user", (q) => q.eq("userId", userId)).collect()).toEqual([]);
      // …free text is gone from what is kept…
      const reservation = (await ctx.db.get(history.reservationId))!;
      expect(reservation.notes).toBeUndefined();
      expect(reservation.deliveryAddressId).toBeUndefined();
      expect(reservation.totalMinor).toBe(6000); // the financial record stays
      const messages = await ctx.db.query("chatMessages").collect();
      expect(messages.some((m) => m.body.includes("passport"))).toBe(false);
      // …and the review no longer counts in the spot's rating.
      const spot = (await ctx.db.get(history.spotId))!;
      expect(spot.ratingCount).toBe(history.before.ratingCount);
      expect(spot.ratingSum).toBeCloseTo(history.before.ratingSum, 5);
    });

    // The session ended with the account, the old password opens nothing…
    expect(await client.query(api.users.me, {})).toBeNull();
    await expect(client.mutation(api.privacy.exportMyData, {})).rejects.toThrow(/UNAUTHENTICATED/);
    const signIn = await t.mutation(api.auth.customer.signInWithEmailPassword, { email, password: TEST_PASSWORD });
    expect(signIn.status).toBe("error");
    // …and the address is free to be used for a new, empty account.
    const again = await registerAccount(t, email);
    expect(again.userId).not.toBe(userId);
    expect((await again.client.query(api.reservations.listMine, {})).length).toBe(0);
  });

  test("erasure needs a recent sign-in", async () => {
    const t = await seeded();
    const { client } = await registerAccount(t, "stale@example.com");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 11 * 60 * 1000); // the session is now eleven minutes old
    await expect(client.mutation(api.privacy.deleteMyAccount, {})).rejects.toThrow(/RECENT_SIGN_IN_REQUIRED/);
    expect(await client.query(api.users.me, {})).not.toBeNull();
  });

  test("erasure is refused while a rental is open, for the shared demo accounts, and for a tenant's last owner", async () => {
    const t = await seeded();
    const { client, userId } = await registerAccount(t, "renting@example.com");
    const history = await withHistory(t, userId);
    await t.run(async (ctx) => ctx.db.patch(history.reservationId, { status: "active" }));
    await expect(client.mutation(api.privacy.deleteMyAccount, {})).rejects.toThrow(/OPEN_RESERVATIONS/);

    await expect((await asDemo(t, "customer")).mutation(api.privacy.deleteMyAccount, {})).rejects.toThrow(/DEMO_ACCOUNT_RESTRICTED/);

    const owner = await newUser(t, { roles: ["owner"] });
    await expect((await as(t, owner._id, { fresh: true })).mutation(api.privacy.deleteMyAccount, {})).rejects.toThrow(/LAST_OWNER/);
    await expect(t.mutation(api.privacy.deleteMyAccount, {})).rejects.toThrow(/UNAUTHENTICATED/);
  });
});
