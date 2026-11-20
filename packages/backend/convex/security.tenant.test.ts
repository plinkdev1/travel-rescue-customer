/**
 * Regression tests for the November 2026 audit — tenant separation, role limits
 * and role governance.
 *
 * In every test the caller is *really* signed in (their identity is not in
 * doubt); what is tested is that a real identity reaches only what it should:
 * its own tenant, its own assignments, its own level of authority.
 *
 * Each test is one attack that was reproduced against the old backend
 * (docs/audit/01-backend-security.md; the original reproductions are in
 * packages/backend/audit-repros/__audit_authz_tenant.test.ts). Here each one
 * asserts that the attack is refused.
 */
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Doc, Id, TableNames } from "./_generated/dataModel";
import { as, asDemo, day, demoUser, newUser, seeded, type Backend, type Role } from "./test.setup";

const rows = <T extends TableNames>(t: Backend, table: T) => t.run(async (ctx) => (await ctx.db.query(table).collect()) as Doc<T>[]);
const get = <T extends TableNames>(t: Backend, id: Id<T>) => t.run(async (ctx) => (await ctx.db.get(id)) as Doc<T>);
/** The records of the seeded tenant that an outsider might try to change. */
const snapshot = async (t: Backend) =>
  JSON.stringify({
    reservations: (await rows(t, "reservations")).map((r) => [r._id, r.status, r.agentId, r.deliveryDriverId, r.returnDriverId, r.timeline.length]),
    payments: await rows(t, "payments"),
    payouts: await rows(t, "payouts"),
    reviews: (await rows(t, "reviews")).map((r) => [r._id, r.hidden]),
    regions: (await rows(t, "serviceRegions")).map((r) => [r._id, r.active]),
    componentPricing: await rows(t, "componentPricing"),
    nodes: (await rows(t, "nodes")).map((n) => [n._id, n.status, n.trustTier, n.roles]),
    serviceJobs: await rows(t, "serviceJobs"),
    kits: (await rows(t, "physicalKits")).map((k) => [k._id, k.state]),
    addOns: await rows(t, "addOns"),
    audit: (await rows(t, "auditLogs")).length,
  });

/** Tenant B: an unrelated brand on the same deployment, with its own staff and providers. */
async function otherTenant(t: Backend) {
  const made = await t.run(async (ctx) => {
    const first = (await ctx.db.query("tenants").first())!;
    const { _id, _creationTime, ...rest } = first;
    const tenantId = await ctx.db.insert("tenants", { ...rest, name: "Other Brand", slug: "other-brand" });
    const mk = (roles: Role[], name: string, extra: Partial<Doc<"users">> = {}) =>
      ctx.db.insert("users", {
        tenantId, roles, name, emailVerified: true, phoneVerified: false, authProviders: ["emailPassword"], locale: "en", marketingOptIn: false,
        referralCode: `B-${name.replace(/\s+/g, "-").toUpperCase()}`, walletCreditMinor: 0, pushTokens: [], createdAt: Date.now(), ...extra,
      });
    const profile = (type: "agent" | "driver" | "servicer", capabilities: string[]) =>
      ({ type, capabilities, ratingAvg: 5, ratingCount: 0, status: "active" }) as Doc<"users">["providerProfile"];
    return {
      tenantId,
      admin: await mk(["admin"], "B Admin"),
      spotOwner: await mk(["spot_owner"], "B Spot Owner"),
      merchant: await mk(["merchant"], "B Merchant"),
      agent: await mk(["agent"], "B Agent", { providerProfile: profile("agent", ["handover", "intake", "delivery"]) }),
      driver: await mk(["driver"], "B Driver", { providerProfile: profile("driver", ["delivery", "pickup"]) }),
      servicer: await mk(["servicer"], "B Servicer", { providerProfile: profile("servicer", []) }),
    };
  });
  return made;
}

const byStatus = async (t: Backend, status: Doc<"reservations">["status"]) => (await rows(t, "reservations")).find((r) => r.status === status)!;

describe("audit — staff and providers of one tenant cannot touch another's records", () => {
  test("T1. another tenant's administrator cannot refund, capture, cancel, settle, moderate or switch off anything here", async () => {
    const t = await seeded();
    const B = await otherTenant(t);
    const outsider = await as(t, B.admin);
    const active = await byStatus(t, "active");
    const confirmed = await byStatus(t, "confirmed");
    const returned = (await byStatus(t, "returned")) ?? (await byStatus(t, "completed"));
    const review = (await rows(t, "reviews")).find((r) => r.subjectType === "spot")!;
    const region = (await rows(t, "serviceRegions"))[0];
    const before = await snapshot(t);

    const attempts: (() => Promise<unknown>)[] = [
      () => outsider.mutation(api.admin.refundReservation, { reservationId: active._id }),
      () => outsider.mutation(api.payments.captureDeposit, { reservationId: active._id }),
      () => outsider.mutation(api.admin.releaseDeposit, { reservationId: active._id }),
      () => outsider.mutation(api.admin.overrideStatus, { reservationId: confirmed._id, to: "cancelled", note: "by another tenant" }),
      () => outsider.mutation(api.reservations.cancel, { reservationId: confirmed._id }),
      () => outsider.mutation(api.payouts.settle, { reservationId: returned._id }),
      () => outsider.mutation(api.admin.moderateReview, { reviewId: review._id, hidden: true }),
      () => outsider.mutation(api.admin.setRegionActive, { regionId: region._id, active: false }),
      () => outsider.query(api.admin.getReservation, { reservationId: active._id }),
      () => outsider.query(api.payments.lifecycle, { reservationId: active._id }),
      () => outsider.query(api.payouts.listForReservation, { reservationId: returned._id }),
      () => outsider.query(api.reservations.tracking, { reservationId: active._id }),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toThrow(/NOT_FOUND/);
    // Their own console shows their own tenant: nothing of ours.
    expect(await outsider.query(api.admin.listReservations, {})).toEqual([]);
    expect(await outsider.query(api.admin.listUsers, {})).toHaveLength(6);
    expect(await outsider.query(api.admin.listAuditLogs, {})).toEqual([]);
    // Nothing here changed, and no audit entry was written in either tenant's name.
    expect(await snapshot(t)).toBe(before);
    expect((await (await asDemo(t, "admin")).query(api.admin.listAuditLogs, {})).some((entry) => entry.actorName === "B Admin")).toBe(false);
  });

  test("T2. another tenant's merchant cannot rewrite prices here, and its spot owner cannot pause or promote nodes here", async () => {
    const t = await seeded();
    const B = await otherTenant(t);
    const tier = (await t.query(api.catalogue.listTiers, {}))[0];
    const choices = { tierId: tier._id, days: 3, componentChoices: { bag: "rent" as const, clothing: "rent" as const, footwear: "rent" as const } };
    const priced = await t.query(api.pricing.quoteModular, choices);
    expect(priced.componentChargeMinor).toBeGreaterThan(0);
    const nodes = await rows(t, "nodes");
    const hub = nodes.find((n) => n.trustTier === "trusted")!;
    const shop = nodes.find((n) => n.trustTier === "sealed_only" && n.status === "active")!;
    const before = await snapshot(t);
    const free = { tierId: tier._id, dailyMinor: 0, buyoutMinor: 0, depositMinor: 0, replacementMinor: 0 };

    for (const componentType of ["bag", "clothing", "footwear"] as const) {
      // A merchant has no say over any catalogue…
      await expect((await as(t, B.merchant)).mutation(api.pricing.setComponentPricing, { ...free, componentType })).rejects.toThrow(/FORBIDDEN/);
      // …and someone who does, in their own tenant, cannot reach a tier of ours.
      await expect((await as(t, B.admin)).mutation(api.pricing.setComponentPricing, { ...free, componentType })).rejects.toThrow(/NOT_FOUND/);
    }
    for (const who of [B.spotOwner, B.admin]) {
      const client = await as(t, who);
      await expect(client.mutation(api.nodes.update, { nodeId: hub._id, status: "paused" })).rejects.toThrow(/NOT_FOUND/);
      await expect(client.mutation(api.nodes.update, { nodeId: shop._id, trustTier: "trusted", roles: ["assembly_hub", "qc_hub", "dispense_point", "return_point"] })).rejects.toThrow(/NOT_FOUND/);
      expect(await client.query(api.nodes.list, {})).toEqual([]);
    }
    expect(await snapshot(t)).toBe(before);
    expect(await t.query(api.pricing.quoteModular, choices)).toEqual(priced);
  });

  test("T3. another tenant's agent, driver and servicer cannot work this tenant's orders and jobs — or be paid from its ledger", async () => {
    const t = await seeded();
    const B = await otherTenant(t);
    const open = (await rows(t, "reservations")).find((r) => r.status === "confirmed" && r.fulfillmentMode === "delivery")!;
    const active = await byStatus(t, "active");
    const job = (await rows(t, "serviceJobs")).find((j) => j.status !== "completed")!;
    const before = await snapshot(t);

    const driver = await as(t, B.driver);
    await expect(driver.mutation(api.driver.acceptLeg, { reservationId: open._id })).rejects.toThrow(/NOT_FOUND/);
    await expect(driver.mutation(api.driver.completeLeg, { reservationId: open._id })).rejects.toThrow(/NOT_FOUND/);
    await expect(driver.query(api.driver.getLeg, { reservationId: open._id })).rejects.toThrow(/NOT_FOUND/);
    expect(await driver.query(api.driver.legQueue, {})).toEqual([]);

    const agent = await as(t, B.agent);
    await expect(agent.mutation(api.partner.acceptJob, { reservationId: open._id })).rejects.toThrow(/NOT_FOUND/);
    for (const to of ["return_initiated", "returned", "completed"] as const) {
      await expect(agent.mutation(api.partner.advanceStatus, { reservationId: active._id, to })).rejects.toThrow(/NOT_FOUND/);
    }
    await expect(agent.mutation(api.fulfilment.dispense, { reservationId: active._id, sealNumberSeen: "ANY-SEAL" })).rejects.toThrow(/NOT_FOUND/);
    expect(await agent.query(api.partner.queue, {})).toEqual([]);

    const servicer = await as(t, B.servicer);
    expect(await servicer.query(api.servicer.queue, {})).toEqual([]);
    await expect(servicer.query(api.servicer.getJob, { jobId: job._id })).rejects.toThrow(/NOT_FOUND/);
    await expect(servicer.mutation(api.servicer.startJob, { jobId: job._id })).rejects.toThrow(/NOT_FOUND/);
    await expect(servicer.mutation(api.servicer.completeJob, { jobId: job._id, qualityPassed: false, outcome: "disposed" })).rejects.toThrow(/NOT_FOUND/);

    expect(await snapshot(t)).toBe(before);
    const outsiders = new Set<Id<"users">>([B.admin, B.agent, B.driver, B.servicer]);
    expect((await rows(t, "payouts")).some((p) => p.payeeUserId !== undefined && outsiders.has(p.payeeUserId))).toBe(false);
  });
});

describe("audit — a role does what the role is for, and no more", () => {
  test("T4. a driver is paid for a delivery they were assigned and made — not for any booking they can name", async () => {
    const t = await seeded();
    const customer = await asDemo(t, "customer");
    const driver = await asDemo(t, "driver");
    const tiers = await t.query(api.catalogue.listTiers, {});
    const spot = (await rows(t, "spots")).find((s) => s.status === "active")!;
    // A customer books a pickup at a spot. No driver is involved in this order at all.
    const pickup = await customer.mutation(api.reservations.createReservation, { tierId: tiers[0]._id, startAt: day(3), endAt: day(5), fulfillmentMode: "spot_pickup", spotId: spot._id });
    const earnedBefore = await driver.query(api.driver.earnings, {});

    await expect(driver.mutation(api.driver.completeLeg, { reservationId: pickup.reservationId })).rejects.toThrow(/LEG_NOT_OPEN/);
    await expect(driver.mutation(api.driver.acceptLeg, { reservationId: pickup.reservationId })).rejects.toThrow(/LEG_NOT_OPEN/);
    await expect(driver.query(api.driver.getLeg, { reservationId: pickup.reservationId })).rejects.toThrow(/NOT_FOUND/);
    // A delivery nobody gave them is not theirs to complete either.
    const open = (await rows(t, "reservations")).find((r) => r.status === "confirmed" && r.fulfillmentMode === "delivery")!;
    await expect(driver.mutation(api.driver.completeLeg, { reservationId: open._id })).rejects.toThrow(/NOT_FOUND/);

    expect(await driver.query(api.driver.earnings, {})).toEqual(earnedBefore);
    const untouched = await get(t, pickup.reservationId);
    expect(untouched.status).toBe("confirmed");
    expect(untouched.deliveryDriverId).toBeUndefined();
    // …and the customer can still cancel their booking.
    expect((await customer.mutation(api.reservations.cancel, { reservationId: pickup.reservationId })).ok).toBe(true);

    // The real thing: accept, deliver — paid once, however often "complete" is sent.
    await driver.mutation(api.driver.acceptLeg, { reservationId: open._id });
    const delivered = await driver.mutation(api.driver.completeLeg, { reservationId: open._id });
    expect(delivered.earningsMinor).toBeGreaterThan(0);
    for (let i = 0; i < 5; i++) await expect(driver.mutation(api.driver.completeLeg, { reservationId: open._id })).rejects.toThrow();
    expect((await driver.query(api.driver.earnings, {})).legsPaid).toBe(earnedBefore.legsPaid + 1);
    expect((await rows(t, "payouts")).filter((p) => p.reservationId === open._id).map((p) => p.payeeRole)).toEqual(["delivery"]);
  });

  test("T5. a service job is completed — and paid — once", async () => {
    const t = await seeded();
    const servicer = await asDemo(t, "servicer");
    const job = (await servicer.query(api.servicer.queue, {}))[0];
    const before = await servicer.query(api.servicer.earnings, {});
    const done = { jobId: job._id, qualityPassed: true, outcome: "laundered_returned" as const };

    await servicer.mutation(api.servicer.startJob, { jobId: job._id });
    expect((await servicer.mutation(api.servicer.completeJob, done)).ok).toBe(true);
    for (let i = 0; i < 24; i++) await expect(servicer.mutation(api.servicer.completeJob, done)).rejects.toThrow(/JOB_ALREADY_COMPLETED/);
    await expect(servicer.mutation(api.servicer.startJob, { jobId: job._id })).rejects.toThrow(/JOB_ALREADY_COMPLETED/);

    const after = await servicer.query(api.servicer.earnings, {});
    expect(after.jobsPaid).toBeLessThanOrEqual(before.jobsPaid + 1);
    const stored = await get(t, job._id as Id<"serviceJobs">);
    const paid = (await rows(t, "payouts")).filter((p) => p.payeeRole === "servicer" && p.reservationId === stored.reservationId);
    expect(paid.length).toBeLessThanOrEqual(1);
    // Another servicer cannot take over a job that someone has started.
    const other = (await rows(t, "serviceJobs")).find((j) => j._id !== job._id && j.status !== "completed");
    if (other !== undefined) {
      await servicer.mutation(api.servicer.startJob, { jobId: other._id });
      const rival = await as(t, (await newUser(t, { roles: ["servicer"], providerProfile: (await demoUser(t, "servicer")).providerProfile }))._id);
      await expect(rival.mutation(api.servicer.completeJob, { ...done, jobId: other._id })).rejects.toThrow(/JOB_TAKEN|NOT_FOUND/);
    }
  });

  test("T6. an agent cannot cancel a customer's paid booking; cancelling is the customer's (or the back office's) and gives the money and the stock back", async () => {
    const t = await seeded();
    const customer = await asDemo(t, "customer");
    const tiers = await t.query(api.catalogue.listTiers, {});
    const spot = (await rows(t, "spots")).find((s) => s.status === "active" && s.capacity.some((c) => c.tierId === tiers[0]._id && c.available > 0))!;
    const stock = async () => (await get(t, spot._id)).capacity.find((c) => c.tierId === tiers[0]._id)!.available;
    const stockBefore = await stock();
    const booked = await customer.mutation(api.reservations.createReservation, { tierId: tiers[0]._id, startAt: day(3), endAt: day(5), fulfillmentMode: "spot_pickup", spotId: spot._id });
    expect(await stock()).toBe(stockBefore - 1);

    // An agent with no part in the order cannot find it…
    const stranger = await as(t, (await newUser(t, { roles: ["agent"], providerProfile: { ...(await demoUser(t, "agent")).providerProfile!, homeNodeId: undefined } }))._id);
    await expect(stranger.mutation(api.partner.advanceStatus, { reservationId: booked.reservationId, to: "cancelled" })).rejects.toThrow(/NOT_FOUND/);
    // …and even whoever staffs the spot it is booked at cannot "advance" it to cancelled.
    await t.run(async (ctx) => ctx.db.patch(booked.reservationId, { agentId: undefined, handlerUserId: undefined }));
    const atTheSpot = await newUser(t, { roles: ["agent"] });
    await t.run(async (ctx) => ctx.db.patch(booked.reservationId, { agentId: atTheSpot._id }));
    await expect((await as(t, atTheSpot._id)).mutation(api.partner.advanceStatus, { reservationId: booked.reservationId, to: "cancelled" })).rejects.toThrow(/STATUS_NOT_ALLOWED_HERE/);
    const still = await get(t, booked.reservationId);
    expect(still.status).toBe("confirmed");
    expect(await stock()).toBe(stockBefore - 1);

    // The customer's own cancel is the path that refunds, releases the deposit and frees the unit.
    const cancelled = await customer.mutation(api.reservations.cancel, { reservationId: booked.reservationId });
    expect(cancelled.ok).toBe(true);
    expect((await get(t, booked.reservationId)).status).toBe("cancelled");
    expect(await stock()).toBe(stockBefore);
    const ledger = (await rows(t, "payments")).filter((p) => p.reservationId === booked.reservationId).map((p) => p.type).sort();
    expect(ledger).toEqual(["deposit_hold", "deposit_release", "refund", "rental"]);
  });

  test("T7. a spot owner cannot turn a shop into a trusted hub — not someone else's, not their own — nor create one", async () => {
    const t = await seeded();
    const ownerUser = await demoUser(t, "spot_owner");
    const owner = await as(t, ownerUser._id);
    const nodes = await rows(t, "nodes");
    const theirs = nodes.find((n) => n.ownerUserId === ownerUser._id && n.trustTier === "sealed_only")!;
    const notTheirs = nodes.find((n) => n.trustTier === "sealed_only" && n.ownerUserId !== ownerUser._id && n._id !== ownerUser.providerProfile?.homeNodeId)!;
    const sku = (await rows(t, "kitSkus"))[0];
    const region = (await rows(t, "serviceRegions"))[0];
    const promote = { trustTier: "trusted" as const, roles: ["assembly_hub" as const, "qc_hub" as const, "dispense_point" as const, "return_point" as const] };

    // Someone else's shop: not theirs to change, or to assemble at.
    await expect(owner.mutation(api.nodes.update, { nodeId: notTheirs._id, ...promote })).rejects.toThrow(/NOT_YOUR_NODE/);
    await expect(owner.mutation(api.nodes.update, { nodeId: notTheirs._id, status: "paused" })).rejects.toThrow(/NOT_YOUR_NODE/);
    await expect(owner.mutation(api.fulfilment.enqueueAssembly, { skuId: sku._id, hubNodeId: notTheirs._id, type: "to_stock" })).rejects.toThrow(/NOT_YOUR_NODE/);
    // Their own shop: they may rename and pause it, but what it is trusted to do is the back office's call…
    await owner.mutation(api.nodes.update, { nodeId: theirs._id, name: "Renamed by its owner", status: "paused" });
    await expect(owner.mutation(api.nodes.update, { nodeId: theirs._id, ...promote })).rejects.toThrow(/FORBIDDEN/);
    await expect(owner.mutation(api.nodes.update, { nodeId: theirs._id, roles: ["assembly_hub"] })).rejects.toThrow(/FORBIDDEN/);
    // …so the cardinal rule holds there: a sealed-only node never opens a kit.
    await expect(owner.mutation(api.fulfilment.enqueueAssembly, { skuId: sku._id, hubNodeId: theirs._id, type: "to_stock" })).rejects.toThrow(/NOT_AN_ASSEMBLY_HUB/);
    // Nor can they conjure a new trusted, platform-owned hub.
    await expect(
      owner.mutation(api.nodes.create, { name: "My Garage", type: "warehouse", ...promote, serviceRegionId: region._id, geo: { lat: 38.7, lng: -9.1 }, addressFormatted: "Garage 1" }),
    ).rejects.toThrow(/FORBIDDEN/);

    const after = await rows(t, "nodes");
    expect(after.length).toBe(nodes.length);
    expect(after.filter((n) => n.trustTier === "trusted").map((n) => n._id)).toEqual(nodes.filter((n) => n.trustTier === "trusted").map((n) => n._id));
    expect(after.find((n) => n._id === theirs._id)).toMatchObject({ name: "Renamed by its owner", status: "paused", trustTier: "sealed_only", roles: theirs.roles });
    // The back office can — and even it cannot give a sealed-only node an opening role.
    const admin = await asDemo(t, "admin");
    await expect(admin.mutation(api.nodes.update, { nodeId: theirs._id, roles: ["assembly_hub"] })).rejects.toThrow(/INVALID_NODE_CONFIG/);
    await admin.mutation(api.nodes.update, { nodeId: theirs._id, ...promote });
    expect((await get(t, theirs._id)).trustTier).toBe("trusted");
  });

  test("T8. a brand partner cannot change the operator's prices, and nobody can set a negative one", async () => {
    const t = await seeded();
    const merchant = await asDemo(t, "merchant");
    const admin = await asDemo(t, "admin");
    const tiers = await t.query(api.catalogue.listTiers, {});
    const luxury = tiers[tiers.length - 1];
    const made = await admin.mutation(api.catalogueAdmin.createAddOn, { name: "Airport fast-track", kind: "addon", priceMinor: 2500 });
    const keepTheBag = { tierId: luxury._id, days: 10, componentChoices: { bag: "keep" as const } };
    const priced = await t.query(api.pricing.quoteModular, keepTheBag);
    expect(priced.componentChargeMinor).toBeGreaterThan(0);

    await expect(merchant.mutation(api.catalogueAdmin.updateAddOn, { addOnId: made.addOnId, patch: { priceMinor: 0 } })).rejects.toThrow(/FORBIDDEN/);
    await expect(merchant.mutation(api.catalogueAdmin.createAddOn, { name: "Free everything", kind: "addon", priceMinor: 0 })).rejects.toThrow(/FORBIDDEN/);
    await expect(merchant.mutation(api.pricing.setComponentPricing, { tierId: luxury._id, componentType: "bag", dailyMinor: 0, buyoutMinor: 0, depositMinor: 0, replacementMinor: 0 })).rejects.toThrow(/FORBIDDEN/);
    await expect(merchant.query(api.pricing.componentPricing, {})).rejects.toThrow(/FORBIDDEN/);
    // What a merchant does have: their own brand's portal.
    expect((await merchant.query(api.admin.brandPortal, {})).brands.length).toBeGreaterThan(0);

    // The people who may edit prices cannot make one negative, fractional or absurd — on create or on update.
    for (const priceMinor of [-5000, 0.5, Number.NaN, 1e12]) {
      await expect(admin.mutation(api.catalogueAdmin.updateAddOn, { addOnId: made.addOnId, patch: { priceMinor } })).rejects.toThrow(/INVALID_INPUT/);
      await expect(admin.mutation(api.catalogueAdmin.createAddOn, { name: "Bad", kind: "addon", priceMinor })).rejects.toThrow(/INVALID_INPUT/);
      await expect(admin.mutation(api.pricing.setComponentPricing, { tierId: luxury._id, componentType: "bag", dailyMinor: priceMinor, buyoutMinor: 100, depositMinor: 100, replacementMinor: 100 })).rejects.toThrow(/INVALID_INPUT/);
    }
    expect((await get(t, made.addOnId)).priceMinor).toBe(2500);
    expect(await t.query(api.pricing.quoteModular, keepTheBag)).toEqual(priced);
  });
});

describe("audit — nobody hands out more authority than they hold", () => {
  test("T9. managing users is not a way to mint an owner, and a custom role cannot pose as, or widen, a system role", async () => {
    const t = await seeded();
    const owner = await as(t, (await newUser(t, { roles: ["owner"], name: "Real Owner" }))._id);
    const customer = await newUser(t, { name: "Plain Customer" });

    // (a) A least-privilege support role: it may manage users, and that is all.
    await owner.mutation(api.admin.saveRole, { key: "support_agent", name: "Support", permissions: ["users:manage"] });
    const samUser = await newUser(t, { name: "Support Sam", customRoleKeys: ["support_agent"] });
    const sam = await as(t, samUser._id);
    await expect(sam.query(api.admin.listIntegrations, {})).rejects.toThrow(/FORBIDDEN/);
    expect((await sam.query(api.admin.listUsers, {})).length).toBeGreaterThan(0);
    // There is no "create a user with these roles" any more. Roles arrive by invitation — within the inviter's own reach.
    await expect(sam.mutation((api as any).admin.createUser, { email: "sam+owner@example.com", name: "Sam2", roles: ["owner"] })).rejects.toThrow();
    for (const roles of [["owner"], ["admin"], ["driver"], ["agent"], ["merchant"]] as Role[][]) {
      await expect(sam.mutation(api.invitations.create, { email: "sam+more@example.com", roles })).rejects.toThrow(/ROLE_NOT_GRANTABLE/);
      await expect(sam.mutation(api.admin.setUserRoles, { userId: customer._id, roles })).rejects.toThrow(/ROLE_NOT_GRANTABLE/);
    }
    await expect(sam.mutation(api.invitations.create, { email: "sam+more@example.com", roles: ["platform_admin"] })).rejects.toThrow(/ROLE_NOT_GRANTABLE/);
    // Nor themself, nor anyone above them.
    await expect(sam.mutation(api.admin.setUserRoles, { userId: samUser._id, roles: ["owner"] })).rejects.toThrow(/CANNOT_MANAGE_SELF/);
    const anAdmin = await newUser(t, { roles: ["admin"], name: "An Admin" });
    await expect(sam.mutation(api.admin.setUserRoles, { userId: anAdmin._id, roles: ["customer"] })).rejects.toThrow(/ROLE_NOT_GRANTABLE/);
    await expect(sam.mutation(api.admin.disableUser, { userId: anAdmin._id })).rejects.toThrow(/ROLE_NOT_GRANTABLE/);
    // What Sam can do: hand out the role Sam holds, and manage people at or below that level.
    await sam.mutation(api.admin.setUserRoles, { userId: customer._id, roles: ["customer"], customRoleKeys: ["support_agent"] });
    expect((await get(t, customer._id)).customRoleKeys).toEqual(["support_agent"]);
    expect((await rows(t, "users")).filter((u) => u.roles.includes("owner")).map((u) => u.name)).toEqual(["Real Owner"]);

    // (b) A custom role cannot be stored under a system role's name, or carry the wildcard or a made-up permission…
    for (const key of ["customer", "owner", "admin", "platform_admin", "*", "A B", "x"]) {
      await expect(owner.mutation(api.admin.saveRole, { key, name: "Perks", permissions: ["users:manage"] })).rejects.toThrow(/ROLE_KEY_NOT_ALLOWED/);
    }
    await expect(owner.mutation(api.admin.saveRole, { key: "superuser", name: "Everything", permissions: ["*"] })).rejects.toThrow(/UNKNOWN_PERMISSION/);
    await expect(owner.mutation(api.admin.saveRole, { key: "inventor", name: "Made up", permissions: ["bank:withdraw"] })).rejects.toThrow(/UNKNOWN_PERMISSION/);
    // …and even such a row written straight into the database upgrades nobody.
    await t.run(async (ctx) => {
      await ctx.db.insert("roles", { tenantId: customer.tenantId, key: "customer", name: "Customer perks", permissions: ["*"], isSystem: false });
      await ctx.db.insert("roles", { tenantId: customer.tenantId, key: "sneaky", name: "Sneaky", permissions: ["*", "bank:withdraw"], isSystem: false });
    });
    const plain = await newUser(t, { name: "Another Customer", customRoleKeys: ["sneaky"] });
    await expect((await as(t, plain._id)).query(api.admin.listUsers, {})).rejects.toThrow(/FORBIDDEN/);
    expect((await (await as(t, plain._id)).query(api.users.me, {}))?.permissions).toEqual([]);

    // (c) Editing roles is itself bounded: a role editor cannot write a role with permissions they do not hold.
    await owner.mutation(api.admin.saveRole, { key: "role_editor", name: "Role editor", permissions: ["roles:manage", "users:manage"] });
    const editor = await as(t, (await newUser(t, { name: "Role Editor", customRoleKeys: ["role_editor"] }))._id);
    await expect(editor.mutation(api.admin.saveRole, { key: "key_keeper", name: "Keys", permissions: ["integrations:manage"] })).rejects.toThrow(/PERMISSION_NOT_GRANTABLE/);
    await expect(editor.mutation(api.admin.saveRole, { key: "support_agent", name: "Support+", permissions: ["users:manage", "payouts:manage"] })).rejects.toThrow(/PERMISSION_NOT_GRANTABLE/);
    expect((await editor.mutation(api.admin.saveRole, { key: "user_helper", name: "Helper", permissions: ["users:manage"] })).ok).toBe(true);
  });

  test("T10. a provider cannot approve themself, award themself paid capabilities, or lose their place of work by editing their profile", async () => {
    const t = await seeded();
    // A freshly invited agent has no provider profile yet — they have not been vetted.
    const rookieUser = await newUser(t, { roles: ["agent"], name: "New Agent" });
    const rookie = await as(t, rookieUser._id);
    const everything = { capabilities: ["handover" as const, "intake" as const, "delivery" as const, "pickup" as const, "storage" as const] };
    await expect(rookie.mutation(api.partner.updateProfile, everything)).rejects.toThrow(/NOT_A_PROVIDER/);
    expect((await get(t, rookieUser._id)).providerProfile).toBeUndefined();
    expect((await rookie.query(api.payouts.ratePreview, {})).rates).toEqual([]);
    // The rate preview is the caller's own: it takes nobody's id.
    await expect(rookie.query(api.payouts.ratePreview, { providerUserId: (await demoUser(t, "agent"))._id } as never)).rejects.toThrow();

    // An applicant awaiting approval cannot switch themself on.
    const applicantUser = await newUser(t, { roles: ["agent"], name: "Applicant", providerProfile: { type: "agent", capabilities: ["handover"], ratingAvg: 0, ratingCount: 0, status: "pending" } });
    const applicant = await as(t, applicantUser._id);
    await applicant.mutation(api.partner.updateProfile, { paused: false });
    expect((await get(t, applicantUser._id)).providerProfile?.status).toBe("pending");
    await expect(applicant.mutation(api.partner.updateProfile, everything)).rejects.toThrow(/CAPABILITY_NOT_APPROVED/);

    // The shared demo agent's profile is as seeded for every visitor: it cannot be paused or narrowed.
    const demoAgent = await demoUser(t, "agent");
    await expect((await asDemo(t, "agent")).mutation(api.partner.updateProfile, { paused: true })).rejects.toThrow(/DEMO_ACCOUNT_RESTRICTED/);
    await expect((await asDemo(t, "agent")).mutation(api.partner.updateProfile, { capabilities: ["handover"] })).rejects.toThrow(/DEMO_ACCOUNT_RESTRICTED/);
    expect((await get(t, demoAgent._id)).providerProfile).toEqual(demoAgent.providerProfile);

    // An approved agent chooses among what they were approved for — and keeps their node and node duties.
    const agentUser = await newUser(t, { roles: ["agent"], name: "Approved Agent", providerProfile: demoAgent.providerProfile });
    const agent = await as(t, agentUser._id);
    const before = agentUser.providerProfile!;
    expect(before.homeNodeId).toBeDefined();
    await expect(agent.mutation(api.partner.updateProfile, { capabilities: ["handover", "pickup"] })).rejects.toThrow(/CAPABILITY_NOT_APPROVED/);
    await agent.mutation(api.partner.updateProfile, { capabilities: ["handover"], vehicle: "cargo bike" });
    const after = (await get(t, agentUser._id)).providerProfile!;
    expect(after.homeNodeId).toBe(before.homeNodeId);
    expect(after.status).toBe("active");
    expect(after.vehicle).toBe("cargo bike");
    expect([...after.capabilities].sort()).toEqual(["dispenser", "handover", "receiver"]);
    expect([after.ratingAvg, after.ratingCount]).toEqual([before.ratingAvg, before.ratingCount]);
    // They can take back what they switched off, because it was approved…
    await agent.mutation(api.partner.updateProfile, { capabilities: ["handover", "intake", "delivery", "storage"] });
    expect([...(await get(t, agentUser._id)).providerProfile!.capabilities].sort()).toEqual(["delivery", "dispenser", "handover", "intake", "receiver", "storage"]);
    // …and the node station still knows them.
    expect((await agent.query(api.fulfilment.nodeContext, {})).node?._id).toBe(before.homeNodeId);
  });
});
