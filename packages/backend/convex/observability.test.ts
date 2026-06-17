/**
 * Observability error feed + the opsSnapshot token gate.
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import { logError } from "./lib/observe";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

async function seeded() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.run, {});
  return t;
}

describe("observability — error feed", () => {
  test("logError writes; listErrorsWindowed returns it (staff-gated, windowed)", async () => {
    const t = await seeded();
    const adminId = await t.run(async (ctx: any) => (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("admin"))._id);

    await t.run(async (ctx: any) => {
      await logError(ctx, { scope: "payments.capture", message: "gateway timeout", level: "error", meta: { code: 504 } });
    });

    const feed = await t.query(api.admin.listErrorsWindowed, { actorUserId: adminId, windowDays: 7 });
    expect(feed.length).toBeGreaterThanOrEqual(1);
    expect(feed[0].scope).toBe("payments.capture");
    expect(feed[0].level).toBe("error");

    // non-staff cannot read the feed
    const customer = (await t.query(api.users.getDemoCustomer, {}))!;
    await expect(t.query(api.admin.listErrorsWindowed, { actorUserId: customer._id, windowDays: 7 })).rejects.toThrow();
  });
});

describe("opsSnapshot token gate", () => {
  test("accepts a token arg; open when no deployment secret is set", async () => {
    const t = await seeded();
    const snap = await t.query(api.metrics.opsSnapshot, { token: "anything" });
    expect(snap.tenants.length).toBeGreaterThan(0); // no OPS_METRICS_TOKEN in tests → open
  });
});
