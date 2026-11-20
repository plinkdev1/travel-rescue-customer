/**
 * E5 deposit lifecycle — routed through the tenant's active provider, keyless
 * (test mode) against the seed.
 */
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { as, asDemo, day, demoUser, newBackend, secondTenant, type Backend } from "./test.setup";

const DAY = 24 * 60 * 60 * 1000;

async function seeded() {
  const t = newBackend();
  const res = await t.mutation(internal.seed.run, {});
  return { t, res };
}

async function freshReservation(t: Backend, res: any) {
  const customer = (await demoUser(t, "customer"));
  const tiers = await t.query(api.catalogue.listTiers, {});
  const lisbon = res.regions.lisbon as Id<"serviceRegions">;
  const spots = await t.query(api.spots.nearby, { regionId: lisbon });
  const start = day(30);
  const out = await (await as(t, customer._id)).mutation(api.reservations.createReservation, {
    tierId: tiers[1]._id,
    startAt: start,
    endAt: start + 2 * DAY,
    fulfillmentMode: "spot_pickup",
    spotId: spots[0]._id });
  return out;
}

describe("E5 — deposit lifecycle via the active provider", () => {
  test("createReservation charges + holds through the active provider (test mode)", async () => {
    const { t, res } = await seeded();
    const out = await freshReservation(t, res);
    expect(out.mode).toBe("test");
    expect(out.provider).toBe("lemonsqueezy");

    const lc = await (await asDemo(t, "customer")).query(api.payments.lifecycle, { reservationId: out.reservationId });
    expect(lc.provider).toBe("lemonsqueezy");
    expect(lc.merchantOfRecord).toBe(true);
    expect(lc.depositState).toBe("held");
    // Refs carry the provider + test tag (adapter), not a hard-coded provider.
    const charge = lc.ledger.find((l) => l.type === "rental");
    expect(charge?.providerRef).toContain("lemonsqueezy");
    expect(charge?.providerRef).toContain("test");
  });

  test("captureDeposit settles the hold; double-capture is rejected", async () => {
    const { t, res } = await seeded();
    const out = await freshReservation(t, res);
    const adminId = await t.run(async (ctx: any) =>
      (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("admin"))._id,
    );

    const cap = await (await as(t, adminId)).mutation(api.payments.captureDeposit, { reservationId: out.reservationId });
    expect(cap.ok).toBe(true);
    const lc = await (await as(t, adminId)).query(api.payments.lifecycle, { reservationId: out.reservationId });
    expect(lc.depositState).toBe("captured");

    await expect(
      (await as(t, adminId)).mutation(api.payments.captureDeposit, { reservationId: out.reservationId }),
    ).rejects.toThrow();
  });

  test("admin.releaseDeposit routes through the active provider + is idempotent", async () => {
    const { t, res } = await seeded();
    const out = await freshReservation(t, res);
    const adminId = await t.run(async (ctx: any) =>
      (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("admin"))._id,
    );

    const rel = await (await as(t, adminId)).mutation(api.admin.releaseDeposit, { reservationId: out.reservationId });
    expect(rel.provider).toBe("lemonsqueezy");
    const lc = await (await as(t, adminId)).query(api.payments.lifecycle, { reservationId: out.reservationId });
    expect(lc.depositState).toBe("released");

    // Can't release twice, and can't capture after release.
    await expect(
      (await as(t, adminId)).mutation(api.admin.releaseDeposit, { reservationId: out.reservationId }),
    ).rejects.toThrow();
    await expect(
      (await as(t, adminId)).mutation(api.payments.captureDeposit, { reservationId: out.reservationId }),
    ).rejects.toThrow();
  });

  test("a non-admin cannot capture or release a deposit", async () => {
    const { t, res } = await seeded();
    const out = await freshReservation(t, res);
    const customer = await asDemo(t, "customer");
    await expect(customer.mutation(api.payments.captureDeposit, { reservationId: out.reservationId })).rejects.toThrow(/FORBIDDEN/);
    await expect(customer.mutation(api.admin.releaseDeposit, { reservationId: out.reservationId })).rejects.toThrow(/FORBIDDEN/);
    // Nor can someone who is not signed in at all.
    await expect(t.mutation(api.payments.captureDeposit, { reservationId: out.reservationId })).rejects.toThrow(/UNAUTHENTICATED/);
  });

  test("the ledger of a booking is for its customer and the back office — nobody else", async () => {
    const { t, res } = await seeded();
    const out = await freshReservation(t, res);
    await expect(t.query(api.payments.lifecycle, { reservationId: out.reservationId })).rejects.toThrow(/UNAUTHENTICATED/);
    // A driver or an agent with no part in this booking.
    for (const role of ["driver", "servicer"] as const) {
      await expect((await asDemo(t, role)).query(api.payments.lifecycle, { reservationId: out.reservationId })).rejects.toThrow(/NOT_FOUND/);
    }
    // An administrator of another tenant.
    const other = await secondTenant(t);
    await expect((await as(t, other.adminId)).query(api.payments.lifecycle, { reservationId: out.reservationId })).rejects.toThrow(/NOT_FOUND/);
    await expect((await as(t, other.adminId)).mutation(api.payments.captureDeposit, { reservationId: out.reservationId })).rejects.toThrow(/NOT_FOUND/);
  });

  test("a capture is bounded by the hold", async () => {
    const { t, res } = await seeded();
    const out = await freshReservation(t, res);
    const admin = await asDemo(t, "admin");
    for (const bad of [0, -1, 0.5, Number.NaN, out.depositMinor + 1]) {
      await expect(admin.mutation(api.payments.captureDeposit, { reservationId: out.reservationId, amountMinor: bad })).rejects.toThrow();
    }
    const captured = await admin.mutation(api.payments.captureDeposit, { reservationId: out.reservationId, amountMinor: 1000 });
    expect(captured.amountMinor).toBe(1000);
  });
});
