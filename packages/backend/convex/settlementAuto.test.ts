/**
 * Settlement automation — completing a reservation auto-generates the multi-party
 * payouts via the fee engine (no explicit Admin "settle" needed), idempotently.
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);
const DAY = 24 * 60 * 60 * 1000;

describe("settlement automation", () => {
  test("completing a reservation auto-settles handler + returner (idempotent)", async () => {
    const t = convexTest(schema, modules);
    const res = await t.mutation(internal.seed.run, {});
    const customer = (await t.query(api.users.getDemoCustomer, {}))!;
    const tiers = await t.query(api.catalogue.listTiers, {});
    const start = Date.UTC(2026, 6, 10);

    // Owned handler (Lisbon) + return (London) spots so settlement resolves payees.
    const owned = await t.run(async (ctx: any) => {
      const all = (await ctx.db.query("spots").collect()).filter((s: any) => s.ownerUserId);
      const lis = all.find((s: any) => s.serviceRegionId === res.regions.lisbon)!;
      const lon = all.find((s: any) => s.serviceRegionId === res.regions.london)!;
      return { handlerSpotId: lis._id, returnSpotId: lon._id };
    });

    const out = await t.mutation(api.reservations.createReservation, {
      userId: customer._id,
      tierId: tiers[2]._id,
      startAt: start,
      endAt: start + 4 * DAY,
      fulfillmentMode: "spot_pickup",
      spotId: owned.handlerSpotId,
      returnRegionId: res.regions.london as Id<"serviceRegions">,
      returnSpotId: owned.returnSpotId,
    });

    // Bring it to the QC stage with a physical kit (the live partner flow does this).
    const staffId = await t.run(async (ctx: any) => {
      const r = (await ctx.db.get(out.reservationId))!;
      const kitId = await ctx.db.insert("physicalKits", {
        tenantId: r.tenantId,
        tierId: r.tierId,
        qrCode: "qr_settle_test",
        state: "in_qc",
        assignedReservationId: out.reservationId,
      });
      await ctx.db.patch(out.reservationId, {
        status: "qc",
        physicalKitId: kitId,
        timeline: [...r.timeline, { status: "qc" as const, at: Date.now() }],
      });
      return (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("admin"))._id;
    });

    // No payouts before completion.
    expect((await t.query(api.payouts.listForReservation, { reservationId: out.reservationId })).length).toBe(0);

    // Completing via QC auto-settles — note: NO payouts.settle call.
    await t.mutation(api.fulfilment.qcComplete, { actorUserId: staffId, reservationId: out.reservationId, passed: true });

    const ledger = await t.query(api.payouts.listForReservation, { reservationId: out.reservationId });
    const roles = ledger.map((l: any) => l.role).sort();
    expect(roles).toContain("handler");
    expect(roles).toContain("returner");
    expect(ledger.length).toBeGreaterThanOrEqual(2);
    expect(ledger.every((l: any) => l.status === "paid")).toBe(true);

    // Idempotent: a manual settle afterwards creates nothing new.
    const count = ledger.length;
    const again = await t.mutation(api.payouts.settle, { actorUserId: staffId, reservationId: out.reservationId });
    expect(again.created.length).toBe(0);
    expect((await t.query(api.payouts.listForReservation, { reservationId: out.reservationId })).length).toBe(count);
  });
});
