import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { as, demoUser, seeded } from "./test.setup";

async function setup() {
  const t = await seeded();
  const servicer = (await demoUser(t, "servicer"));
  const driver = (await demoUser(t, "driver"));
  const customer = (await demoUser(t, "customer"));
  return { t, servicer, driver, customer };
}

describe("servicer + driver flows", () => {
  test("servicer inspects → completes (RBAC-gated) → payout + kit decision", async () => {
    const { t, servicer, customer } = await setup();
    const job = (await (await as(t, servicer._id)).query(api.servicer.queue, {}))[0];
    expect(job).toBeTruthy();

    // A non-servicer cannot service.
    await expect(
      (await as(t, customer._id)).mutation(api.servicer.startJob, { jobId: job._id }),
    ).rejects.toThrow();

    await (await as(t, servicer._id)).mutation(api.servicer.startJob, { jobId: job._id });
    await (await as(t, servicer._id)).mutation(api.servicer.completeJob, {
      jobId: job._id,
      qualityPassed: true,
      outcome: "laundered_returned" });
    const earn = await (await as(t, servicer._id)).query(api.servicer.earnings, {});
    expect(earn.jobsPaid).toBeGreaterThan(0);
  });

  test("driver accepts + completes a delivery leg → per-leg payout", async () => {
    const { t, driver } = await setup();
    const legs = await (await as(t, driver._id)).query(api.driver.legQueue, {});
    const leg = legs.find((l: any) => l.legType === "delivery") ?? legs[0];
    expect(leg).toBeTruthy();

    await (await as(t, driver._id)).mutation(api.driver.acceptLeg, { reservationId: leg._id });
    await (await as(t, driver._id)).mutation(api.driver.completeLeg, { reservationId: leg._id });
    const earn = await (await as(t, driver._id)).query(api.driver.earnings, {});
    expect(earn.legsPaid).toBeGreaterThan(0);
  });
});
