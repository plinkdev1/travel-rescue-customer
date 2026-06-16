/**
 * Trust boundary — integration secrets are read only via an internalQuery (client
 * reads are masked), and the first-owner bootstrap is internal-only + idempotent.
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

async function seeded() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.run, {});
  return t;
}

describe("trust boundary — integration secrets", () => {
  test("client list only masks; the decrypted secret is read via the internalQuery", async () => {
    const t = await seeded();
    const adminId = await t.run(async (ctx: any) =>
      (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("admin"))._id,
    );
    const tenantId = await t.run(async (ctx: any) => (await ctx.db.query("tenants").first())._id);

    await t.mutation(api.admin.setIntegration, {
      actorUserId: adminId, service: "stripe", label: "Stripe", enabled: true, mode: "test", secret: "sk_test_SECRET123",
    });

    // A client read never carries the value.
    const list = await t.query(api.admin.listIntegrations, { actorUserId: adminId });
    const stripe = list.find((i: any) => i.service === "stripe")!;
    expect(stripe.hasSecret).toBe(true);
    expect(JSON.stringify(list)).not.toContain("sk_test_SECRET123");

    // Server-side resolution returns the real key.
    const got = await t.query(internal.integrations.getSecret, { tenantId, service: "stripe" });
    expect(got?.secret).toBe("sk_test_SECRET123");
  });
});

describe("first-owner bootstrap (internal-only)", () => {
  test("creates an owner only when none exists; idempotent", async () => {
    const t = await seeded();
    const freshTenantId = await t.run(async (ctx: any) => {
      const tn = (await ctx.db.query("tenants").first())!;
      const { _id, _creationTime, ...rest } = tn;
      return await ctx.db.insert("tenants", { ...rest, slug: "fresh-" + Date.now(), name: "Fresh Co" });
    });
    const ownersOf = async (tid: string) =>
      (await t.run(async (ctx: any) =>
        (await ctx.db.query("users").withIndex("by_tenant", (q: any) => q.eq("tenantId", tid)).collect())
          .filter((u: any) => u.roles.includes("owner")),
      ));

    expect((await ownersOf(freshTenantId)).length).toBe(0);

    const created = await t.mutation(internal.bootstrap.owner, { tenantId: freshTenantId, email: "owner@fresh.co" });
    expect(created.created).toBe(true);

    const again = await t.mutation(internal.bootstrap.owner, { tenantId: freshTenantId, email: "owner@fresh.co" });
    expect(again.created).toBe(false);

    expect((await ownersOf(freshTenantId)).length).toBe(1);
  });
});
