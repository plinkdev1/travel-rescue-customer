/**
 * TEMPORARY AUDIT FILE — inventory / state machine / custody chain / booking validation.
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
  const agent = (await t.query(api.users.getDemoAgent, {}))!;
  const tiers = await t.query(api.catalogue.listTiers, {});
  const lisbon = res.regions.lisbon as Id<"serviceRegions">;
  const spots = await t.query(api.spots.nearby, { regionId: lisbon });
  const ids = await t.run(async (ctx: any) => {
    const users = await ctx.db.query("users").collect();
    const nodes = await ctx.db.query("nodes").collect();
    const tier0 = tiers[0]._id;
    const sku = (await ctx.db.query("kitSkus").withIndex("by_tier", (q: any) => q.eq("tierId", tier0)).collect())[0];
    return {
      adminId: users.find((u: any) => u.roles.includes("admin"))._id as Id<"users">,
      hostId: users.find((u: any) => u.roles.includes("host"))._id as Id<"users">,
      hubNodeId: nodes.find((n: any) => n.trustTier === "trusted" && n.roles.includes("assembly_hub"))._id as Id<"nodes">,
      dispenseNodeId: nodes.find((n: any) => n.trustTier === "sealed_only" && n.roles.includes("dispense_point"))._id as Id<"nodes">,
      skuId: sku._id as Id<"kitSkus">,
    };
  });
  const avail = (spotId: Id<"spots">, tierId: Id<"tiers">) =>
    t.run(async (ctx: any) => (await ctx.db.get(spotId)).capacity.find((c: any) => c.tierId === tierId)?.available ?? null);
  const getRes = (id: Id<"reservations">) => t.run(async (ctx: any) => ctx.db.get(id));
  const start = Date.now() + 10 * DAY;
  const book = (extra: Record<string, unknown> = {}) =>
    t.mutation(api.reservations.createReservation, {
      userId: customer._id, tierId: tiers[0]._id, startAt: start, endAt: start + 2 * DAY, fulfillmentMode: "spot_pickup", spotId: spots[0]._id, ...extra,
    } as any);
  return { t, res, customer, agent, tiers, spots, avail, getRes, start, book, ...ids };
}

describe("AUDIT inventory / state / custody", () => {
  test("I1: a completed rental returns its unit to the spot's available stock", async () => {
    const { t, agent, tiers, spots, avail, book } = await setup();
    const before = await avail(spots[0]._id, tiers[0]._id);
    const log: number[] = [before];
    for (let i = 0; i < before; i++) {
      const out = await book();
      for (const to of ["active", "return_initiated", "returned", "completed"]) {
        await t.mutation(api.partner.advanceStatus, { actorAgentId: agent._id, reservationId: out.reservationId, to });
      }
      log.push(await avail(spots[0]._id, tiers[0]._id));
    }
    const next = await book().then(() => "accepted").catch((e: any) => String(e).slice(13, 60));
    console.log("I1 available after each completed rental:", JSON.stringify(log), "| next booking:", next);
    expect(await avail(spots[0]._id, tiers[0]._id)).toBe(before);
  });

  test("I2: a host walk-in consumes stock, and cancelling it does not create phantom stock", async () => {
    const { t, adminId, hostId, tiers, avail, start } = await setup();
    const hostSpot = await t.run(async (ctx: any) => (await ctx.db.query("spots").withIndex("by_owner", (q: any) => q.eq("ownerUserId", hostId)).first())._id);
    const a0 = await avail(hostSpot, tiers[0]._id);
    const outs = [];
    for (let i = 0; i < 5; i++) outs.push(await t.mutation(api.host.createWalkInReservation, { actorHostId: hostId, tierId: tiers[0]._id, startAt: start, endAt: start + DAY }));
    const a1 = await avail(hostSpot, tiers[0]._id);
    for (const o of outs) await t.mutation(api.reservations.cancel, { actorUserId: adminId, reservationId: o.reservationId });
    const a2 = await avail(hostSpot, tiers[0]._id);
    console.log("I2 host spot stock: initial", a0, "| after 5 walk-ins", a1, "| after cancelling them", a2);
    expect(a1).toBeLessThan(a0); // walk-ins should have consumed stock (they don't: 5 rentals on 3 units)
    expect(a2).toBe(a0);
  });

  test("I2b: cancelling walk-ins must leave stock where it started", async () => {
    const { t, adminId, hostId, tiers, avail, start } = await setup();
    const hostSpot = await t.run(async (ctx: any) => (await ctx.db.query("spots").withIndex("by_owner", (q: any) => q.eq("ownerUserId", hostId)).first())._id);
    const a0 = await avail(hostSpot, tiers[0]._id);
    for (let i = 0; i < 5; i++) {
      const o = await t.mutation(api.host.createWalkInReservation, { actorHostId: hostId, tierId: tiers[0]._id, startAt: start, endAt: start + DAY });
      await t.mutation(api.reservations.cancel, { actorUserId: adminId, reservationId: o.reservationId });
    }
    console.log("I2b host spot stock: initial", a0, "| after 5 x (walk-in, cancel):", await avail(hostSpot, tiers[0]._id));
    expect(await avail(hostSpot, tiers[0]._id)).toBe(a0);
  });

  test("I3: cancelling after a kit was assigned releases the kit and closes the assembly job", async () => {
    const { t, customer, adminId, hubNodeId, skuId, book } = await setup();
    const out = await book();
    const { jobId, physicalKitId } = await t.mutation(api.fulfilment.enqueueAssembly, { actorUserId: adminId, skuId, hubNodeId, type: "to_order", reservationId: out.reservationId });
    await t.mutation(api.fulfilment.seal, { actorUserId: adminId, jobId, sealNumber: "SEAL-I3" });
    await t.mutation(api.reservations.cancel, { actorUserId: customer._id, reservationId: out.reservationId });
    const { kit, job } = await t.run(async (ctx: any) => ({ kit: await ctx.db.get(physicalKitId), job: await ctx.db.get(jobId) }));
    console.log("I3 after cancel -> kit.state:", kit.state, "| kit.assignedReservationId still set:", kit.assignedReservationId === out.reservationId, "| assembly job status:", job.status);
    expect(kit.assignedReservationId).toBeUndefined();
  });

  test("I4: an identical createReservation retry does not create a second booking / charge", async () => {
    const { t, customer, tiers, spots, avail, book } = await setup();
    const before = await avail(spots[0]._id, tiers[0]._id);
    const a = await book();
    const b = await book(); // same user, tier, spot, dates — e.g. double tap or client retry after a timeout
    const mine = await t.run(async (ctx: any) =>
      (await ctx.db.query("reservations").withIndex("by_user", (q: any) => q.eq("userId", customer._id)).collect()).filter((r: any) => r._id === a.reservationId || r._id === b.reservationId).length,
    );
    console.log("I4 reservations created:", mine, "| distinct ids:", a.reservationId !== b.reservationId, "| stock", before, "->", await avail(spots[0]._id, tiers[0]._id), "| charged twice:", a.totalMinor + b.totalMinor);
    expect(a.reservationId).toBe(b.reservationId);
  });

  test("I5a: endAt before startAt is rejected", async () => {
    const { book, start } = await setup();
    const o = await book({ startAt: start, endAt: start - 5 * DAY }).catch(() => null);
    console.log("I5a result:", JSON.stringify(o && { totalMinor: (o as any).totalMinor }));
    expect(o).toBeNull();
  });

  test("I5b: a start date decades in the past is rejected", async () => {
    const { book } = await setup();
    const o = await book({ startAt: 0, endAt: DAY }).catch(() => null);
    console.log("I5b result:", JSON.stringify(o && { totalMinor: (o as any).totalMinor }));
    expect(o).toBeNull();
  });

  test("I5c: an absurd range / quantity is rejected", async () => {
    const { book, start, tiers } = await setup();
    const o = await book({ tierId: tiers[3]._id, startAt: start, endAt: start + 36500 * DAY, fulfillmentMode: "delivery", spotId: undefined, quantity: 1000 }).catch(() => null);
    console.log("I5c result:", JSON.stringify(o && { totalMinor: (o as any).totalMinor, depositMinor: (o as any).depositMinor, currency: (o as any).currency }));
    expect(o).toBeNull();
  });

  test("I5d: NaN / Infinity dates are rejected", async () => {
    const { book, getRes } = await setup();
    const o: any = await book({ startAt: NaN, endAt: Infinity }).catch((e: any) => ({ rejected: String(e).slice(0, 120) }));
    const r = o.reservationId ? await getRes(o.reservationId) : null;
    console.log("I5d result:", JSON.stringify(o), "| stored:", r && JSON.stringify({ startAt: String(r.startAt), endAt: String(r.endAt), rentalMinor: String(r.rentalMinor), totalMinor: String(r.totalMinor) }));
    expect(o.rejected).toBeTruthy();
  });

  test("I5e: booking an inactive tier / a paused spot / a non-existent user is rejected", async () => {
    const { t, adminId, tiers, spots, book } = await setup();
    await t.mutation(api.catalogueAdmin.setTierActive, { actorUserId: adminId, tierId: tiers[1]._id, active: false });
    await t.run(async (ctx: any) => ctx.db.patch(spots[1]._id, { status: "paused" }));
    const ghost = await t.run(async (ctx: any) => {
      const u = await ctx.db.query("users").first();
      const { _id, _creationTime, ...rest } = u;
      const id = await ctx.db.insert("users", { ...rest, email: undefined, referralCode: "GHOST" });
      await ctx.db.delete(id);
      return id;
    });
    const a = await book({ tierId: tiers[1]._id }).then(() => "accepted").catch(() => "rejected");
    const b = await book({ spotId: spots[1]._id }).then(() => "accepted").catch(() => "rejected");
    const c = await book({ userId: ghost }).then(() => "accepted").catch(() => "rejected");
    console.log("I5e inactive tier:", a, "| paused spot:", b, "| deleted user id:", c);
    expect([a, b, c]).toEqual(["rejected", "rejected", "rejected"]);
  });

  test("I6: a seal mismatch at dispense leaves a custody record (the evidence must survive the block)", async () => {
    const { t, adminId, hubNodeId, dispenseNodeId, skuId, getRes, book } = await setup();
    const out = await book();
    const { jobId, physicalKitId } = await t.mutation(api.fulfilment.enqueueAssembly, { actorUserId: adminId, skuId, hubNodeId, type: "to_order", reservationId: out.reservationId });
    await t.mutation(api.fulfilment.seal, { actorUserId: adminId, jobId, sealNumber: "SEAL-GOOD" });
    await t.mutation(api.fulfilment.stage, { actorUserId: adminId, jobId, dispenseNodeId });
    await t.mutation(api.fulfilment.dispense, { actorUserId: adminId, reservationId: out.reservationId, sealNumberSeen: "SEAL-TAMPERED" }).catch(() => null);
    const events = await t.run(async (ctx: any) =>
      (await ctx.db.query("custodyEvents").withIndex("by_kit", (q: any) => q.eq("physicalKitId", physicalKitId)).collect()).map((e: any) => [e.hop, e.sealIntegrity, e.sealNumberSeen]),
    );
    const r = await getRes(out.reservationId);
    console.log("I6 custody events after a blocked dispense:", JSON.stringify(events), "| reservation flagged?", JSON.stringify({ status: r.status, outboundCustodyOk: r.outboundCustodyOk ?? null }));
    expect(events.some((e: any) => e[1] === "mismatch")).toBe(true);
  });

  test("I6b: a return-seal mismatch at receive blocks / flags instead of flowing on to QC and completion", async () => {
    const { t, customer, adminId, hubNodeId, dispenseNodeId, skuId, getRes, book } = await setup();
    const out = await book();
    const { jobId } = await t.mutation(api.fulfilment.enqueueAssembly, { actorUserId: adminId, skuId, hubNodeId, type: "to_order", reservationId: out.reservationId });
    await t.mutation(api.fulfilment.seal, { actorUserId: adminId, jobId, sealNumber: "S1" });
    await t.mutation(api.fulfilment.stage, { actorUserId: adminId, jobId, dispenseNodeId });
    await t.mutation(api.fulfilment.dispense, { actorUserId: adminId, reservationId: out.reservationId, sealNumberSeen: "S1" });
    await t.mutation(api.fulfilment.openByCustomer, { actorUserId: customer._id, reservationId: out.reservationId });
    const { returnSealNumber } = await t.mutation(api.fulfilment.startReturn, { actorUserId: customer._id, reservationId: out.reservationId });
    // customer submits a DIFFERENT seal number than the one the server issued
    await t.mutation(api.fulfilment.submitReturn, { actorUserId: customer._id, reservationId: out.reservationId, returnSealNumber: "MADE-UP", contentsPhotoId: "p1", sealedBagPhotoId: "p2" });
    const recv = await t.mutation(api.fulfilment.receiveAtNode, { actorUserId: adminId, reservationId: out.reservationId, nodeId: dispenseNodeId, sealNumberSeen: "SOMETHING-ELSE" });
    await t.mutation(api.fulfilment.qcOpen, { actorUserId: adminId, reservationId: out.reservationId, qcNodeId: hubNodeId });
    await t.mutation(api.fulfilment.qcComplete, { actorUserId: adminId, reservationId: out.reservationId, passed: true });
    const r = await getRes(out.reservationId);
    console.log("I6b issued return seal:", returnSealNumber, "| submitted: MADE-UP (accepted) | receive integrity:", recv.integrity, "| final status:", r.status, "| returnCustodyOk:", r.returnCustodyOk);
    expect(r.status).not.toBe("completed");
  });

  test("I7: the legacy partner.advanceStatus must not corrupt a v2 sealed kit (return then dead-ends)", async () => {
    const { t, customer, agent, adminId, hubNodeId, dispenseNodeId, skuId, getRes, book } = await setup();
    const out = await book();
    const { jobId, physicalKitId } = await t.mutation(api.fulfilment.enqueueAssembly, { actorUserId: adminId, skuId, hubNodeId, type: "to_order", reservationId: out.reservationId });
    await t.mutation(api.fulfilment.seal, { actorUserId: adminId, jobId, sealNumber: "S1" });
    await t.mutation(api.fulfilment.stage, { actorUserId: adminId, jobId, dispenseNodeId });
    await t.mutation(api.fulfilment.dispense, { actorUserId: adminId, reservationId: out.reservationId, sealNumberSeen: "S1" });
    // customer has no phone / never taps "I opened it" -> staff use the generic advance button
    await t.mutation(api.partner.advanceStatus, { actorAgentId: agent._id, reservationId: out.reservationId, to: "active" });
    const kitState = await t.run(async (ctx: any) => (await ctx.db.get(physicalKitId)).state);
    const { returnSealNumber } = await t.mutation(api.fulfilment.startReturn, { actorUserId: customer._id, reservationId: out.reservationId });
    const submit = await t.mutation(api.fulfilment.submitReturn, { actorUserId: customer._id, reservationId: out.reservationId, returnSealNumber, contentsPhotoId: "p1", sealedBagPhotoId: "p2" })
      .then(() => "ok").catch((e: any) => `${e?.constructor?.name}: ${String(e?.message ?? e).slice(0, 90)}`);
    const r = await getRes(out.reservationId);
    console.log("I7 kit.state after advanceStatus(active):", kitState, "| submitReturn:", submit, "| reservation stuck in:", r.status);
    expect(submit).toBe("ok");
  });

  test("I8: enqueueAssembly twice for one reservation does not strand a second kit on it", async () => {
    const { t, adminId, hubNodeId, skuId, book } = await setup();
    const out = await book();
    await t.mutation(api.fulfilment.enqueueAssembly, { actorUserId: adminId, skuId, hubNodeId, type: "to_order", reservationId: out.reservationId });
    await t.mutation(api.fulfilment.enqueueAssembly, { actorUserId: adminId, skuId, hubNodeId, type: "to_order", reservationId: out.reservationId }).catch(() => null);
    const kits = await t.run(async (ctx: any) => (await ctx.db.query("physicalKits").withIndex("by_reservation", (q: any) => q.eq("assignedReservationId", out.reservationId)).collect()).length);
    console.log("I8 kits assigned to the single-unit reservation:", kits);
    expect(kits).toBe(1);
  });

  test("I8b: enqueueAssembly rejects a SKU of a different tier than the one paid for, and a cancelled reservation", async () => {
    const { t, customer, adminId, hubNodeId, tiers, getRes, book } = await setup();
    const luxSku = await t.run(async (ctx: any) => (await ctx.db.query("kitSkus").withIndex("by_tier", (q: any) => q.eq("tierId", tiers[3]._id)).first())._id);
    const out = await book(); // Essentials (tier 1) paid
    const a = await t.mutation(api.fulfilment.enqueueAssembly, { actorUserId: adminId, skuId: luxSku, hubNodeId, type: "to_order", reservationId: out.reservationId }).then(() => "accepted").catch(() => "rejected");
    const r = await getRes(out.reservationId);
    const out2 = await book();
    await t.mutation(api.reservations.cancel, { actorUserId: customer._id, reservationId: out2.reservationId });
    const b = await t.mutation(api.fulfilment.enqueueAssembly, { actorUserId: adminId, skuId: luxSku, hubNodeId, type: "to_order", reservationId: out2.reservationId }).then(() => "accepted").catch(() => "rejected");
    console.log("I8b Luxury SKU on an Essentials booking:", a, "(reservation.skuId set:", !!r.skuId, ") | kit assembled for a cancelled booking:", b);
    expect([a, b]).toEqual(["rejected", "rejected"]);
  });

  test("I9: a quantity-3 booking can be fulfilled with three tracked kits", async () => {
    const { t, adminId, hubNodeId, skuId, getRes, book, spots, tiers, avail } = await setup();
    const out = await book({ quantity: 2 });
    const r = await getRes(out.reservationId);
    await t.mutation(api.fulfilment.enqueueAssembly, { actorUserId: adminId, skuId, hubNodeId, type: "to_order", reservationId: out.reservationId });
    await t.mutation(api.fulfilment.enqueueAssembly, { actorUserId: adminId, skuId, hubNodeId, type: "to_order", reservationId: out.reservationId });
    const r2 = await getRes(out.reservationId);
    const kits = await t.run(async (ctx: any) => (await ctx.db.query("physicalKits").withIndex("by_reservation", (q: any) => q.eq("assignedReservationId", out.reservationId)).collect()).map((k: any) => k._id));
    console.log("I9 quantity:", r.quantity, "deposit:", r.depositMinor, "| kits assembled:", kits.length, "| reservation.physicalKitId tracks:", kits.filter((k: any) => k === r2.physicalKitId).length, "kit(s) | stock left:", await avail(spots[0]._id, tiers[0]._id));
    // the reservation document can reference exactly one physical kit
    expect(Array.isArray((r2 as any).physicalKitIds) ? (r2 as any).physicalKitIds.length : 1).toBe(r.quantity);
  });

  test("I10: the reservation never reaches a state the sealed flow cannot leave when QC fails", async () => {
    const { t, adminId, getRes, book } = await setup();
    const out = await book();
    const kitId = await t.run(async (ctx: any) => {
      const r = await ctx.db.get(out.reservationId);
      const kitId = await ctx.db.insert("physicalKits", { tenantId: r.tenantId, tierId: r.tierId, qrCode: "qr_i10", state: "in_qc", assignedReservationId: out.reservationId });
      await ctx.db.patch(out.reservationId, { status: "qc", physicalKitId: kitId, timeline: [...r.timeline, { status: "qc", at: Date.now() }] });
      return kitId;
    });
    await t.mutation(api.fulfilment.qcComplete, { actorUserId: adminId, reservationId: out.reservationId, passed: false });
    const r = await getRes(out.reservationId);
    const state = await t.run(async (ctx: any) => ({
      kit: (await ctx.db.get(kitId)).state,
      serviceJobs: (await ctx.db.query("serviceJobs").withIndex("by_kit", (q: any) => q.eq("physicalKitId", kitId)).collect()).length,
      pays: (await ctx.db.query("payments").withIndex("by_reservation", (q: any) => q.eq("reservationId", out.reservationId)).collect()).map((p: any) => [p.type, p.status]),
      payouts: (await ctx.db.query("payouts").withIndex("by_reservation", (q: any) => q.eq("reservationId", out.reservationId)).collect()).length,
    }));
    // every fulfilment.* mutation that could move it on:
    const exits: string[] = [];
    for (const [name, fn, args] of [
      ["qcComplete(passed)", api.fulfilment.qcComplete, { actorUserId: adminId, reservationId: out.reservationId, passed: true }],
      ["qcOpen", api.fulfilment.qcOpen, { actorUserId: adminId, reservationId: out.reservationId, qcNodeId: (await t.run(async (ctx: any) => (await ctx.db.query("nodes").collect()).find((n: any) => n.roles.includes("qc_hub"))._id)) }],
    ] as any[]) {
      exits.push(`${name}:${await t.mutation(fn, args).then(() => "ok").catch(() => "rejected")}`);
    }
    console.log("I10 after QC fail -> reservation:", r.status, "| kit:", state.kit, "| service jobs created:", state.serviceJobs, "| ledger:", JSON.stringify(state.pays), "| payouts:", state.payouts, "| sealed-flow exits:", exits.join(", "));
    expect(state.serviceJobs).toBeGreaterThan(0);
  });
});
