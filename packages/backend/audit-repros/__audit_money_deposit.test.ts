/**
 * TEMPORARY AUDIT FILE — deposit lifecycle / refunds / provider routing / cancellation maths.
 * Each test asserts the CORRECT behaviour; a failure reproduces the bug. Delete after the audit.
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

async function setup() {
  const t = convexTest(schema, modules);
  const res = await t.mutation(internal.seed.run, {});
  const customer = (await t.query(api.users.getDemoCustomer, {}))!;
  const agent = (await t.query(api.users.getDemoAgent, {}))!;
  const tiers = await t.query(api.catalogue.listTiers, {});
  const lisbon = res.regions.lisbon as Id<"serviceRegions">;
  const spots = await t.query(api.spots.nearby, { regionId: lisbon });
  const adminId = await t.run(async (ctx: any) => (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("admin"))._id as Id<"users">);
  const ledger = (reservationId: Id<"reservations">) =>
    t.run(async (ctx: any) =>
      (await ctx.db.query("payments").withIndex("by_reservation", (q: any) => q.eq("reservationId", reservationId)).collect()).map((p: any) => ({
        type: p.type, provider: p.provider, amountMinor: p.amountMinor, status: p.status, ref: p.providerRef,
      })),
    );
  const getRes = (id: Id<"reservations">) => t.run(async (ctx: any) => ctx.db.get(id));
  const start = Date.now() + 10 * DAY;
  const book = (extra: Record<string, unknown> = {}) =>
    t.mutation(api.reservations.createReservation, {
      userId: customer._id, tierId: tiers[0]._id, startAt: start, endAt: start + 2 * DAY, fulfillmentMode: "spot_pickup", spotId: spots[0]._id, ...extra,
    } as any);
  return { t, res, customer, agent, tiers, spots, adminId, ledger, getRes, start, book };
}

describe("AUDIT deposit / refund / provider", () => {
  test("D1: a reservation completed through QC has its deposit hold released", async () => {
    const { t, adminId, ledger, getRes, book } = await setup();
    const out = await book();
    await t.run(async (ctx: any) => {
      const r = await ctx.db.get(out.reservationId);
      const kitId = await ctx.db.insert("physicalKits", { tenantId: r.tenantId, tierId: r.tierId, qrCode: "qr_d1", state: "in_qc", assignedReservationId: out.reservationId });
      await ctx.db.patch(out.reservationId, { status: "qc", physicalKitId: kitId, timeline: [...r.timeline, { status: "qc", at: Date.now() }] });
    });
    await t.mutation(api.fulfilment.qcComplete, { actorUserId: adminId, reservationId: out.reservationId, passed: true });
    const r = await getRes(out.reservationId);
    const lc = await t.query(api.payments.lifecycle, { reservationId: out.reservationId });
    console.log("D1 status:", r.status, "| last timeline note:", r.timeline[r.timeline.length - 1].note, "| depositState:", lc.depositState, "| ledger:", JSON.stringify((await ledger(out.reservationId)).map((p: any) => [p.type, p.amountMinor, p.status])));
    expect(lc.depositState).toBe("released");
  });

  test("D2: total refunds on a reservation never exceed what was charged", async () => {
    const { t, customer, adminId, ledger, book } = await setup();
    const out = await book();
    await t.mutation(api.admin.refundReservation, { actorUserId: adminId, reservationId: out.reservationId });
    await t.mutation(api.admin.refundReservation, { actorUserId: adminId, reservationId: out.reservationId });
    await t.mutation(api.admin.refundReservation, { actorUserId: adminId, reservationId: out.reservationId, amountMinor: 999_999 });
    await t.mutation(api.reservations.cancel, { actorUserId: customer._id, reservationId: out.reservationId });
    const rows = await ledger(out.reservationId);
    const charged = rows.filter((p: any) => p.type === "rental").reduce((s: number, p: any) => s + p.amountMinor, 0);
    const refunded = rows.filter((p: any) => p.type === "refund").reduce((s: number, p: any) => s + p.amountMinor, 0);
    console.log("D2 charged:", charged, "refunded:", refunded, "refund rows:", JSON.stringify(rows.filter((p: any) => p.type === "refund").map((p: any) => p.amountMinor)));
    expect(refunded).toBeLessThanOrEqual(charged);
  });

  test("D2b: admin.refundReservation rejects a negative amount", async () => {
    const { t, adminId, book } = await setup();
    const out = await book();
    await expect(t.mutation(api.admin.refundReservation, { actorUserId: adminId, reservationId: out.reservationId, amountMinor: -5000 })).rejects.toThrow();
  });

  test("D3: after the tenant switches provider, a refund still goes to the provider that took the charge", async () => {
    const { t, customer, adminId, ledger, book } = await setup();
    const out = await book();
    await t.mutation(api.admin.setPaymentProvider, { actorUserId: adminId, provider: "stripe" });
    await t.mutation(api.reservations.cancel, { actorUserId: customer._id, reservationId: out.reservationId });
    const rows = await ledger(out.reservationId);
    const charge = rows.find((p: any) => p.type === "rental");
    const refund = rows.find((p: any) => p.type === "refund");
    const release = rows.find((p: any) => p.type === "deposit_release");
    console.log("D3 charge:", charge.provider, charge.ref, "| refund:", refund.provider, refund.ref, "| release:", release.provider, release.ref);
    expect(refund.provider).toBe(charge.provider);
  });

  test("D4: cancelling a host cash walk-in does not refund through the card provider", async () => {
    const { t, adminId, tiers, ledger, start } = await setup();
    const hostId = await t.run(async (ctx: any) => (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("host"))._id);
    const out = await t.mutation(api.host.createWalkInReservation, { actorHostId: hostId, tierId: tiers[0]._id, startAt: start, endAt: start + 2 * DAY });
    const byHost = await t.mutation(api.reservations.cancel, { actorUserId: hostId, reservationId: out.reservationId }).catch((e: any) => ({ rejected: String(e).slice(13, 90) }));
    await t.mutation(api.reservations.cancel, { actorUserId: adminId, reservationId: out.reservationId });
    const rows = await ledger(out.reservationId);
    console.log("D4 host cancelling own walk-in:", JSON.stringify(byHost), "| ledger after admin cancel:", JSON.stringify(rows.map((p: any) => [p.type, p.provider, p.amountMinor, p.ref])));
    expect(rows.find((p: any) => p.type === "refund").provider).toBe("cash");
  });

  test("D5: captureDeposit rejects a negative amount", async () => {
    const { t, adminId, ledger, book } = await setup();
    const out = await book();
    const o = await t.mutation(api.payments.captureDeposit, { actorUserId: adminId, reservationId: out.reservationId, amountMinor: -100 }).catch(() => ({ rejected: true }));
    console.log("D5 result:", JSON.stringify(o), "ledger:", JSON.stringify((await ledger(out.reservationId)).map((p: any) => [p.type, p.amountMinor, p.status])));
    expect((o as any).rejected).toBe(true);
  });

  test("D5b: a partial capture releases (or at least records) the remainder of the hold", async () => {
    const { t, adminId, ledger, getRes, book } = await setup();
    const out = await book();
    await t.mutation(api.payments.captureDeposit, { actorUserId: adminId, reservationId: out.reservationId, amountMinor: 1000 });
    const r = await getRes(out.reservationId);
    const again = await t.mutation(api.admin.releaseDeposit, { actorUserId: adminId, reservationId: out.reservationId }).catch((e: any) => ({ rejected: String(e).slice(13, 60) }));
    const rows = await ledger(out.reservationId);
    const captured = rows.filter((p: any) => p.type === "deposit_capture").reduce((s: number, p: any) => s + p.amountMinor, 0);
    const released = rows.filter((p: any) => p.type === "deposit_release").reduce((s: number, p: any) => s + p.amountMinor, 0);
    console.log("D5b deposit:", r.depositMinor, "captured:", captured, "released:", released, "release attempt:", JSON.stringify(again));
    expect(captured + released).toBe(r.depositMinor);
  });

  test("D6: an agent moving a booking to `cancelled` refunds the customer + releases the deposit + frees stock", async () => {
    const { t, customer, agent, spots, tiers, ledger, getRes, book } = await setup();
    const avail = () => t.run(async (ctx: any) => (await ctx.db.get(spots[0]._id)).capacity.find((c: any) => c.tierId === tiers[0]._id).available);
    const before = await avail();
    const out = await book();
    await t.mutation(api.partner.advanceStatus, { actorAgentId: agent._id, reservationId: out.reservationId, to: "cancelled" });
    const r = await getRes(out.reservationId);
    const rows = await ledger(out.reservationId);
    const retry = await t.mutation(api.reservations.cancel, { actorUserId: customer._id, reservationId: out.reservationId }).catch((e: any) => ({ rejected: String(e).slice(13, 75) }));
    console.log("D6 status:", r.status, "| ledger:", JSON.stringify(rows.map((p: any) => [p.type, p.amountMinor, p.status])), "| stock before/after:", before, await avail(), "| customer cancel afterwards:", JSON.stringify(retry));
    expect(rows.some((p: any) => p.type === "refund")).toBe(true);
  });

  test("D6b: admin.overrideStatus -> cancelled has the same money effects as reservations.cancel", async () => {
    const { t, adminId, ledger, book } = await setup();
    const out = await book();
    await t.mutation(api.admin.overrideStatus, { actorUserId: adminId, reservationId: out.reservationId, to: "cancelled" });
    const rows = await ledger(out.reservationId);
    console.log("D6b ledger:", JSON.stringify(rows.map((p: any) => [p.type, p.amountMinor, p.status])));
    expect(rows.some((p: any) => p.type === "refund")).toBe(true);
  });

  test("D6c: admin.overrideStatus -> completed settles the parties like every other completion path", async () => {
    const { t, adminId, book, res } = await setup();
    const owned = await t.run(async (ctx: any) => (await ctx.db.query("spots").collect()).find((s: any) => s.ownerUserId && s.serviceRegionId === res.regions.lisbon)._id);
    const out = await book({ spotId: owned });
    await t.run(async (ctx: any) => {
      const r = await ctx.db.get(out.reservationId);
      await ctx.db.patch(out.reservationId, { status: "returned", timeline: [...r.timeline, { status: "returned", at: Date.now() }] });
    });
    await t.mutation(api.admin.overrideStatus, { actorUserId: adminId, reservationId: out.reservationId, to: "completed" });
    const payouts = await t.query(api.payouts.listForReservation, { reservationId: out.reservationId });
    console.log("D6c payouts after admin override to completed:", payouts.length);
    expect(payouts.length).toBeGreaterThan(0);
  });

  test("D7: with a LIVE key configured, a mutation cannot claim the charge already succeeded", async () => {
    const { t, adminId, ledger, getRes, book } = await setup();
    await t.mutation(api.admin.setIntegration, { actorUserId: adminId, service: "lemonsqueezy", secret: "sk_live_not_a_real_key", mode: "live", enabled: true });
    const out = await book();
    const r = await getRes(out.reservationId);
    const rows = await ledger(out.reservationId);
    console.log("D7 mode:", out.mode, "| status:", r.status, "| timeline:", r.timeline[1].note, "| ledger:", JSON.stringify(rows.map((p: any) => [p.type, p.status, p.ref])));
    // No action / scheduler exists in the codebase, so no provider API call can have happened.
    expect(rows.find((p: any) => p.type === "rental").status).toBe("pending");
  });

  test("D8: cancellation settles at the price frozen at booking, not the tier's current price", async () => {
    const { t, customer, adminId, tiers, getRes, book } = await setup();
    const now = Date.now();
    const out = await book({ startAt: now - 36 * HOUR, endAt: now + 60 * HOUR }); // 4 billable days, 2 elapsed
    const r = await getRes(out.reservationId);
    await t.mutation(api.catalogueAdmin.updateTier, { actorUserId: adminId, tierId: tiers[0]._id, patch: { dailyPriceMinor: 100 } });
    const c = await t.mutation(api.reservations.cancel, { actorUserId: customer._id, reservationId: out.reservationId });
    const perDayAtBooking = r.rentalMinor / 4;
    console.log("D8 rentalMinor:", r.rentalMinor, "paid:", r.totalMinor, "| chargeable days:", c.chargeableDays, "/", c.fullDays, "| retained:", c.retainedChargeMinor, "| refunded:", c.cashRefundMinor, "| expected retained:", 2 * perDayAtBooking);
    expect(c.retainedChargeMinor).toBe(2 * perDayAtBooking);
  });

  test("D8b: a tier price RISE after booking does not increase what a cancelling customer is charged", async () => {
    const { t, customer, adminId, tiers, getRes, book } = await setup();
    const now = Date.now();
    const out = await book({ startAt: now - 36 * HOUR, endAt: now + 60 * HOUR });
    const r = await getRes(out.reservationId);
    await t.mutation(api.catalogueAdmin.updateTier, { actorUserId: adminId, tierId: tiers[0]._id, patch: { dailyPriceMinor: 99_999 } });
    const c = await t.mutation(api.reservations.cancel, { actorUserId: customer._id, reservationId: out.reservationId });
    console.log("D8b rentalMinor:", r.rentalMinor, "| chargeable days:", c.chargeableDays, "/", c.fullDays, "| retained:", c.retainedChargeMinor, "| refunded:", c.cashRefundMinor);
    expect(c.retainedChargeMinor).toBe((r.rentalMinor / 4) * 2);
  });

  test("D9: a same-day booking cancelled seconds later, kit never handed over, is refunded", async () => {
    const { t, customer, getRes, book } = await setup();
    const d = new Date();
    d.setHours(0, 0, 0, 0); // the customer app sends device-local midnight of the chosen day (apps/customer/app/book.tsx startOfDay)
    const startAt = d.getTime() - (Date.now() - d.getTime() < 1000 ? DAY : 0); // guard: test running exactly at midnight
    const out = await book({ startAt, endAt: startAt + DAY });
    const c = await t.mutation(api.reservations.cancel, { actorUserId: customer._id, reservationId: out.reservationId });
    const r = await getRes(out.reservationId);
    console.log("D9 paid:", out.totalMinor, "| status history:", r.timeline.map((x: any) => x.status).join(">"), "| chargeable days:", c.chargeableDays, "/", c.fullDays, "| refunded:", c.cashRefundMinor, "| kit:", r.physicalKitId ?? null);
    expect(c.cashRefundMinor).toBe(out.totalMinor);
  });

  test("D10: reservations.cancel marks the original hold row released (so 'deposits held' is right)", async () => {
    const { t, customer, book } = await setup();
    const before = (await t.query(api.admin.overview, {})).depositsHeldByCurrency.find((d: any) => d.currency === "EUR")?.amountMinor ?? 0;
    const out = await book();
    await t.mutation(api.reservations.cancel, { actorUserId: customer._id, reservationId: out.reservationId });
    const after = (await t.query(api.admin.overview, {})).depositsHeldByCurrency.find((d: any) => d.currency === "EUR")?.amountMinor ?? 0;
    console.log("D10 deposits held before booking:", before, "after book+cancel:", after, "deposit of the cancelled booking:", out.depositMinor);
    expect(after).toBe(before);
  });

  test("D11: admin revenue is net of refunds", async () => {
    const { t, customer, book } = await setup();
    const rev = async () => (await t.query(api.admin.overview, {})).revenueByCurrency.find((d: any) => d.currency === "EUR")?.amountMinor ?? 0;
    const before = await rev();
    const out = await book();
    const c = await t.mutation(api.reservations.cancel, { actorUserId: customer._id, reservationId: out.reservationId });
    console.log("D11 revenue before:", before, "after book+full-refund cancel:", await rev(), "refunded:", c.cashRefundMinor);
    expect(await rev()).toBe(before);
  });
});
