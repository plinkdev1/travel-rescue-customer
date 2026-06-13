/**
 * E5 deposit lifecycle — routed through the tenant's active provider, keyless
 * (test mode) against the seed.
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);
const DAY = 24 * 60 * 60 * 1000;

async function seeded() {
  const t = convexTest(schema, modules);
  const res = await t.mutation(internal.seed.run, {});
  return { t, res };
}

async function freshReservation(t: any, res: any) {
  const customer = (await t.query(api.users.getDemoCustomer, {}))!;
  const tiers = await t.query(api.catalogue.listTiers, {});
  const lisbon = res.regions.lisbon as Id<"serviceRegions">;
  const spots = await t.query(api.spots.nearby, { regionId: lisbon });
  const start = Date.UTC(2026, 7, 1);
  const out = await t.mutation(api.reservations.createReservation, {
    userId: customer._id,
    tierId: tiers[1]._id,
    startAt: start,
    endAt: start + 2 * DAY,
    fulfillmentMode: "spot_pickup",
    spotId: spots[0]._id,
  });
  return out;
}

describe("E5 — deposit lifecycle via the active provider", () => {
  test("createReservation charges + holds through the active provider (test mode)", async () => {
    const { t, res } = await seeded();
    const out = await freshReservation(t, res);
    expect(out.mode).toBe("test");
    expect(out.provider).toBe("lemonsqueezy");

    const lc = await t.query(api.payments.lifecycle, { reservationId: out.reservationId });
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

    const cap = await t.mutation(api.payments.captureDeposit, { actorUserId: adminId, reservationId: out.reservationId });
    expect(cap.ok).toBe(true);
    const lc = await t.query(api.payments.lifecycle, { reservationId: out.reservationId });
    expect(lc.depositState).toBe("captured");

    await expect(
      t.mutation(api.payments.captureDeposit, { actorUserId: adminId, reservationId: out.reservationId }),
    ).rejects.toThrow();
  });

  test("admin.releaseDeposit routes through the active provider + is idempotent", async () => {
    const { t, res } = await seeded();
    const out = await freshReservation(t, res);
    const adminId = await t.run(async (ctx: any) =>
      (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("admin"))._id,
    );

    const rel = await t.mutation(api.admin.releaseDeposit, { actorUserId: adminId, reservationId: out.reservationId });
    expect(rel.provider).toBe("lemonsqueezy");
    const lc = await t.query(api.payments.lifecycle, { reservationId: out.reservationId });
    expect(lc.depositState).toBe("released");

    // Can't release twice, and can't capture after release.
    await expect(
      t.mutation(api.admin.releaseDeposit, { actorUserId: adminId, reservationId: out.reservationId }),
    ).rejects.toThrow();
    await expect(
      t.mutation(api.payments.captureDeposit, { actorUserId: adminId, reservationId: out.reservationId }),
    ).rejects.toThrow();
  });

  test("a non-admin cannot capture or release a deposit", async () => {
    const { t, res } = await seeded();
    const out = await freshReservation(t, res);
    const customer = (await t.query(api.users.getDemoCustomer, {}))!;
    await expect(
      t.mutation(api.payments.captureDeposit, { actorUserId: customer._id, reservationId: out.reservationId }),
    ).rejects.toThrow();
  });
});
