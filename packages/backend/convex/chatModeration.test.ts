/**
 * Chat moderation + dispute hardening — state-gate on send, dispute re-open,
 * and report → staff-hide → withheld-from-participants.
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

async function setup(t: any) {
  return await t.run(async (ctx: any) => {
    const users = await ctx.db.query("users").collect();
    const customer = users.find((u: any) => u.isDemo && u.roles.includes("customer"));
    const admin = users.find((u: any) => u.roles.includes("admin"));
    const other = users.find((u: any) => u._id !== customer._id && u._id !== admin._id);
    const res = (await ctx.db.query("reservations").withIndex("by_user", (q: any) => q.eq("userId", customer._id)).collect())[0];
    await ctx.db.patch(res._id, { agentId: other._id, status: "confirmed" });
    return { customerId: customer._id, otherId: other._id, adminId: admin._id, reservationId: res._id };
  });
}

describe("chat state-gate + dispute re-open", () => {
  test("send is gated by reservation state; a dispute re-opens a closed chat", async () => {
    const t = await seeded();
    const { customerId, reservationId } = await setup(t);

    // open → ok
    expect((await t.mutation(api.chat.send, { actorUserId: customerId, reservationId, body: "hi" })).ok).toBe(true);

    // locked (pending_payment) → rejected
    await t.run(async (ctx: any) => ctx.db.patch(reservationId, { status: "pending_payment" }));
    await expect(t.mutation(api.chat.send, { actorUserId: customerId, reservationId, body: "x" })).rejects.toThrow();

    // readonly (completed) → rejected, and the thread reports readonly
    await t.run(async (ctx: any) => ctx.db.patch(reservationId, { status: "completed" }));
    await expect(t.mutation(api.chat.send, { actorUserId: customerId, reservationId, body: "x" })).rejects.toThrow();
    expect((await t.query(api.chat.byReservation, { reservationId })).state).toBe("readonly");

    // disputed → re-opens writing
    await t.run(async (ctx: any) => ctx.db.patch(reservationId, { status: "disputed" }));
    expect((await t.query(api.chat.byReservation, { reservationId })).state).toBe("open");
    expect((await t.mutation(api.chat.send, { actorUserId: customerId, reservationId, body: "resolve" })).ok).toBe(true);
  });
});

describe("report → moderation → hidden", () => {
  test("a reported chat message is hidden by staff and withheld from participants", async () => {
    const t = await seeded();
    const { customerId, otherId, adminId, reservationId } = await setup(t);

    await t.mutation(api.chat.send, { actorUserId: customerId, reservationId, body: "bad message" });
    const before = await t.query(api.chat.byReservation, { reservationId });
    const msgId = before.messages[0]._id;

    // The other party reports it.
    const rep = await t.mutation(api.reports.report, {
      reporterUserId: otherId,
      subjectType: "chat_message",
      subjectId: msgId,
      reason: "abuse",
      reservationId,
    });
    expect(rep.ok).toBe(true);

    // Staff sees the open report.
    const open = await t.query(api.reports.listOpen, { actorUserId: adminId });
    expect(open.some((r: any) => r._id === rep.reportId)).toBe(true);

    // A non-staff user cannot resolve it.
    await expect(
      t.mutation(api.reports.resolve, { actorUserId: customerId, reportId: rep.reportId, action: "hide" }),
    ).rejects.toThrow();

    // Staff hides it → body is withheld from participants.
    await t.mutation(api.reports.resolve, { actorUserId: adminId, reportId: rep.reportId, action: "hide" });
    const after = await t.query(api.chat.byReservation, { reservationId });
    const m = after.messages.find((x: any) => x._id === msgId);
    expect(m.hidden).toBe(true);
    expect(m.body).not.toBe("bad message");

    // The report is no longer open.
    const stillOpen = await t.query(api.reports.listOpen, { actorUserId: adminId });
    expect(stillOpen.some((r: any) => r._id === rep.reportId)).toBe(false);
  });
});
