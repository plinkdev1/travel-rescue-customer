import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { as, demoUser, seeded } from "./test.setup";

describe("tenant deployment config (R6)", () => {
  test("effective defaults, admin can flip shape (reconfigures modes), RBAC + insurance invariant", async () => {
    const t = await seeded();
    const customer = (await demoUser(t, "customer"));
    const staffId = await t.run(async (ctx) => {
      const tenant = (await ctx.db.query("tenants").first())!;
      return ctx.db.insert("users", {
        tenantId: tenant._id, roles: ["owner"], emailVerified: true, phoneVerified: true, authProviders: ["password"],
        locale: "en", marketingOptIn: false, referralCode: "CF-" + Math.random().toString(36).slice(2, 7),
        walletCreditMinor: 0, pushTokens: [], createdAt: Date.now(), name: "Cfg",
      });
    });

    // defaults before any config is set
    const before = await t.query(api.config.effective, {});
    expect(before.deploymentShape).toBe("A_owned_hub");
    expect(before.fulfilmentModes).toContain("order_ahead");

    // a customer cannot reconfigure
    await expect((await as(t, customer._id)).mutation(api.config.setFeatureConfig, { patch: { deploymentShape: "C_central_sealed" } })).rejects.toThrow();

    // staff flips to pure sealed network → modes collapse to instant, concierge off, no code change
    const updated = await (await as(t, staffId)).mutation(api.config.setFeatureConfig, { patch: { deploymentShape: "C_central_sealed", conciergeEnabled: true, protectionIsInsurance: true } });
    expect(updated.fulfilmentModes).toEqual(["instant"]);
    expect(updated.conciergeEnabled).toBe(false);
    expect(updated.protectionIsInsurance).toBe(false); // invariant survives a hostile set

    // persisted + reflected by effective
    const after = await t.query(api.config.effective, {});
    expect(after.deploymentShape).toBe("C_central_sealed");
    expect(after.fulfilmentModes).toEqual(["instant"]);
  });
});
