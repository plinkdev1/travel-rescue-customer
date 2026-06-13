import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

async function setup() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.run, {});
  const servicer = (await t.query(api.users.getDemoServicer, {}))!;
  const driver = (await t.query(api.users.getDemoDriver, {}))!;
  const customer = (await t.query(api.users.getDemoCustomer, {}))!;
  return { t, servicer, driver, customer };
}

describe("servicer + driver flows", () => {
  test("servicer inspects → completes (RBAC-gated) → payout + kit decision", async () => {
    const { t, servicer, customer } = await setup();
    const job = (await t.query(api.servicer.queue, { servicerId: servicer._id }))[0];
    expect(job).toBeTruthy();

    // A non-servicer cannot service.
    await expect(
      t.mutation(api.servicer.startJob, { actorServicerId: customer._id, jobId: job._id }),
    ).rejects.toThrow();

    await t.mutation(api.servicer.startJob, { actorServicerId: servicer._id, jobId: job._id });
    await t.mutation(api.servicer.completeJob, {
      actorServicerId: servicer._id,
      jobId: job._id,
      qualityPassed: true,
      outcome: "laundered_returned",
    });
    const earn = await t.query(api.servicer.earnings, { servicerId: servicer._id });
    expect(earn.jobsPaid).toBeGreaterThan(0);
  });

  test("driver accepts + completes a delivery leg → per-leg payout", async () => {
    const { t, driver } = await setup();
    const legs = await t.query(api.driver.legQueue, { driverId: driver._id });
    const leg = legs.find((l: any) => l.legType === "delivery") ?? legs[0];
    expect(leg).toBeTruthy();

    await t.mutation(api.driver.acceptLeg, { actorDriverId: driver._id, reservationId: leg._id });
    await t.mutation(api.driver.completeLeg, { actorDriverId: driver._id, reservationId: leg._id });
    const earn = await t.query(api.driver.earnings, { driverId: driver._id });
    expect(earn.legsPaid).toBeGreaterThan(0);
  });
});
