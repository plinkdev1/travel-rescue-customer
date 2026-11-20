/**
 * Notifications centre — list / unread count / mark-read, against the seed.
 */
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { as, asDemo, day, demoUser, seeded } from "./test.setup";

describe("notifications centre", () => {
  test("listForUser returns seeded notifications (newest first) with an unread count", async () => {
    const t = await seeded();
    const customer = (await demoUser(t, "customer"));
    const inbox = await (await as(t, customer._id)).query(api.notifications.list, {});
    expect(inbox.items.length).toBeGreaterThan(0);
    expect(inbox.unread).toBe(inbox.items.length); // seed leaves them unread
    // Newest first.
    for (let i = 1; i < inbox.items.length; i++) {
      expect(inbox.items[i].createdAt).toBeLessThanOrEqual(inbox.items[i - 1].createdAt);
    }
    const count = await (await as(t, customer._id)).query(api.notifications.unreadCount, {});
    expect(count).toBe(inbox.unread);
  });

  test("notifications are event-driven: booking + status changes add to the inbox", async () => {
    const t = await seeded();
    const customer = (await demoUser(t, "customer"));
    const before = (await (await as(t, customer._id)).query(api.notifications.list, {})).items.length;

    const tiers = await t.query(api.catalogue.listTiers, {});
    const lisbon = (await t.run(async (ctx: any) =>
      (await ctx.db.query("serviceRegions").collect()).find((r: any) => r.name === "Lisbon"),
    ))!;
    const spots = await t.query(api.spots.nearby, { regionId: lisbon._id });
    const start = day(30);
    const out = await (await as(t, customer._id)).mutation(api.reservations.createReservation, {
      tierId: tiers[1]._id,
      startAt: start,
      endAt: start + 2 * 86400000,
      fulfillmentMode: "spot_pickup",
      spotId: spots[0]._id });

    const afterBooking = await (await as(t, customer._id)).query(api.notifications.list, {});
    expect(afterBooking.items.length).toBe(before + 1);
    expect(afterBooking.items[0].type).toBe("reservation_confirmed");

    // An agent advancing the reservation notifies the customer.
    const agentId = await t.run(async (ctx: any) =>
      (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("agent"))._id,
    );
    await (await as(t, agentId)).mutation(api.partner.advanceStatus, { reservationId: out.reservationId, to: "active" });
    const afterActive = await (await as(t, customer._id)).query(api.notifications.list, {});
    expect(afterActive.items[0].type).toBe("reservation_active");
    expect(afterActive.unread).toBeGreaterThan(afterBooking.unread);
  });

  test("markAllRead clears the unread count; markRead clears one", async () => {
    const t = await seeded();
    const customer = (await demoUser(t, "customer"));
    const before = await (await as(t, customer._id)).query(api.notifications.list, {});
    expect(before.unread).toBeGreaterThan(0);

    // Mark a single one read.
    // Someone else cannot mark it (or read it): to them it does not exist.
    await expect((await asDemo(t, "driver")).mutation(api.notifications.markRead, { notificationId: before.items[0]._id })).rejects.toThrow(/NOT_FOUND/);
    await expect(t.mutation(api.notifications.markRead, { notificationId: before.items[0]._id })).rejects.toThrow(/UNAUTHENTICATED/);
    await expect(t.query(api.notifications.list, {})).rejects.toThrow(/UNAUTHENTICATED/);
    await (await as(t, customer._id)).mutation(api.notifications.markRead, { notificationId: before.items[0]._id });
    const mid = await (await as(t, customer._id)).query(api.notifications.unreadCount, {});
    expect(mid).toBe(before.unread - 1);

    // Then all.
    const res = await (await as(t, customer._id)).mutation(api.notifications.markAllRead, {});
    expect(res.marked).toBe(before.unread - 1);
    const after = await (await as(t, customer._id)).query(api.notifications.unreadCount, {});
    expect(after).toBe(0);
  });
});
