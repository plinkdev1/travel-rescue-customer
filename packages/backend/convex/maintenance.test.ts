/**
 * Housekeeping: the daily sweep (maintenance.ts) and the one-off migrations
 * for a deployment that predates the new sign-in (migrations.ts).
 */
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Doc, Id, TableNames } from "./_generated/dataModel";
import { decryptSecret, integrationContext } from "./lib/secret";
import { as, asDemo, DAY_MS, demoUser, lastEmailTo, newUser, registerAccount, seeded, TEST_PASSWORD, type Backend } from "./test.setup";

afterEach(() => vi.useRealTimers());

const rows = <T extends TableNames>(t: Backend, table: T) => t.run(async (ctx) => (await ctx.db.query(table).collect()) as Doc<T>[]);
const get = <T extends TableNames>(t: Backend, id: Id<T>) => t.run(async (ctx) => (await ctx.db.get(id)) as Doc<T> | null);
const later = (ms: number) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.now() + ms);
};

describe("daily sweep", () => {
  test("a sign-up that was never confirmed is removed after a week; a real account never is", async () => {
    const t = await seeded();
    const before = (await rows(t, "users")).length;
    // Someone starts to sign up and never opens the e-mail.
    const abandoned = await t.mutation(api.auth.customer.signUpWithEmailPassword, { email: "never@example.com", password: TEST_PASSWORD });
    expect(abandoned.success).toBe(true);
    const real = await registerAccount(t, "real@example.com");
    const shell = (await rows(t, "users")).find((u) => u.unverifiedSince !== undefined)!;
    expect(shell).toMatchObject({ roles: ["customer"], emailVerified: false });
    expect(shell.email).toBeUndefined();

    // Not yet: they may still come back to the e-mail.
    later(6 * DAY_MS);
    expect((await t.mutation(internal.maintenance.sweep, {})).accountsRemoved).toBe(0);
    later(2 * DAY_MS);
    expect((await t.mutation(internal.maintenance.sweep, {})).accountsRemoved).toBe(1);
    expect(await get(t, shell._id)).toBeNull();
    expect(await get(t, real.userId)).not.toBeNull();
    expect((await rows(t, "users")).length).toBe(before + 1);
    // The address was never taken by the abandoned attempt.
    vi.useRealTimers();
    expect((await registerAccount(t, "never@example.com")).userId).toBeDefined();
  });

  test("an unconfirmed account that turns out to hold something is kept", async () => {
    const t = await seeded();
    const odd = await newUser(t, { unverifiedSince: Date.now() - 30 * DAY_MS, name: "Odd One" });
    await t.run(async (ctx) => {
      const { _id, _creationTime, ...booking } = (await ctx.db.query("reservations").first())!;
      await ctx.db.insert("reservations", { ...booking, userId: odd._id, qrCode: "RES-ODD" });
    });
    expect((await t.mutation(internal.maintenance.sweep, {})).accountsRemoved).toBe(0);
    const kept = (await get(t, odd._id))!;
    expect(kept.unverifiedSince).toBeUndefined(); // and it is not looked at again
  });

  test("claimed-and-forgotten discount codes and captured development e-mail are cleared", async () => {
    const t = await seeded();
    const customer = await asDemo(t, "customer");
    const code = (await rows(t, "discountCodes"))[0];
    expect((await customer.mutation(api.discounts.claim, { code: code.code })).valid).toBe(true);
    await t.mutation(api.auth.customer.sendEmailMagicLink, { email: "someone@example.com" });
    expect(await lastEmailTo(t, "someone@example.com")).not.toBeNull();
    expect((await rows(t, "discountClaims")).length).toBe(1);

    // An hour later the claim has lapsed: it no longer applies, and the sweep deletes the row.
    later(61 * 60_000);
    expect(await customer.query(api.discounts.mine, {})).toBeNull();
    const first = await t.mutation(internal.maintenance.sweep, {});
    expect(first).toMatchObject({ claimsRemoved: 1, outboxRemoved: 0 });
    expect(await rows(t, "discountClaims")).toEqual([]);
    expect(await lastEmailTo(t, "someone@example.com")).not.toBeNull(); // sign-in mail is kept a week on a development deployment
    later(7 * DAY_MS);
    expect((await t.mutation(internal.maintenance.sweep, {})).outboxRemoved).toBeGreaterThanOrEqual(1);
    expect(await rows(t, "emailOutbox")).toEqual([]);
    // Running it again finds nothing to do.
    expect(await t.mutation(internal.maintenance.sweep, {})).toEqual({ accountsRemoved: 0, claimsRemoved: 0, outboxRemoved: 0, sessionsRemoved: 0 });
  });
});

describe("migrations for a deployment that predates the new sign-in", () => {
  /** Put the seeded backend into the state an older deployment is in. */
  async function olderDeployment(t: Backend) {
    return await t.run(async (ctx) => {
      for (const done of await ctx.db.query("migrations").collect()) await ctx.db.delete(done._id);
      const tenant = (await ctx.db.query("tenants").first())!;
      // A key stored with the retired obfuscation (XOR with a key that was in the source).
      const legacyKey = "rebound-poc-secret-key";
      const secret = "re_test_0123456789abcdef";
      const hex = [...secret].map((c, i) => (c.charCodeAt(0) ^ legacyKey.charCodeAt(i % legacyKey.length)).toString(16).padStart(2, "0")).join("");
      const resend = (await ctx.db.query("integrations").withIndex("by_tenant_service", (q) => q.eq("tenantId", tenant._id).eq("service", "resend")).unique())!;
      await ctx.db.patch(resend._id, { secretCiphertext: `enc:${hex}` });
      // Sign-in credentials used to be rows in the integrations table.
      await ctx.db.insert("integrations", { tenantId: tenant._id, service: "auth_google", label: "Google sign-in", enabled: true, mode: "test", updatedAt: Date.now() });
      // Accounts that an administrator created, signed in to by typing an e-mail address.
      const legacy = (roles: Doc<"users">["roles"], name: string, email: string, extra: Partial<Doc<"users">> = {}) =>
        ctx.db.insert("users", {
          tenantId: tenant._id, roles, name, email, emailVerified: true, phoneVerified: false, authProviders: ["email"], locale: "en", marketingOptIn: false,
          referralCode: `LEGACY-${name.toUpperCase()}`, walletCreditMinor: 0, pushTokens: [], createdAt: Date.now() - 100 * DAY_MS, ...extra,
        });
      const admin = await legacy(["admin"], "Lena", "Lena@Old.example", { customRoleKeys: undefined });
      const driver = await legacy(["customer", "driver"], "Dario", "dario@old.example", {
        providerProfile: { type: "driver", capabilities: ["delivery"], ratingAvg: 4.7, ratingCount: 30, status: "active" },
      });
      const customer = await legacy(["customer"], "Carl", "carl@old.example", { walletCreditMinor: 900 });
      const spot = (await ctx.db.query("spots").collect()).find((s) => s.tenantId === tenant._id)!;
      const previousOwner = spot.ownerUserId;
      await ctx.db.patch(spot._id, { ownerUserId: driver });
      // A file that a record already points at, from before files had owners.
      const avatar = await ctx.storage.store(new Blob(["old avatar"], { type: "image/png" }));
      await ctx.db.patch(customer, { avatarStorageId: avatar });
      return { tenantId: tenant._id, secret, resendId: resend._id, admin, driver, customer, spotId: spot._id, previousOwner, avatar };
    });
  }

  test("keys are re-encrypted, files gain an owner, and staff accounts become invitations — once", async () => {
    const t = await seeded();
    const old = await olderDeployment(t);

    const result = await t.mutation(internal.migrations.run, {});
    expect(result.upToDate).toBe(false);
    expect(result.ran).toEqual({
      "secrets.reencrypt": { reencrypted: 1, signInRowsRemoved: 1 },
      "files.adoptExisting": { adopted: 1 },
      "accounts.legacyStaffToInvitations": { invited: 2 },
    });

    // 1. The key now opens only with the deployment's secrets key, for this tenant and service.
    const stored = (await get(t, old.resendId))!.secretCiphertext!;
    expect(stored.startsWith("v2.")).toBe(true);
    expect(await decryptSecret(stored, integrationContext(old.tenantId, "resend"))).toBe(old.secret);
    expect((await rows(t, "integrations")).some((i) => i.service.startsWith("auth_"))).toBe(false);

    // 2. The old avatar has an owner, so the clean-up of abandoned uploads leaves it alone.
    expect((await rows(t, "files")).find((f) => f.storageId === old.avatar)).toMatchObject({ ownerUserId: old.customer, purpose: "avatar", attachedTo: { table: "users", id: old.customer } });
    later(3 * DAY_MS);
    expect((await t.mutation(internal.storage.removeOrphans, {})).removed).toBe(0);
    vi.useRealTimers();

    // 3. Staff: the old records hold no authority and cannot be signed in to; invitations wait for the same addresses.
    for (const id of [old.admin, old.driver]) {
      const record = (await get(t, id))!;
      expect(record).toMatchObject({ roles: [], authProviders: [], emailVerified: false });
      expect(record.email).toBeUndefined();
      expect(record.disabledAt).toBeTypeOf("number");
    }
    const invitations = await rows(t, "invitations");
    expect(invitations.map((i) => [i.email, i.roles, i.status, i.sentCount]).sort()).toEqual([
      ["dario@old.example", ["driver"], "pending", 0],
      ["lena@old.example", ["admin"], "pending", 0],
    ]);
    expect(invitations.find((i) => i.email === "dario@old.example")).toMatchObject({ ownsSpotIds: [old.spotId], providerProfile: { type: "driver", ratingAvg: 4.7 } });
    // Plain customers and the demo accounts are untouched.
    expect(await get(t, old.customer)).toMatchObject({ roles: ["customer"], email: "carl@old.example", walletCreditMinor: 900 });
    expect((await demoUser(t, "admin")).roles).toEqual(["admin"]);

    // The administrator creates her own account with the same address, accepts, and is an administrator again.
    const lena = await registerAccount(t, "lena@old.example", "admin");
    expect(lena.userId).not.toBe(old.admin);
    const [mine] = await lena.client.query(api.invitations.mine, {});
    await lena.client.mutation(api.invitations.accept, { invitationId: mine._id });
    expect((await lena.client.query(api.users.me, {}))?.permissions).toEqual(["*"]);
    // She can send Dario his invitation (the migration itself sends no e-mail).
    const pending = (await lena.client.query(api.invitations.list, {})).find((i) => i.email === "dario@old.example")!;
    await lena.client.mutation(api.invitations.resend, { invitationId: pending._id });
    expect((await lastEmailTo(t, "dario@old.example"))!.text).toContain("as a driver");
    const dario = await registerAccount(t, "dario@old.example", "driver");
    await dario.client.mutation(api.invitations.accept, { invitationId: pending._id });
    expect(await get(t, dario.userId)).toMatchObject({ roles: ["customer", "driver"], providerProfile: { type: "driver", status: "active" } });
    expect((await get(t, old.spotId))!.ownerUserId).toBe(dario.userId);

    // Running the migrations again changes nothing.
    expect(await t.mutation(internal.migrations.run, {})).toEqual({ ran: {}, upToDate: true });
    expect((await rows(t, "invitations")).length).toBe(2);
  });

  test("nothing is migrated if the secrets key is missing", async () => {
    const t = await seeded();
    const old = await olderDeployment(t);
    const key = process.env.SECRETS_KEY;
    try {
      delete process.env.SECRETS_KEY;
      await expect(t.mutation(internal.migrations.run, {})).rejects.toThrow(/MIGRATION_FAILED/);
    } finally {
      process.env.SECRETS_KEY = key;
    }
    expect(await rows(t, "migrations")).toEqual([]);
    expect((await get(t, old.resendId))!.secretCiphertext!.startsWith("enc:")).toBe(true);
    expect((await get(t, old.admin))!.roles).toEqual(["admin"]);
    // A stored key in the old format is never used as if it were readable.
    await expect((await as(t, (await newUser(t, { roles: ["owner"] }))._id)).query(api.admin.listIntegrations, {})).resolves.toBeDefined();
  });

  test("a freshly seeded deployment needs none of them", async () => {
    const t = await seeded();
    const result = await t.mutation(internal.migrations.run, {});
    expect(result.ran).toEqual({
      "secrets.reencrypt": { reencrypted: 0, signInRowsRemoved: 0 },
      "accounts.legacyStaffToInvitations": { invited: 0 },
    });
    expect(await t.mutation(internal.migrations.run, {})).toEqual({ ran: {}, upToDate: true });
  });
});
