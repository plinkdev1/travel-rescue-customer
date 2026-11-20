/**
 * TEMPORARY security-audit reproduction (deleted before the audit finishes).
 *
 * "What is still wrong AFTER a real identity provider is plugged in": in every test
 * here the caller passes ITS OWN user id as the actor (i.e. assume identity is
 * authentic). The holes are missing tenant / ownership / assignment / state checks.
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);
const DAY = 86_400_000;
const rows = (t: any, table: string) => t.run(async (ctx: any) => ctx.db.query(table).collect());

/** Tenant A = the seeded "rebound" tenant. Tenant B = an unrelated white-label tenant with its own staff. */
async function twoTenants() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.run, {});
  const B = await t.run(async (ctx: any) => {
    const a = await ctx.db.query("tenants").first();
    const { _id, _creationTime, ...rest } = a;
    const tenantId = await ctx.db.insert("tenants", { ...rest, name: "Other Brand", slug: "other-brand" });
    const mk = (roles: string[], name: string, extra: Record<string, unknown> = {}) =>
      ctx.db.insert("users", {
        tenantId, roles, name, email: `${name.toLowerCase().replace(/\s+/g, ".")}@other-brand.test`, emailVerified: true, phoneVerified: false,
        authProviders: ["google"], locale: "en", marketingOptIn: false, referralCode: "B-" + name, walletCreditMinor: 0, pushTokens: [], createdAt: Date.now(), ...extra,
      });
    return {
      tenantId,
      admin: await mk(["admin"], "B Admin"),
      spotOwner: await mk(["spot_owner"], "B SpotOwner"),
      merchant: await mk(["merchant"], "B Merchant"),
      agent: await mk(["agent"], "B Agent"),
      driver: await mk(["driver"], "B Driver", { providerProfile: { type: "driver", capabilities: ["delivery", "pickup"], ratingAvg: 5, ratingCount: 0, status: "active" } }),
      servicer: await mk(["servicer"], "B Servicer"),
    };
  });
  const A = {
    admin: ((await t.query(api.admin.getDemoAdmin, {})) as any)._id,
    customer: ((await t.query(api.users.getDemoCustomer, {})) as any)._id,
    agent: ((await t.query(api.users.getDemoAgent, {})) as any)._id,
    driver: ((await t.query(api.users.getDemoDriver, {})) as any)._id,
    servicer: ((await t.query(api.users.getDemoServicer, {})) as any)._id,
    reservations: (await t.query(api.admin.listReservations, { slug: "rebound" })) as any[],
    tenantId: await t.run(async (ctx: any) => (await ctx.db.query("tenants").first())._id),
  };
  const byStatus = (s: string) => A.reservations.find((r) => r.status === s)!;
  const res = (id: string) => t.run(async (ctx: any) => ctx.db.get(id));
  return { t, A, B, byStatus, res };
}

describe("AUDIT tenant-1: staff of tenant B act on tenant A's records (no tenant check on the target id)", () => {
  test("B's admin refunds, captures a deposit, force-cancels, settles payouts, hides a review and deactivates a region in tenant A", async () => {
    const { t, A, B, byStatus, res } = await twoTenants();
    const confirmed = byStatus("confirmed");
    const active = byStatus("active");
    const returned = byStatus("returned");

    // money
    const refund: any = await t.mutation(api.admin.refundReservation, { actorUserId: B.admin, reservationId: active._id });
    expect(refund.ok).toBe(true);
    const capture: any = await t.mutation(api.payments.captureDeposit, { actorUserId: B.admin, reservationId: active._id });
    expect(capture.ok).toBe(true);
    const ledger: any = await t.query(api.payments.lifecycle, { reservationId: active._id });
    expect(ledger.depositState).toBe("captured");
    expect(ledger.ledger.some((p: any) => p.type === "refund")).toBe(true);

    // lifecycle
    const forced: any = await t.mutation(api.admin.overrideStatus, { actorUserId: B.admin, reservationId: confirmed._id, to: "cancelled", note: "by another tenant" });
    expect(forced.status).toBe("cancelled");
    expect((await res(confirmed._id)).status).toBe("cancelled");

    // payouts in A's ledger, created by B
    const before = (await rows(t, "payouts")).filter((p: any) => p.reservationId === returned._id).length;
    const settled: any = await t.mutation(api.payouts.settle, { actorUserId: B.admin, reservationId: returned._id });
    expect(settled.ok).toBe(true);
    console.log("[audit] cross-tenant payouts.settle created:", JSON.stringify(settled.created), "(existing rows:", before, ")");

    // content + supply
    const aReview = (await rows(t, "reviews")).find((r: any) => r.tenantId === A.tenantId && r.subjectType === "spot");
    await t.mutation(api.admin.moderateReview, { actorUserId: B.admin, reviewId: aReview._id, hidden: true });
    expect((await t.run(async (ctx: any) => ctx.db.get(aReview._id))).hidden).toBe(true);
    const regionsBefore: any[] = await t.query(api.regions.list, { slug: "rebound" });
    await t.mutation(api.admin.setRegionActive, { actorUserId: B.admin, regionId: regionsBefore[0]._id, active: false });
    const regionsAfter: any[] = await t.query(api.regions.list, { slug: "rebound" });
    expect(regionsAfter.length).toBe(regionsBefore.length - 1); // A's biggest market vanishes from A's customer app

    // The audit rows land in tenant A's log, attributed to a user who is not in tenant A.
    const aAudit: any[] = await t.query(api.admin.listAuditLogs, { actorUserId: A.admin });
    expect(aAudit.filter((x) => x.actorName === "B Admin").map((x) => x.action).sort()).toEqual(["deposit.capture", "reservation.override", "reservation.refund"]);
    // ...except the region + review changes, which were written to B's own log (actor.tenantId) — A never sees them.
    expect(aAudit.some((x) => x.action === "region.setActive" || x.action === "review.hide")).toBe(false);
  });

  test("B's merchant rewrites tenant A's component pricing; B's spot owner pauses / re-tiers tenant A's nodes", async () => {
    const { t, A, B } = await twoTenants();
    const aTiers: any[] = await t.query(api.catalogue.listTiers, { slug: "rebound" });
    const tier = aTiers[0];
    const q0: any = await t.query(api.pricing.quoteModular, { tierId: tier._id, days: 3, componentChoices: { bag: "rent", clothing: "rent", footwear: "rent" } });
    for (const componentType of ["bag", "clothing", "footwear"] as const) {
      await t.mutation(api.pricing.setComponentPricing, {
        actorUserId: B.merchant, tierId: tier._id, componentType, dailyMinor: 0, buyoutMinor: 0, depositMinor: 0, replacementMinor: 0,
      });
    }
    const q1: any = await t.query(api.pricing.quoteModular, { tierId: tier._id, days: 3, componentChoices: { bag: "rent", clothing: "rent", footwear: "rent" } });
    expect(q0.componentChargeMinor).toBeGreaterThan(0);
    expect(q1.componentChargeMinor).toBe(0);
    expect(q1.depositMinor).toBe(0);
    const aRows = (await rows(t, "componentPricing")).filter((r: any) => r.tierId === tier._id);
    expect(aRows.every((r: any) => r.tenantId === A.tenantId && r.dailyMinor === 0)).toBe(true);

    // nodes.update: SPOTS_MANAGE on ANY node id — no tenant check, no ownership check.
    const aNodes: any[] = await t.query(api.nodes.list, { slug: "rebound" });
    const hub = aNodes.find((n) => n.trustTier === "trusted")!;
    const shop = aNodes.find((n) => n.trustTier === "sealed_only" && n.status === "active")!;
    await t.mutation(api.nodes.update, { actorUserId: B.spotOwner, nodeId: hub._id, status: "paused" });
    await t.mutation(api.nodes.update, { actorUserId: B.spotOwner, nodeId: shop._id, trustTier: "trusted", roles: ["assembly_hub", "qc_hub", "dispense_point", "return_point"] });
    const after: any[] = await t.query(api.nodes.list, { slug: "rebound" });
    expect(after.find((n) => n._id === hub._id)!.status).toBe("paused");
    expect(after.find((n) => n._id === shop._id)!.trustTier).toBe("trusted");
  });

  test("B's agent/driver/servicer operate on tenant A's reservations and jobs", async () => {
    const { t, A, B, byStatus, res } = await twoTenants();
    const confirmed = byStatus("confirmed");

    // Driver from another tenant takes and completes A's delivery leg and is paid from A's ledger.
    await t.mutation(api.driver.acceptLeg, { actorDriverId: B.driver, reservationId: confirmed._id });
    const done: any = await t.mutation(api.driver.completeLeg, { actorDriverId: B.driver, reservationId: confirmed._id });
    expect(done.status).toBe("active");
    const payout = (await rows(t, "payouts")).find((p: any) => p.payeeUserId === B.driver);
    expect(payout.tenantId).toBe(A.tenantId);
    expect(payout.status).toBe("paid");

    // Agent from another tenant walks A's reservation to the end of its life (auto-settling A's payouts).
    for (const to of ["return_initiated", "returned", "completed"]) {
      await t.mutation(api.partner.advanceStatus, { actorAgentId: B.agent, reservationId: confirmed._id, to });
    }
    expect((await res(confirmed._id)).status).toBe("completed");

    // Servicer from another tenant takes A's service job and retires A's kit.
    const job = ((await t.query(api.servicer.queue, { slug: "rebound" })) as any[])[0];
    await t.mutation(api.servicer.startJob, { actorServicerId: B.servicer, jobId: job._id });
    await t.mutation(api.servicer.completeJob, { actorServicerId: B.servicer, jobId: job._id, qualityPassed: false, outcome: "disposed" });
    const j = await t.run(async (ctx: any) => ctx.db.get(job._id));
    expect(j.servicerUserId).toBe(B.servicer);
    expect((await t.run(async (ctx: any) => ctx.db.get(j.physicalKitId))).state).toBe("retired");
  });
});

describe("AUDIT tenant-2: same-tenant role holders exceed their role", () => {
  test("any driver can 'complete' any reservation (unassigned, not even a delivery) and collect two paid payouts each", async () => {
    const { t, A } = await twoTenants();
    const tiers: any[] = await t.query(api.catalogue.listTiers, {});
    const regions: any[] = await t.query(api.regions.list, {});
    const spots: any[] = await t.query(api.spots.nearby, { regionId: regions[0]._id });
    // A normal customer books a SPOT PICKUP. No driver is involved in this order at all.
    const booked: any = await t.mutation(api.reservations.createReservation, {
      userId: A.customer, tierId: tiers[0]._id, startAt: Date.now() + DAY, endAt: Date.now() + 3 * DAY, fulfillmentMode: "spot_pickup", spotId: spots[1]._id,
    });
    const e0: any = await t.query(api.driver.earnings, { driverId: A.driver });

    const leg1: any = await t.mutation(api.driver.completeLeg, { actorDriverId: A.driver, reservationId: booked.reservationId });
    const leg2: any = await t.mutation(api.driver.completeLeg, { actorDriverId: A.driver, reservationId: booked.reservationId });
    expect([leg1.legType, leg2.legType]).toEqual(["delivery", "pickup"]);
    expect(leg1.earningsMinor).toBeGreaterThan(0);

    const e1: any = await t.query(api.driver.earnings, { driverId: A.driver });
    expect(e1.legsPaid).toBe(e0.legsPaid + 2);
    const r: any = await t.query(api.admin.getReservation, { reservationId: booked.reservationId });
    expect(r.status).toBe("return_initiated"); // customer's un-collected booking is now "being returned"
    expect(r.deliveryDriverId).toBeUndefined(); // the driver was never assigned
    // the customer can no longer cancel it
    await expect(t.mutation(api.reservations.cancel, { actorUserId: A.customer, reservationId: booked.reservationId })).rejects.toThrow(/INVALID_STATE_TRANSITION/);
    console.log(`[audit] unassigned driver earned ${leg1.earningsMinor}+${leg2.earningsMinor} minor on a spot-pickup order`);
  });

  test("servicer.completeJob is replayable: one job, N paid payouts", async () => {
    const { t, A } = await twoTenants();
    const job = ((await t.query(api.servicer.queue, {})) as any[])[0];
    const e0: any = await t.query(api.servicer.earnings, { servicerId: A.servicer });
    for (let i = 0; i < 25; i++) {
      await t.mutation(api.servicer.completeJob, { actorServicerId: A.servicer, jobId: job._id, qualityPassed: true, outcome: "laundered_returned" });
    }
    const e1: any = await t.query(api.servicer.earnings, { servicerId: A.servicer });
    expect(e1.jobsPaid).toBe(e0.jobsPaid + 25);
    console.log("[audit] servicer earnings before/after 25 replays:", JSON.stringify(e0.byCurrency), JSON.stringify(e1.byCurrency));
  });

  test("an agent can cancel any customer's paid booking via advanceStatus with NO refund, deposit release or stock restore", async () => {
    const { t, A } = await twoTenants();
    const tiers: any[] = await t.query(api.catalogue.listTiers, {});
    const regions: any[] = await t.query(api.regions.list, {});
    const spots: any[] = await t.query(api.spots.nearby, { regionId: regions[0]._id });
    const spot = spots[1];
    const stock = async () => (await t.run(async (ctx: any) => ctx.db.get(spot._id))).capacity.find((c: any) => c.tierId === tiers[0]._id)?.available;
    const s0 = await stock();
    const booked: any = await t.mutation(api.reservations.createReservation, {
      userId: A.customer, tierId: tiers[0]._id, startAt: Date.now() + DAY, endAt: Date.now() + 3 * DAY, fulfillmentMode: "spot_pickup", spotId: spot._id,
    });
    expect(await stock()).toBe(s0 - 1);

    // The agent is not assigned to this order.
    await t.mutation(api.partner.advanceStatus, { actorAgentId: A.agent, reservationId: booked.reservationId, to: "cancelled" });
    const r: any = await t.query(api.admin.getReservation, { reservationId: booked.reservationId });
    expect(r.status).toBe("cancelled");
    expect(r.payments.map((p: any) => p.type).sort()).toEqual(["deposit_hold", "rental"]); // charged, never refunded, hold never released
    expect(await stock()).toBe(s0 - 1); // unit stays allocated forever
    // and the customer's own cancel (the path that refunds) is now dead
    await expect(t.mutation(api.reservations.cancel, { actorUserId: A.customer, reservationId: booked.reservationId })).rejects.toThrow(/INVALID_STATE_TRANSITION/);
  });

  test("a spot owner promotes a third-party shop to a TRUSTED assembly/QC hub and seals kits there", async () => {
    const { t, A } = await twoTenants();
    const spotOwner = await t.run(async (ctx: any) => (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("spot_owner") && u.tenantId === A.tenantId)._id);
    const nodes: any[] = await t.query(api.nodes.list, {});
    const cafe = nodes.find((n) => n.name === "Cais do Sodré Café")!; // sealed_only, not owned by this user
    const sku = ((await t.query(api.pricing.listSkus, {})) as any[])[0];

    // Before: the cardinal rule holds — cannot assemble/seal at a sealed_only node.
    await expect(t.mutation(api.fulfilment.enqueueAssembly, { actorUserId: spotOwner, skuId: sku._id, hubNodeId: cafe._id, type: "to_stock" })).rejects.toThrow(/NOT_AN_ASSEMBLY_HUB/);

    await t.mutation(api.nodes.update, { actorUserId: spotOwner, nodeId: cafe._id, trustTier: "trusted", roles: ["assembly_hub", "qc_hub", "dispense_point", "return_point"] });
    const job: any = await t.mutation(api.fulfilment.enqueueAssembly, { actorUserId: spotOwner, skuId: sku._id, hubNodeId: cafe._id, type: "to_stock" });
    const sealed: any = await t.mutation(api.fulfilment.seal, { actorUserId: spotOwner, jobId: job.jobId, sealNumber: "FAKE-0001" });
    expect(sealed.ok).toBe(true);
    const ev = await t.run(async (ctx: any) => ctx.db.get(sealed.custodyEventId));
    expect(ev.hop).toBe("hub_sealed");
    expect(ev.sealIntegrity).toBe("ok");
    // nodes.create has the same gap: a spot owner can create a brand-new "trusted", platform-owned hub.
    const regions: any[] = await t.query(api.regions.list, {});
    const made: any = await t.mutation(api.nodes.create, {
      actorUserId: spotOwner, name: "My Garage", type: "warehouse", trustTier: "trusted", roles: ["assembly_hub", "qc_hub"],
      serviceRegionId: regions[0]._id, geo: { lat: 38.7, lng: -9.1 }, addressFormatted: "Garage 1",
    });
    const mine = await t.run(async (ctx: any) => ctx.db.get(made.nodeId));
    expect(mine.trustTier).toBe("trusted");
    expect(mine.isPlatformOwned).toBe(true);
  });

  test("merchant (an external brand partner) can zero the operator's add-on prices and component pricing tenant-wide", async () => {
    const { t, A } = await twoTenants();
    const merchant = await t.run(async (ctx: any) => (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("merchant") && u.tenantId === A.tenantId)._id);
    const made: any = await t.mutation(api.catalogueAdmin.createAddOn, { actorUserId: A.admin, name: "Airport fast-track", kind: "addon", priceMinor: 2500 });
    await t.mutation(api.catalogueAdmin.updateAddOn, { actorUserId: merchant, addOnId: made.addOnId, patch: { priceMinor: -5000 } });
    const addOn = await t.run(async (ctx: any) => ctx.db.get(made.addOnId));
    expect(addOn.priceMinor).toBe(-5000); // update path has no sign/bounds check (create clamps at 0)
    const tiers: any[] = await t.query(api.catalogue.listTiers, {});
    await t.mutation(api.pricing.setComponentPricing, { actorUserId: merchant, tierId: tiers[3]._id, componentType: "bag", dailyMinor: 0, buyoutMinor: 0, depositMinor: 0, replacementMinor: 0 });
    const q: any = await t.query(api.pricing.quoteModular, { tierId: tiers[3]._id, days: 10, componentChoices: { bag: "keep" } });
    expect(q.componentChargeMinor).toBe(0); // "keep the Luxury bag" for free
  });
});

describe("AUDIT tenant-3: role assignment / escalation", () => {
  test("users:manage is enough to mint an OWNER; a custom role keyed like a system role silently upgrades everyone holding that role", async () => {
    const { t, A } = await twoTenants();

    // (a) least-privilege custom role with ONLY users:manage -> creates a superadmin.
    await t.mutation(api.admin.saveRole, { actorUserId: A.admin, key: "support_agent", name: "Support", permissions: ["users:manage"] });
    const support = await t.run(async (ctx: any) =>
      ctx.db.insert("users", {
        tenantId: A.tenantId, roles: ["customer"], customRoleKeys: ["support_agent"], name: "Support Sam", email: "sam@rebound.test", emailVerified: true, phoneVerified: false,
        authProviders: ["google"], locale: "en", marketingOptIn: false, referralCode: "SAM", walletCreditMinor: 0, pushTokens: [], createdAt: Date.now(),
      }),
    );
    await expect(t.query(api.admin.listIntegrations, { actorUserId: support })).rejects.toThrow(/FORBIDDEN/); // properly limited...
    const owner: any = await t.mutation(api.admin.createUser, { actorUserId: support, email: "sam+owner@rebound.test", name: "Sam2", roles: ["owner"] });
    expect(((await t.query(api.admin.listIntegrations, { actorUserId: owner.userId })) as any[]).length).toBe(10); // ...until it makes itself an owner

    // (b) saveRole accepts ANY key and ANY permission string, including "*" and system role names.
    await expect(t.query(api.admin.listUsers, { actorUserId: A.customer })).rejects.toThrow(/FORBIDDEN/);
    await t.mutation(api.admin.saveRole, { actorUserId: A.admin, key: "customer", name: "Customer perks", permissions: ["*"] });
    expect(((await t.query(api.admin.listUsers, { actorUserId: A.customer })) as any[]).length).toBeGreaterThan(8); // every customer is now a superadmin
    const roleRow = (await rows(t, "roles")).find((r: any) => r.key === "customer");
    expect(roleRow.permissions).toEqual(["*"]);
  });

  test("partner.updateProfile: any ORDERS_FULFIL holder self-activates as a provider, self-grants paid capabilities, and loses its node binding", async () => {
    const { t, A } = await twoTenants();
    // a freshly provisioned agent has no provider profile (i.e. not yet vetted)
    const made: any = await t.mutation(api.admin.createUser, { actorUserId: A.admin, email: "new.agent@rebound.test", name: "New Agent", roles: ["agent"] });
    await t.mutation(api.partner.updateProfile, { actorAgentId: made.userId, capabilities: ["handover", "intake", "delivery", "pickup", "storage"] });
    const u = await t.run(async (ctx: any) => ctx.db.get(made.userId));
    expect(u.providerProfile.status).toBe("active");
    expect(u.providerProfile.ratingAvg).toBe(5);
    const rates: any = await t.query(api.payouts.ratePreview, { providerUserId: made.userId });
    expect(rates.rates.map((r: any) => r.role).sort()).toEqual(["delivery", "handler", "pickup", "returner", "storage"]);
    // existing agent: homeNodeId silently dropped (and v2 capabilities cannot be expressed), so nodeWork goes blank
    const before = await t.run(async (ctx: any) => ctx.db.get(A.agent));
    expect(before.providerProfile.homeNodeId).toBeTruthy();
    await t.mutation(api.partner.updateProfile, { actorAgentId: A.agent, capabilities: ["handover"] });
    const after = await t.run(async (ctx: any) => ctx.db.get(A.agent));
    expect(after.providerProfile.homeNodeId).toBeUndefined();
  });
});
