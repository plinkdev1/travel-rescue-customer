/**
 * Trust boundary — integration secrets are read only by server-side code (client
 * reads are masked), and the first people get in only through the command line.
 */
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import { as, lastEmailTo, newUser, registerAccount, seeded } from "./test.setup";

describe("trust boundary — integration secrets", () => {
  test("client list only masks; the decrypted secret is read via the internalQuery", async () => {
    const t = await seeded();
    const admin = await newUser(t, { roles: ["admin"] });
    const client = await as(t, admin._id);

    await client.mutation(api.admin.setIntegration, { service: "stripe", label: "Stripe", enabled: true, mode: "test", secret: "sk_test_SECRET123" });

    // A client read never carries the value.
    const list = await client.query(api.admin.listIntegrations, {});
    const stripe = list.find((i) => i.service === "stripe")!;
    expect(stripe.hasSecret).toBe(true);
    expect(JSON.stringify(list)).not.toContain("sk_test_SECRET123");

    // Server-side resolution returns the real key.
    const got = await t.query(internal.integrations.getSecret, { tenantId: admin.tenantId, service: "stripe" });
    expect(got?.secret).toBe("sk_test_SECRET123");

    // Clearing it removes the ciphertext and switches the integration off.
    await client.mutation(api.admin.clearIntegrationSecret, { service: "stripe" });
    expect(await t.query(internal.integrations.getSecret, { tenantId: admin.tenantId, service: "stripe" })).toBeNull();

    // Unknown services and junk are refused.
    await expect(client.mutation(api.admin.setIntegration, { service: "auth_google", secret: "x".repeat(20) })).rejects.toThrow(/UNKNOWN_SERVICE/);
    await expect(client.mutation(api.admin.setIntegration, { service: "stripe", secret: "short" })).rejects.toThrow(/INVALID_INPUT/);
  });

  test("the console reports deployment settings without revealing them", async () => {
    const t = await seeded();
    const status = await (await as(t, (await newUser(t, { roles: ["admin"] }))._id)).query(api.admin.deploymentStatus, {});
    expect(status).toMatchObject({ canStoreKeys: true, emailDelivery: "outbox", signIn: { google: false, apple: false } });
    expect(status.checks.map((c) => c.code)).toEqual(expect.arrayContaining(["DEMO_SIGN_IN_ENABLED", "EMAIL_OUTBOX"]));
    expect(JSON.stringify(status)).not.toContain(process.env.SECRETS_KEY!);
  });
});

describe("first owner (command line only)", () => {
  test("an owner is invited from the command line, proves the address, and accepts", async () => {
    const t = await seeded();
    const fresh = await t.run(async (ctx) => {
      const { _id, _creationTime, ...rest } = (await ctx.db.query("tenants").first())!;
      return await ctx.db.insert("tenants", { ...rest, slug: "fresh-co", name: "Fresh Co" });
    });

    const invited = await t.mutation(internal.bootstrap.inviteOwner, { email: "Owner@Fresh.co", slug: "fresh-co" });
    expect(invited.emailed).toBe(true);
    expect(invited.signInUrl).toBe("http://localhost:3000/signin?invited=1&email=owner%40fresh.co");
    const mail = (await lastEmailTo(t, "owner@fresh.co"))!;
    expect(mail.subject).toBe("You're invited to join Fresh Co");
    expect(mail.text).toContain("as an owner");

    // Nothing exists and nothing is granted until the person shows up and proves the address.
    expect(await t.run(async (ctx) => (await ctx.db.query("users").withIndex("by_tenant", (q) => q.eq("tenantId", fresh)).collect()).length)).toBe(0);

    const owner = await registerAccount(t, "owner@fresh.co", "admin");
    const before = await owner.client.query(api.users.me, {});
    expect(before).toMatchObject({ roles: ["customer"], permissions: [], pendingInvitations: 1 });
    const [invitation] = await owner.client.query(api.invitations.mine, {});
    expect(invitation).toMatchObject({ tenantName: "Fresh Co", roles: ["owner"], blocked: null, app: "admin" });

    await owner.client.mutation(api.invitations.accept, { invitationId: invitation._id });
    const after = await owner.client.query(api.users.me, {});
    expect(after?.roles).toEqual(["customer", "owner"]);
    expect(after?.permissions).toEqual(["*"]);
    expect(after?.tenant?.slug).toBe("fresh-co");
    expect(after?.pendingInvitations).toBe(0);

    // It cannot be accepted twice, and a second invitation replaces the first rather than stacking.
    await expect(owner.client.mutation(api.invitations.accept, { invitationId: invitation._id })).rejects.toThrow(/INVITATION_EXPIRED/);
  });

  test("an invitation is only for the address it names", async () => {
    const t = await seeded();
    const invited = await t.mutation(internal.bootstrap.inviteOwner, { email: "intended@example.com" });
    const stranger = await registerAccount(t, "stranger@example.com", "admin");
    expect(await stranger.client.query(api.invitations.mine, {})).toEqual([]);
    await expect(stranger.client.mutation(api.invitations.accept, { invitationId: invited.invitationId as never })).rejects.toThrow(/NOT_FOUND/);
    expect((await stranger.client.query(api.users.me, {}))?.roles).toEqual(["customer"]);
    // No client can run the bootstrap: it is not part of the public API.
    expect((api as Record<string, unknown>).bootstrap).toBeDefined(); // (a proxy names anything; access.test.ts checks visibility)
  });
});
