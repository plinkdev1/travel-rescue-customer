/**
 * Notifications centre — list / unread count / mark-read, against the seed.
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

async function seeded() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.run, {});
  return t;
}

describe("notifications centre", () => {
  test("listForUser returns seeded notifications (newest first) with an unread count", async () => {
    const t = await seeded();
    const customer = (await t.query(api.users.getDemoCustomer, {}))!;
    const inbox = await t.query(api.notifications.listForUser, { userId: customer._id });
    expect(inbox.items.length).toBeGreaterThan(0);
    expect(inbox.unread).toBe(inbox.items.length); // seed leaves them unread
    // Newest first.
    for (let i = 1; i < inbox.items.length; i++) {
      expect(inbox.items[i].createdAt).toBeLessThanOrEqual(inbox.items[i - 1].createdAt);
    }
    const count = await t.query(api.notifications.unreadCount, { userId: customer._id });
    expect(count).toBe(inbox.unread);
  });

  test("markAllRead clears the unread count; markRead clears one", async () => {
    const t = await seeded();
    const customer = (await t.query(api.users.getDemoCustomer, {}))!;
    const before = await t.query(api.notifications.listForUser, { userId: customer._id });
    expect(before.unread).toBeGreaterThan(0);

    // Mark a single one read.
    await t.mutation(api.notifications.markRead, { notificationId: before.items[0]._id });
    const mid = await t.query(api.notifications.unreadCount, { userId: customer._id });
    expect(mid).toBe(before.unread - 1);

    // Then all.
    const res = await t.mutation(api.notifications.markAllRead, { userId: customer._id });
    expect(res.marked).toBe(before.unread - 1);
    const after = await t.query(api.notifications.unreadCount, { userId: customer._id });
    expect(after).toBe(0);
  });
});
