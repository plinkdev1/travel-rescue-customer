/**
 * Regression tests for the November 2026 audit — provider-side assignment and
 * self-dealing (agent, driver, host).
 *
 * Each test is one attack that was reproduced against the old backend
 * (docs/audit/01-backend-security.md; the original reproductions are in
 * packages/backend/audit-repros/__audit_authz_provider.test.ts). Here each one
 * asserts that the attack is refused.
 */
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Doc, Id, TableNames } from "./_generated/dataModel";
import { as, asDemo, demoUser, newUser, seeded, type Backend } from "./test.setup";

const DAY = 86_400_000;
const rows = <T extends TableNames>(t: Backend, table: T) => t.run(async (ctx) => (await ctx.db.query(table).collect()) as Doc<T>[]);
const reservation = (t: Backend, id: Id<"reservations">) => t.run(async (ctx) => (await ctx.db.get(id))!);
const payoutsOf = async (t: Backend, id: Id<"reservations">) => (await rows(t, "payouts")).filter((p) => p.reservationId === id);

describe("audit — jobs, legs and live location belong to whoever was assigned", () => {
  test("P1. a second driver cannot take over an assigned delivery, its tip or its chat seat; an agent cannot re-assign a job or move someone else's dot on the map", async () => {
    const t = await seeded();
    const all = await rows(t, "reservations");
    const open = all.find((r) => r.status === "confirmed" && r.fulfillmentMode === "delivery" && r.deliveryDriverId === undefined)!;
    const active = all.find((r) => r.qrCode === "RES-LIS-ACTV")!; // seeded: agent = the demo agent, delivered by the demo driver
    const demoDriver = await demoUser(t, "driver");
    const demoAgent = await demoUser(t, "agent");
    const driver = await as(t, demoDriver._id);

    // The demo driver takes the open delivery.
    expect(await driver.mutation(api.driver.acceptLeg, { reservationId: open._id })).toEqual({ ok: true, legType: "delivery" });
    expect((await reservation(t, open._id)).deliveryDriverId).toBe(demoDriver._id);

    // A rival driver — approved, active, able to deliver — cannot take it over…
    const rivalUser = await newUser(t, { roles: ["driver"], name: "Rival Driver", providerProfile: demoDriver.providerProfile });
    const rival = await as(t, rivalUser._id);
    await expect(rival.mutation(api.driver.acceptLeg, { reservationId: open._id })).rejects.toThrow(/LEG_TAKEN/);
    // …cannot see it, finish it, speak in its chat, or broadcast a position for it.
    await expect(rival.query(api.driver.getLeg, { reservationId: open._id })).rejects.toThrow(/NOT_FOUND/);
    expect((await rival.query(api.driver.legQueue, {})).some((leg) => leg._id === open._id)).toBe(false);
    await expect(rival.mutation(api.driver.completeLeg, { reservationId: open._id })).rejects.toThrow(/NOT_FOUND/);
    await expect(rival.mutation(api.chat.send, { reservationId: open._id, body: "I'm your driver now" })).rejects.toThrow(/NOT_FOUND/);
    await expect(rival.mutation(api.partner.broadcastLocation, { reservationId: open._id, geo: { lat: 38.71, lng: -9.14 } })).rejects.toThrow(/NOT_FOUND/);
    // A driver account with no approved profile cannot take any leg at all.
    const unapproved = await as(t, (await newUser(t, { roles: ["driver"], name: "No Profile" }))._id);
    const another = all.find((r) => r.fulfillmentMode === "delivery" && r._id !== open._id && r.status === "active")!;
    await expect(unapproved.mutation(api.driver.acceptLeg, { reservationId: another._id })).rejects.toThrow(/CAPABILITY_REQUIRED/);
    expect((await reservation(t, open._id)).deliveryDriverId).toBe(demoDriver._id);

    // The delivery is made by the assigned driver, paid once, and the tip goes to him.
    expect(await driver.mutation(api.driver.completeLeg, { reservationId: open._id })).toMatchObject({ ok: true, status: "active", legType: "delivery" });
    await expect(driver.mutation(api.driver.completeLeg, { reservationId: open._id })).rejects.toThrow(/NOT_FOUND|LEG_ALREADY_COMPLETED/);
    await (await as(t, open.userId)).mutation(api.reservations.tipDriver, { reservationId: open._id, amountMinor: 500 });
    const paid = await payoutsOf(t, open._id);
    expect(paid.map((p) => [p.payeeRole, p.payeeUserId]).sort()).toEqual([["delivery", demoDriver._id], ["tip", demoDriver._id]].sort());

    // Agent side: the seeded job belongs to the demo agent.
    expect(active.agentId).toBe(demoAgent._id);
    const outsider = await as(t, (await newUser(t, { roles: ["agent"], name: "Agent Two", providerProfile: { ...demoAgent.providerProfile!, homeNodeId: undefined } }))._id);
    await expect(outsider.mutation(api.partner.acceptJob, { reservationId: active._id })).rejects.toThrow(/NOT_FOUND/);
    await expect(outsider.query(api.partner.getJob, { reservationId: active._id })).rejects.toThrow(/NOT_FOUND/);
    // Even the back office cannot silently re-assign it by "accepting".
    await expect((await asDemo(t, "admin")).mutation(api.partner.acceptJob, { reservationId: active._id })).rejects.toThrow(/JOB_TAKEN/);
    expect((await reservation(t, active._id)).agentId).toBe(demoAgent._id);

    // The position the customer watches can be written only by whoever is moving the kit, and only with real coordinates.
    const before = (await rows(t, "agentLocations")).find((l) => l.reservationId === active._id)!;
    await expect(outsider.mutation(api.partner.broadcastLocation, { reservationId: active._id, geo: { lat: 38.7, lng: -9.1 } })).rejects.toThrow(/NOT_FOUND/);
    const agent = await as(t, demoAgent._id);
    await expect(agent.mutation(api.partner.broadcastLocation, { reservationId: active._id, geo: { lat: 999, lng: -999 } })).rejects.toThrow(/INVALID_INPUT/);
    await expect(agent.mutation(api.partner.broadcastLocation, { reservationId: active._id, geo: { lat: 38.7, lng: -9.1 }, heading: 12_345 })).rejects.toThrow(/INVALID_INPUT/);
    expect((await rows(t, "agentLocations")).find((l) => l.reservationId === active._id)).toEqual(before);
    await agent.mutation(api.partner.broadcastLocation, { reservationId: active._id, geo: { lat: 38.7, lng: -9.1 }, heading: 90 });
    expect((await rows(t, "agentLocations")).find((l) => l.reservationId === active._id)).toMatchObject({ agentId: demoAgent._id, geo: { lat: 38.7, lng: -9.1 }, heading: 90 });
  });
});

describe("audit — a host cannot deal with themself", () => {
  test("P2. a host records walk-ins within limits and can hand over and take back — but cannot close the booking, which is where money moves", async () => {
    const t = await seeded();
    const hostUser = await demoUser(t, "host");
    const host = await as(t, hostUser._id);
    const info = await host.query(api.host.myHostInfo, {});
    const luxury = info.tiers[info.tiers.length - 1];
    const earnedBefore = (await rows(t, "payouts")).filter((p) => p.payeeUserId === hostUser._id).length;
    const now = Date.now();

    // Not fifty kits, and not for four months.
    await expect(host.mutation(api.host.createWalkInReservation, { tierId: luxury._id, startAt: now, endAt: now + 30 * DAY, quantity: 50, guestName: "Nobody" })).rejects.toThrow(/INVALID_INPUT/);
    await expect(host.mutation(api.host.createWalkInReservation, { tierId: luxury._id, startAt: now, endAt: now + 120 * DAY, guestName: "Nobody" })).rejects.toThrow(/INVALID_INPUT/);
    await expect(host.mutation(api.host.createWalkInReservation, { tierId: luxury._id, startAt: now, endAt: now + DAY, guestName: "N".repeat(500) })).rejects.toThrow(/INVALID_INPUT/);

    const walk = await host.mutation(api.host.createWalkInReservation, { tierId: luxury._id, startAt: now, endAt: now + 30 * DAY, quantity: 10, guestName: "Nobody" });
    // The host does their part of the job…
    for (const to of ["active", "return_initiated", "returned"] as const) {
      await host.mutation(api.partner.advanceStatus, { reservationId: walk.reservationId, to });
    }
    // …and stops there: completing, settling and refunding are the back office's.
    await expect(host.mutation(api.partner.advanceStatus, { reservationId: walk.reservationId, to: "completed" })).rejects.toThrow(/STATUS_NOT_ALLOWED_HERE/);
    await expect(host.mutation(api.payouts.settle, { reservationId: walk.reservationId })).rejects.toThrow(/FORBIDDEN/);
    await expect(host.mutation(api.admin.overrideStatus, { reservationId: walk.reservationId, to: "completed" } as never)).rejects.toThrow(/FORBIDDEN/);
    expect((await reservation(t, walk.reservationId)).status).toBe("returned");
    // Nothing the host can do alone creates a payout. (Whether a cash walk-in
    // should ever produce a platform payout to the host who holds the cash is a
    // money rule — workstream 2, reproduction P9.)
    expect(await payoutsOf(t, walk.reservationId)).toEqual([]);
    expect((await rows(t, "payouts")).filter((p) => p.payeeUserId === hostUser._id).length).toBe(earnedBefore);

    // The guest is a record, not an account, and every walk-in is on the audit trail under the host's name.
    const guest = await t.run(async (ctx) => (await ctx.db.get((await ctx.db.get(walk.reservationId))!.userId))!);
    expect(guest).toMatchObject({ name: "Nobody", isWalkIn: true, authProviders: [], roles: ["customer"] });
    const audit = (await rows(t, "auditLogs")).filter((a) => a.action === "host.walk_in");
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actorUserId: hostUser._id, entityId: walk.reservationId });

    // Guest records cannot be produced without limit.
    let refused = 0;
    for (let i = 0; i < 12; i++) {
      await host.mutation(api.host.createWalkInReservation, { tierId: info.tiers[0]._id, startAt: now, endAt: now + DAY }).catch((error: Error) => {
        expect(error.message).toMatch(/RATE_LIMITED/);
        refused += 1;
      });
    }
    expect(refused).toBeGreaterThanOrEqual(3);
  });
});

describe("audit — nobody completes a stranger's order", () => {
  test("P3. without a session nothing moves; with one, only the assigned provider — and closing the booking is not theirs", async () => {
    const t = await seeded();
    const active = (await rows(t, "reservations")).find((r) => r.qrCode === "RES-LIS-ACTV")!;
    const demoAgent = await demoUser(t, "agent");
    const paidBefore = await payoutsOf(t, active._id);

    // No session: the queue is closed and nothing can be advanced — an id is not an identity.
    await expect(t.query(api.partner.queue, {})).rejects.toThrow(/UNAUTHENTICATED/);
    for (const to of ["return_initiated", "returned", "completed"] as const) {
      await expect(t.mutation(api.partner.advanceStatus, { reservationId: active._id, to })).rejects.toThrow(/UNAUTHENTICATED/);
      await expect(t.mutation(api.partner.advanceStatus, { actorAgentId: demoAgent._id, reservationId: active._id, to } as never)).rejects.toThrow();
    }
    // A customer has no fulfilment rights; an agent with no part in the job cannot find it.
    await expect((await as(t, (await newUser(t))._id)).mutation(api.partner.advanceStatus, { reservationId: active._id, to: "return_initiated" })).rejects.toThrow(/FORBIDDEN/);
    const stranger = await as(t, (await newUser(t, { roles: ["agent"], providerProfile: { ...demoAgent.providerProfile!, homeNodeId: undefined } }))._id);
    await expect(stranger.mutation(api.partner.advanceStatus, { reservationId: active._id, to: "return_initiated" })).rejects.toThrow(/NOT_FOUND/);
    expect((await reservation(t, active._id)).status).toBe("active");

    // The assigned agent does the return…
    const agent = await as(t, demoAgent._id);
    await agent.mutation(api.partner.advanceStatus, { reservationId: active._id, to: "return_initiated" });
    await agent.mutation(api.partner.advanceStatus, { reservationId: active._id, to: "returned" });
    // …cannot skip a step, and cannot close the booking (which pays everyone).
    await expect(agent.mutation(api.partner.advanceStatus, { reservationId: active._id, to: "completed" })).rejects.toThrow(/STATUS_NOT_ALLOWED_HERE/);
    await expect(agent.mutation(api.partner.advanceStatus, { reservationId: active._id, to: "cancelled" })).rejects.toThrow(/STATUS_NOT_ALLOWED_HERE/);
    expect(await payoutsOf(t, active._id)).toEqual(paidBefore);

    // The back office closes it: payouts are created once, and a second close is not possible.
    const admin = await asDemo(t, "admin");
    await admin.mutation(api.partner.advanceStatus, { reservationId: active._id, to: "completed" });
    const paidAfter = await payoutsOf(t, active._id);
    expect(paidAfter.length).toBeGreaterThan(paidBefore.length);
    expect(new Set(paidAfter.map((p) => p.payeeRole)).size).toBe(paidAfter.length); // one payout per role
    await expect(admin.mutation(api.partner.advanceStatus, { reservationId: active._id, to: "completed" })).rejects.toThrow(/INVALID_STATE_TRANSITION/);
    expect(await payoutsOf(t, active._id)).toEqual(paidAfter);
    // Each step is on the audit trail under whoever took it.
    const steps = (await rows(t, "auditLogs")).filter((a) => a.action === "partner.advance_status" && a.entityId === active._id);
    expect(steps.map((a) => [a.actorUserId, (a.metadata as { to: string }).to])).toEqual([
      [demoAgent._id, "return_initiated"],
      [demoAgent._id, "returned"],
      [(await demoUser(t, "admin"))._id, "completed"],
    ]);
  });
});
