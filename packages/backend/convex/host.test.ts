/**
 * Phase F — renting-spot host walk-in rental (the "lost phone too" flow).
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);
const DAY = 24 * 60 * 60 * 1000;

async function seeded() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.run, {});
  const hostId = await t.run(async (ctx: any) =>
    (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("host"))._id,
  );
  return { t, hostId };
}

describe("F — renting-spot hosts", () => {
  test("myHostInfo returns the host's rescue point + bookable tiers", async () => {
    const { t, hostId } = await seeded();
    const info = await t.query(api.host.myHostInfo, { hostId });
    expect(info.spot?.type).toBe("host");
    expect(info.tiers.length).toBeGreaterThan(0);
  });

  test("a host rents a kit to a phone-less walk-in; host is the handler + earns the cut", async () => {
    const { t, hostId } = await seeded();
    const info = await t.query(api.host.myHostInfo, { hostId });
    const start = Date.UTC(2026, 7, 5);

    const out = await t.mutation(api.host.createWalkInReservation, {
      actorHostId: hostId,
      tierId: info.tiers[1]._id,
      startAt: start,
      endAt: start + 2 * DAY,
      guestName: "Stranded Traveller",
    });
    expect(out.code).toMatch(/^WALK-/);
    expect(out.totalMinor).toBeGreaterThan(0);

    // Reservation is confirmed, host-collected (cash), host = handler.
    const detail = await t.query(api.admin.getReservation, { reservationId: out.reservationId });
    expect(detail.status).toBe("confirmed");
    expect(detail.payments.some((p: any) => p.type === "rental" && p.status === "succeeded")).toBe(true);

    const r = (await t.run(async (ctx: any) => ctx.db.get(out.reservationId)))!;
    expect(r.handlerUserId).toBe(hostId);

    // Settle → the host earns the handler payout (host economics via existing fee engine).
    const adminId = await t.run(async (ctx: any) =>
      (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("admin"))._id,
    );
    await t.run(async (ctx: any) => {
      const res = (await ctx.db.get(out.reservationId))!;
      await ctx.db.patch(out.reservationId, { status: "returned", timeline: [...res.timeline, { status: "returned" as const, at: Date.now() }] });
    });
    const settled = await t.mutation(api.payouts.settle, { actorUserId: adminId, reservationId: out.reservationId });
    expect(settled.created.some((c: any) => c.role === "handler")).toBe(true);
    const ledger = await t.query(api.payouts.listForReservation, { reservationId: out.reservationId });
    expect(ledger.some((l: any) => l.role === "handler" && l.payeeName)).toBe(true);
  });

  test("a non-host cannot create a walk-in rental", async () => {
    const { t } = await seeded();
    const customerId = (await t.query(api.users.getDemoCustomer, {}))!._id;
    const tiers = await t.query(api.catalogue.listTiers, {});
    await expect(
      t.mutation(api.host.createWalkInReservation, {
        actorHostId: customerId,
        tierId: tiers[0]._id,
        startAt: Date.now(),
        endAt: Date.now() + DAY,
      }),
    ).rejects.toThrow();
  });
});
