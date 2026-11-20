/**
 * Observability — the tenant's operational error feed.
 */
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { logError } from "./lib/observe";
import { as, asDemo, secondTenant, seeded } from "./test.setup";

describe("observability — error feed", () => {
  test("a tenant's staff see their tenant's recent errors — not the platform's, not another tenant's", async () => {
    const t = await seeded();
    const other = await secondTenant(t);
    const tenantId = await t.run(async (ctx) => (await ctx.db.query("tenants").first())!._id);

    await t.run(async (ctx) => {
      await logError(ctx, { scope: "payments.capture", message: "gateway timeout", level: "error", tenantId, meta: { code: 504 } });
      await logError(ctx, { scope: "platform.deploy", message: "platform-level problem", level: "error" });
      await logError(ctx, { scope: "payments.capture", message: "someone else's problem", level: "error", tenantId: other.tenantId });
    });

    const feed = await (await asDemo(t, "admin")).query(api.admin.listErrorsWindowed, { windowDays: 7 });
    expect(feed.map((e) => e.message)).toEqual(["gateway timeout"]);
    expect(feed[0]).toMatchObject({ scope: "payments.capture", level: "error" });
    expect((await (await as(t, other.adminId)).query(api.admin.listErrorsWindowed, {})).map((e) => e.message)).toEqual(["someone else's problem"]);

    // non-staff cannot read the feed
    await expect((await asDemo(t, "customer")).query(api.admin.listErrorsWindowed, { windowDays: 7 })).rejects.toThrow(/FORBIDDEN/);
    await expect(t.query(api.admin.listErrorsWindowed, {})).rejects.toThrow(/UNAUTHENTICATED/);
  });
});
