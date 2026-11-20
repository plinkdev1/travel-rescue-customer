/**
 * Phase F — renting-spot host walk-in rental (the "lost phone too" flow).
 */
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { as, asDemo, day, demoUser, seeded } from "./test.setup";

const DAY = 24 * 60 * 60 * 1000;

async function setup() {
  const t = await seeded();
  return { t, hostId: (await demoUser(t, "host"))._id };
}

describe("F — renting-spot hosts", () => {
  test("myHostInfo returns the host's rescue point + bookable tiers", async () => {
    const { t, hostId } = await setup();
    const info = await (await as(t, hostId)).query(api.host.myHostInfo, {});
    expect(info.spot?.type).toBe("host");
    expect(info.tiers.length).toBeGreaterThan(0);
  });

  test("a host rents a kit to a phone-less walk-in; host is the handler + earns the cut", async () => {
    const { t, hostId } = await setup();
    const info = await (await as(t, hostId)).query(api.host.myHostInfo, {});
    const start = day(30);

    const out = await (await as(t, hostId)).mutation(api.host.createWalkInReservation, {
      tierId: info.tiers[1]._id,
      startAt: start,
      endAt: start + 2 * DAY,
      guestName: "Stranded Traveller" });
    expect(out.code).toMatch(/^WALK-/);
    expect(out.totalMinor).toBeGreaterThan(0);

    // Reservation is confirmed, host-collected (cash), host = handler.
    const detail = await (await asDemo(t, "admin")).query(api.admin.getReservation, { reservationId: out.reservationId });
    expect(detail.status).toBe("confirmed");
    expect(detail.payments.some((p: any) => p.type === "rental" && p.status === "succeeded")).toBe(true);

    const r = (await t.run(async (ctx) => ctx.db.get(out.reservationId)))!;
    expect(r.handlerUserId).toBe(hostId);
    // The walk-in guest is a record with no credentials: nobody can sign in to it.
    const guest = (await t.run(async (ctx) => ctx.db.get(r.userId)))!;
    expect(guest).toMatchObject({ isWalkIn: true, authProviders: [], name: "Stranded Traveller" });

    // Settle → the host earns the handler payout (host economics via existing fee engine).
    const adminId = await t.run(async (ctx: any) =>
      (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("admin"))._id,
    );
    await t.run(async (ctx: any) => {
      const res = (await ctx.db.get(out.reservationId))!;
      await ctx.db.patch(out.reservationId, { status: "returned", timeline: [...res.timeline, { status: "returned" as const, at: Date.now() }] });
    });
    const settled = await (await as(t, adminId)).mutation(api.payouts.settle, { reservationId: out.reservationId });
    expect(settled.created.some((c: any) => c.role === "handler")).toBe(true);
    const ledger = await (await as(t, adminId)).query(api.payouts.listForReservation, { reservationId: out.reservationId });
    expect(ledger.some((l: any) => l.role === "handler" && l.payeeName)).toBe(true);
  });

  test("a walk-in rental needs a host with a spot of their own", async () => {
    const { t } = await setup();
    const tiers = await t.query(api.catalogue.listTiers, {});
    const rental = { tierId: tiers[0]._id, startAt: Date.now(), endAt: Date.now() + DAY };
    await expect(t.mutation(api.host.createWalkInReservation, rental)).rejects.toThrow(/UNAUTHENTICATED/);
    await expect((await asDemo(t, "customer")).mutation(api.host.createWalkInReservation, rental)).rejects.toThrow(/FORBIDDEN/);
    // A driver may fulfil orders but owns no spot to rent from.
    await expect((await asDemo(t, "driver")).mutation(api.host.createWalkInReservation, rental)).rejects.toThrow(/NO_HOST_SPOT/);
  });
});
