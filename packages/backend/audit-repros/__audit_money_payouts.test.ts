/**
 * TEMPORARY AUDIT FILE — payouts / settlement / driver + servicer double effects.
 * Each test asserts the CORRECT behaviour; a failure reproduces the bug. Delete after the audit.
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);
const DAY = 24 * 60 * 60 * 1000;

async function setup() {
  const t = convexTest(schema, modules);
  const res = await t.mutation(internal.seed.run, {});
  const customer = (await t.query(api.users.getDemoCustomer, {}))!;
  const driver = (await t.query(api.users.getDemoDriver, {}))!;
  const servicer = (await t.query(api.users.getDemoServicer, {}))!;
  const agent = (await t.query(api.users.getDemoAgent, {}))!;
  const tiers = await t.query(api.catalogue.listTiers, {});
  const lisbon = res.regions.lisbon as Id<"serviceRegions">;
  const spots = await t.query(api.spots.nearby, { regionId: lisbon });
  const ids = await t.run(async (ctx: any) => {
    const users = await ctx.db.query("users").collect();
    return {
      adminId: users.find((u: any) => u.roles.includes("admin"))._id as Id<"users">,
      spotOwnerId: users.find((u: any) => u.roles.includes("spot_owner"))._id as Id<"users">,
      tenantId: users[0].tenantId as Id<"tenants">,
    };
  });
  const payoutsFor = (reservationId: Id<"reservations">) =>
    t.run(async (ctx: any) =>
      (await ctx.db.query("payouts").withIndex("by_reservation", (q: any) => q.eq("reservationId", reservationId)).collect()).map((p: any) => ({
        role: p.payeeRole, amountMinor: p.amountMinor, payee: p.payeeUserId, status: p.status,
      })),
    );
  const getRes = (id: Id<"reservations">) => t.run(async (ctx: any) => ctx.db.get(id));
  const start = Date.now() + 10 * DAY;
  return { t, res, customer, driver, servicer, agent, tiers, spots, lisbon, payoutsFor, getRes, start, ...ids };
}

describe("AUDIT payouts", () => {
  test("P1: servicer.completeJob called 3x pays the servicer once", async () => {
    const { t, servicer, payoutsFor } = await setup();
    const job = (await t.query(api.servicer.queue, { servicerId: servicer._id }))[0];
    const reservationId = await t.run(async (ctx: any) => (await ctx.db.get(job._id)).reservationId);
    await t.mutation(api.servicer.startJob, { actorServicerId: servicer._id, jobId: job._id });
    for (let i = 0; i < 3; i++) {
      await t.mutation(api.servicer.completeJob, { actorServicerId: servicer._id, jobId: job._id, qualityPassed: true, outcome: "laundered_returned" });
    }
    const rows = (await payoutsFor(reservationId)).filter((p: any) => p.role === "servicer");
    console.log("P1 servicer payout rows:", JSON.stringify(rows.map((r: any) => r.amountMinor)));
    expect(rows.length).toBe(1);
  });

  test("P2: driver double-tap on completeLeg pays one leg and leaves the rental active", async () => {
    const { t, driver, payoutsFor, getRes } = await setup();
    const legs = await t.query(api.driver.legQueue, { driverId: driver._id });
    const leg = legs.find((l: any) => l.legType === "delivery" && l.status === "confirmed")!;
    await t.mutation(api.driver.acceptLeg, { actorDriverId: driver._id, reservationId: leg._id });
    await t.mutation(api.driver.completeLeg, { actorDriverId: driver._id, reservationId: leg._id });
    // second tap / client retry of the same button
    const second = await t.mutation(api.driver.completeLeg, { actorDriverId: driver._id, reservationId: leg._id }).catch((e: any) => ({ rejected: String(e).slice(0, 80) }));
    const rows = await payoutsFor(leg._id);
    const r = await getRes(leg._id);
    console.log("P2 second call:", JSON.stringify(second), "payouts:", JSON.stringify(rows.map((p: any) => [p.role, p.amountMinor])), "status:", r.status);
    expect(r.status).toBe("active");
    expect(rows.length).toBe(1);
  });

  test("P3: a driver cannot complete (and be paid for) a spot_pickup reservation that has no delivery leg", async () => {
    const { t, customer, driver, tiers, spots, payoutsFor, getRes, start } = await setup();
    const out = await t.mutation(api.reservations.createReservation, {
      userId: customer._id, tierId: tiers[0]._id, startAt: start, endAt: start + 2 * DAY, fulfillmentMode: "spot_pickup", spotId: spots[0]._id,
    });
    const result = await t.mutation(api.driver.completeLeg, { actorDriverId: driver._id, reservationId: out.reservationId }).catch((e: any) => ({ rejected: String(e).slice(0, 80) }));
    const rows = await payoutsFor(out.reservationId);
    const r = await getRes(out.reservationId);
    console.log("P3 result:", JSON.stringify(result), "payouts:", JSON.stringify(rows.map((p: any) => [p.role, p.amountMinor])), "status:", r.status, "rentalMinor:", r.rentalMinor);
    expect(rows.length).toBe(0);
    expect(r.status).toBe("confirmed");
  });

  test("P4: a second driver cannot take over and get paid for a leg another driver accepted", async () => {
    const { t, driver, tenantId, payoutsFor, getRes } = await setup();
    const driverB = await t.run(async (ctx: any) =>
      ctx.db.insert("users", {
        tenantId, roles: ["driver"], name: "Driver B", emailVerified: true, phoneVerified: true, authProviders: ["password"],
        locale: "en", marketingOptIn: false, referralCode: "DRV-B", walletCreditMinor: 0, pushTokens: [], createdAt: Date.now(),
        providerProfile: { type: "driver", capabilities: [], ratingAvg: 5, ratingCount: 0, status: "pending" },
      }),
    );
    const legs = await t.query(api.driver.legQueue, { driverId: driver._id });
    const leg = legs.find((l: any) => l.legType === "delivery" && l.status === "confirmed")!;
    await t.mutation(api.driver.acceptLeg, { actorDriverId: driver._id, reservationId: leg._id }); // A accepts
    const hijack = await t.mutation(api.driver.acceptLeg, { actorDriverId: driverB, reservationId: leg._id }).catch((e: any) => ({ rejected: String(e).slice(0, 80) }));
    const done = await t.mutation(api.driver.completeLeg, { actorDriverId: driverB, reservationId: leg._id }).catch((e: any) => ({ rejected: String(e).slice(0, 80) }));
    const r = await getRes(leg._id);
    const rows = await payoutsFor(leg._id);
    console.log("P4 hijack:", JSON.stringify(hijack), "complete:", JSON.stringify(done), "deliveryDriverId is A:", r.deliveryDriverId === driver._id, "paid to B:", rows.some((p: any) => p.payee === driverB));
    expect(r.deliveryDriverId).toBe(driver._id);
    expect(rows.some((p: any) => p.payee === driverB)).toBe(false);
  });

  test("P5: provider payouts for a reservation never exceed its rental (fee config is unvalidated)", async () => {
    const { t, customer, adminId, tiers, payoutsFor, getRes, start, res } = await setup();
    await t.mutation(api.admin.setFeeConfig, {
      actorUserId: adminId,
      config: {
        platformCommissionBps: 2000,
        handlerFee: { kind: "bps", value: 9000 },
        returnerFee: { kind: "bps", value: 9000 },
        deliveryFee: { kind: "fixed", value: 400 },
        pickupFee: { kind: "fixed", value: 400 },
        storageFeePerDay: { kind: "fixed", value: 100 },
        servicerFee: { kind: "bps", value: 1200 },
        brandShareBps: 500,
      },
    });
    const owned = await t.run(async (ctx: any) => {
      const all = (await ctx.db.query("spots").collect()).filter((s: any) => s.ownerUserId);
      return { a: all.find((s: any) => s.serviceRegionId === res.regions.lisbon)._id, b: all.find((s: any) => s.serviceRegionId === res.regions.london)._id };
    });
    const out = await t.mutation(api.reservations.createReservation, {
      userId: customer._id, tierId: tiers[0]._id, startAt: start, endAt: start + 2 * DAY, fulfillmentMode: "spot_pickup", spotId: owned.a, returnSpotId: owned.b,
    });
    await t.run(async (ctx: any) => {
      const r = await ctx.db.get(out.reservationId);
      await ctx.db.patch(out.reservationId, { status: "returned", timeline: [...r.timeline, { status: "returned", at: Date.now() }] });
    });
    await t.mutation(api.payouts.settle, { actorUserId: adminId, reservationId: out.reservationId });
    const r = await getRes(out.reservationId);
    const total = (await payoutsFor(out.reservationId)).reduce((s: number, p: any) => s + p.amountMinor, 0);
    console.log("P5 rentalMinor:", r.rentalMinor, "customer paid totalMinor:", r.totalMinor, "sum of payouts:", total);
    expect(total).toBeLessThanOrEqual(r.rentalMinor);
  });

  test("P6: payouts are not larger than what the customer actually paid (100% discount / credit)", async () => {
    const { t, customer, adminId, tiers, payoutsFor, getRes, start, res } = await setup();
    const owned = await t.run(async (ctx: any) => {
      const tenant = await ctx.db.query("tenants").first();
      await ctx.db.insert("discountCodes", { tenantId: tenant._id, code: "FREE100", kind: "percent", value: 100, redeemedCount: 0, active: true });
      const all = (await ctx.db.query("spots").collect()).filter((s: any) => s.ownerUserId);
      return { a: all.find((s: any) => s.serviceRegionId === res.regions.lisbon)._id, b: all.find((s: any) => s.serviceRegionId === res.regions.london)._id };
    });
    const out = await t.mutation(api.reservations.createReservation, {
      userId: customer._id, tierId: tiers[2]._id, startAt: start, endAt: start + 4 * DAY, fulfillmentMode: "spot_pickup", spotId: owned.a, returnSpotId: owned.b, discountCode: "FREE100",
    });
    await t.run(async (ctx: any) => {
      const r = await ctx.db.get(out.reservationId);
      await ctx.db.patch(out.reservationId, { status: "returned", timeline: [...r.timeline, { status: "returned", at: Date.now() }] });
    });
    await t.mutation(api.payouts.settle, { actorUserId: adminId, reservationId: out.reservationId });
    const r = await getRes(out.reservationId);
    const total = (await payoutsFor(out.reservationId)).reduce((s: number, p: any) => s + p.amountMinor, 0);
    console.log("P6 rentalMinor(gross):", r.rentalMinor, "discountMinor:", r.discountMinor, "customer paid:", r.totalMinor, "sum of payouts:", total);
    expect(total).toBeLessThanOrEqual(r.totalMinor);
  });

  test("P7: the handler (payee) cannot push a never-collected booking to `completed` and trigger their own payout", async () => {
    const { t, customer, spotOwnerId, tiers, payoutsFor, getRes, start, res } = await setup();
    const ownedSpot = await t.run(async (ctx: any) =>
      (await ctx.db.query("spots").collect()).find((s: any) => s.ownerUserId === spotOwnerId && s.serviceRegionId === res.regions.lisbon)._id,
    );
    const out = await t.mutation(api.reservations.createReservation, {
      userId: customer._id, tierId: tiers[3]._id, startAt: start, endAt: start + 7 * DAY, fulfillmentMode: "spot_pickup", spotId: ownedSpot,
    });
    const steps: string[] = [];
    for (const to of ["active", "return_initiated", "returned", "completed"]) {
      const o = await t.mutation(api.partner.advanceStatus, { actorAgentId: spotOwnerId, reservationId: out.reservationId, to }).catch((e: any) => ({ rejected: true }));
      steps.push(`${to}:${(o as any).rejected ? "rejected" : "ok"}`);
    }
    const r = await getRes(out.reservationId);
    const rows = await payoutsFor(out.reservationId);
    const custody = await t.run(async (ctx: any) => (await ctx.db.query("custodyEvents").withIndex("by_reservation", (q: any) => q.eq("reservationId", out.reservationId)).collect()).length);
    console.log("P7 steps:", steps.join(" "), "final status:", r.status, "start is in the future:", r.startAt > Date.now(), "kit:", r.physicalKitId ?? null, "custody events:", custody,
      "payouts to self:", JSON.stringify(rows.filter((p: any) => p.payee === spotOwnerId).map((p: any) => [p.role, p.amountMinor])));
    expect(rows.filter((p: any) => p.payee === spotOwnerId).length).toBe(0);
  });

  test("P8: payouts.settle refuses while the reservation is `disputed`", async () => {
    const { t, customer, adminId, tiers, payoutsFor, start, res } = await setup();
    const owned = await t.run(async (ctx: any) => (await ctx.db.query("spots").collect()).find((s: any) => s.ownerUserId && s.serviceRegionId === res.regions.lisbon)._id);
    const out = await t.mutation(api.reservations.createReservation, {
      userId: customer._id, tierId: tiers[0]._id, startAt: start, endAt: start + 2 * DAY, fulfillmentMode: "spot_pickup", spotId: owned,
    });
    await t.run(async (ctx: any) => {
      const r = await ctx.db.get(out.reservationId);
      await ctx.db.patch(out.reservationId, { status: "disputed", timeline: [...r.timeline, { status: "disputed", at: Date.now() }] });
    });
    const o = await t.mutation(api.payouts.settle, { actorUserId: adminId, reservationId: out.reservationId }).catch((e: any) => ({ rejected: true }));
    const rows = await payoutsFor(out.reservationId);
    console.log("P8 settle while disputed:", JSON.stringify(o), "payout rows:", rows.length, "statuses:", JSON.stringify(rows.map((p: any) => p.status)));
    expect(rows.length).toBe(0);
  });

  test("P9: a cash walk-in does not generate a platform->host payout on top of the cash the host already holds", async () => {
    const { t, adminId, tiers, payoutsFor, getRes, start } = await setup();
    const hostId = await t.run(async (ctx: any) => (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("host"))._id);
    const out = await t.mutation(api.host.createWalkInReservation, { actorHostId: hostId, tierId: tiers[1]._id, startAt: start, endAt: start + 2 * DAY });
    await t.run(async (ctx: any) => {
      const r = await ctx.db.get(out.reservationId);
      await ctx.db.patch(out.reservationId, { status: "returned", timeline: [...r.timeline, { status: "returned", at: Date.now() }] });
    });
    await t.mutation(api.payouts.settle, { actorUserId: adminId, reservationId: out.reservationId });
    const r = await getRes(out.reservationId);
    const rows = await payoutsFor(out.reservationId);
    const toHost = rows.filter((p: any) => p.payee === hostId).reduce((s: number, p: any) => s + p.amountMinor, 0);
    const pays = await t.run(async (ctx: any) => (await ctx.db.query("payments").withIndex("by_reservation", (q: any) => q.eq("reservationId", out.reservationId)).collect()).map((p: any) => [p.type, p.provider, p.amountMinor]));
    console.log("P9 cash collected by host:", r.totalMinor, "ledger:", JSON.stringify(pays), "platform payout rows to host:", JSON.stringify(rows.map((p: any) => [p.role, p.amountMinor, p.status])), "=> host ends with", r.totalMinor + toHost, "of a", r.totalMinor, "sale");
    expect(toHost).toBe(0);
  });
});
