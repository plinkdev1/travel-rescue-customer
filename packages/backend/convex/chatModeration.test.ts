/**
 * Chat moderation + dispute hardening — state-gate on send, dispute re-open,
 * and report → staff-hide → withheld-from-participants.
 */
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { as, demoUser, seeded, type Backend } from "./test.setup";

async function setup(t: Backend) {
  return await t.run(async (ctx) => {
    const users = await ctx.db.query("users").collect();
    const customer = users.find((u) => u.isDemo && u.roles.includes("customer"))!;
    const admin = users.find((u) => u.roles.includes("admin"))!;
    const other = users.find((u) => u.roles.includes("agent"))!;
    const res = (await ctx.db.query("reservations").withIndex("by_user", (q) => q.eq("userId", customer._id)).collect())[0];
    await ctx.db.patch(res._id, { agentId: other._id, status: "confirmed" });
    return { customerId: customer._id, otherId: other._id, adminId: admin._id, reservationId: res._id };
  });
}

describe("chat state-gate + dispute re-open", () => {
  test("send is gated by reservation state; a dispute re-opens a closed chat", async () => {
    const t = await seeded();
    const { customerId, reservationId } = await setup(t);

    // open → ok
    expect((await (await as(t, customerId)).mutation(api.chat.send, { reservationId, body: "hi" })).ok).toBe(true);

    // locked (pending_payment) → rejected
    await t.run(async (ctx) => ctx.db.patch(reservationId, { status: "pending_payment" }));
    await expect((await as(t, customerId)).mutation(api.chat.send, { reservationId, body: "x" })).rejects.toThrow();

    // readonly (completed) → rejected, and the thread reports readonly
    await t.run(async (ctx) => ctx.db.patch(reservationId, { status: "completed" }));
    await expect((await as(t, customerId)).mutation(api.chat.send, { reservationId, body: "x" })).rejects.toThrow();
    expect((await (await as(t, customerId)).query(api.chat.byReservation, { reservationId })).state).toBe("readonly");

    // disputed → re-opens writing
    await t.run(async (ctx) => ctx.db.patch(reservationId, { status: "disputed" }));
    expect((await (await as(t, customerId)).query(api.chat.byReservation, { reservationId })).state).toBe("open");
    expect((await (await as(t, customerId)).mutation(api.chat.send, { reservationId, body: "resolve" })).ok).toBe(true);
  });
});

describe("report → moderation → hidden", () => {
  test("a reported chat message is hidden by staff and withheld from participants", async () => {
    const t = await seeded();
    const { customerId, otherId, adminId, reservationId } = await setup(t);

    await (await as(t, customerId)).mutation(api.chat.send, { reservationId, body: "bad message" });
    const before = await (await as(t, customerId)).query(api.chat.byReservation, { reservationId });
    const msgId = before.messages[0]._id;

    // The other party reports it.
    const rep = await (await as(t, otherId)).mutation(api.reports.report, {
      subjectType: "chat_message",
      subjectId: msgId,
      reason: "abuse",
      reservationId });
    expect(rep.ok).toBe(true);

    // Staff sees the open report.
    const open = await (await as(t, adminId)).query(api.reports.listOpen, {});
    expect(open.some((r) => r._id === rep.reportId)).toBe(true);

    // A non-staff user cannot resolve it.
    await expect(
      (await as(t, customerId)).mutation(api.reports.resolve, { reportId: rep.reportId, action: "hide" }),
    ).rejects.toThrow();

    // Staff hides it → body is withheld from participants.
    await (await as(t, adminId)).mutation(api.reports.resolve, { reportId: rep.reportId, action: "hide" });
    const after = await (await as(t, otherId)).query(api.chat.byReservation, { reservationId });
    const m = after.messages.find((x) => x._id === msgId)!;
    expect(m.hidden).toBe(true);
    expect(m.body).toBeNull();
    // The moderator still sees what was reported until it is handled; afterwards the queue is clear.

    // The report is no longer open.
    const stillOpen = await (await as(t, adminId)).query(api.reports.listOpen, {});
    expect(stillOpen.some((r) => r._id === rep.reportId)).toBe(false);
  });
});

describe("who can read and write a booking's chat", () => {
  test("only the people on the booking; the back office can read; a flood is slowed", async () => {
    const t = await seeded();
    const { customerId, otherId, adminId, reservationId } = await setup(t);
    const customer = await as(t, customerId);
    await customer.mutation(api.chat.send, { reservationId, body: "Where do I pick it up?" });

    // Not signed in.
    await expect(t.query(api.chat.byReservation, { reservationId })).rejects.toThrow(/UNAUTHENTICATED/);
    await expect(t.mutation(api.chat.send, { reservationId, body: "x" })).rejects.toThrow(/UNAUTHENTICATED/);

    // A signed-in stranger (a driver with no part in this booking).
    const stranger = await as(t, (await demoUser(t, "driver"))._id);
    await expect(stranger.query(api.chat.byReservation, { reservationId })).rejects.toThrow(/NOT_FOUND/);
    await expect(stranger.mutation(api.chat.send, { reservationId, body: "x" })).rejects.toThrow(/NOT_FOUND/);

    // The assigned provider reads and replies, and sees the customer by first name only.
    const provider = await as(t, otherId);
    const thread = await provider.query(api.chat.byReservation, { reservationId });
    expect(thread.messages[0].senderName).toBe("Demo");
    expect((await provider.mutation(api.chat.send, { reservationId, body: "At the front desk." })).ok).toBe(true);

    // The back office can read the thread but does not post in it.
    const admin = await as(t, adminId);
    expect((await admin.query(api.chat.byReservation, { reservationId })).canPost).toBe(false);
    await expect(admin.mutation(api.chat.send, { reservationId, body: "x" })).rejects.toThrow(/NOT_FOUND/);

    // Empty and oversized messages are refused; a burst is rate limited.
    await expect(customer.mutation(api.chat.send, { reservationId, body: "   " })).rejects.toThrow(/INVALID_INPUT/);
    await expect(customer.mutation(api.chat.send, { reservationId, body: "x".repeat(2001) })).rejects.toThrow(/INVALID_INPUT/);
    let limited = false;
    for (let i = 0; i < 12 && !limited; i++) {
      await customer.mutation(api.chat.send, { reservationId, body: `message ${i}` }).catch((e) => {
        if (!/RATE_LIMITED/.test(String(e))) throw e;
        limited = true;
      });
    }
    expect(limited).toBe(true);
  });
});
