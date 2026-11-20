/**
 * Users & access (Admin): looking at accounts, changing roles, disabling,
 * ending sessions, approving providers.
 */
import { describe, expect, test } from "vitest";
import { sessionIdentity } from "@convex-dev/auth/test";
import { api, components } from "./_generated/api";
import type { Doc, Id, TableNames } from "./_generated/dataModel";
import { as, asDemo, codeFrom, demoUser, lastEmailTo, newUser, registerAccount, secondTenant, seeded, TEST_PASSWORD, type Backend } from "./test.setup";

const rows = <T extends TableNames>(t: Backend, table: T) => t.run(async (ctx) => (await ctx.db.query(table).collect()) as Doc<T>[]);
const get = <T extends TableNames>(t: Backend, id: Id<T>) => t.run(async (ctx) => (await ctx.db.get(id)) as Doc<T>);
const sessionsOf = (t: Backend, userId: Id<"users">) => t.run(async (ctx) => ctx.runQuery(components.auth.public.listSessions, { userId }));

async function staff(t: Backend) {
  const ownerUser = await newUser(t, { roles: ["owner"], name: "Olivia Owner" });
  const adminUser = await newUser(t, { roles: ["admin"], name: "Adam Admin" });
  return { ownerUser, adminUser, owner: await as(t, ownerUser._id), admin: await as(t, adminUser._id) };
}

describe("users & access", () => {
  test("the list shows who has what — without contact details beyond the e-mail, and nothing secret", async () => {
    const t = await seeded();
    const { owner } = await staff(t);
    const person = await registerAccount(t, "listed@example.com");
    await person.client.mutation(api.users.updateProfile, { name: "Lisa Listed", phone: "+351911222333" });

    const list = await owner.query(api.admin.listUsers, {});
    const row = list.find((u) => u._id === person.userId)!;
    expect(row).toMatchObject({ name: "Lisa Listed", email: "listed@example.com", roles: ["customer"], status: "active", isDemo: false, isWalkIn: false, hasProviderProfile: false });
    expect(Object.keys(row).sort()).toEqual(["_id", "createdAt", "customRoleKeys", "email", "hasProviderProfile", "isDemo", "isWalkIn", "lastSignInAt", "name", "roles", "status"]);
    const serialised = JSON.stringify(list);
    for (const secret of ["+351911222333", "pushTokens", "stripeCustomerId", "walletCreditMinor", "referralCode", person.tokens.refreshToken]) {
      expect(serialised).not.toContain(secret);
    }
    // One account in detail: the phone number and how they sign in — for whoever manages users.
    const detail = await owner.query(api.admin.getUser, { userId: person.userId });
    expect(detail).toMatchObject({ phone: "+351911222333", signInMethods: ["emailPassword"], sessions: { count: 1 } });
    // Paged, newest first.
    const page = await owner.query(api.admin.listUsersPaged, { paginationOpts: { numItems: 3, cursor: null } });
    expect(page.page).toHaveLength(3);
    expect(page.isDone).toBe(false);

    await expect(person.client.query(api.admin.listUsers, {})).rejects.toThrow(/FORBIDDEN/);
    await expect(person.client.query(api.admin.getUser, { userId: person.userId })).rejects.toThrow(/FORBIDDEN/);
    const other = await secondTenant(t);
    await expect((await as(t, other.adminId)).query(api.admin.getUser, { userId: person.userId })).rejects.toThrow(/NOT_FOUND/);
  });

  test("roles are changed within the manager's own authority, never on oneself, and are honoured at once", async () => {
    const t = await seeded();
    const { owner, admin, ownerUser, adminUser } = await staff(t);
    const person = await registerAccount(t, "promoted@example.com");
    await owner.mutation(api.admin.saveRole, { key: "refund_desk", name: "Refund desk", permissions: ["reservations:read_all", "reservations:refund"] });

    // A custom role is assigned and takes effect on the person's very next call.
    await expect(person.client.query(api.admin.listReservations, {})).rejects.toThrow(/FORBIDDEN/);
    await admin.mutation(api.admin.setUserRoles, { userId: person.userId, roles: ["customer"], customRoleKeys: ["refund_desk"] });
    expect((await person.client.query(api.admin.listReservations, {})).length).toBeGreaterThan(0);
    expect((await person.client.query(api.users.me, {}))?.permissions).toEqual(["reservations:read_all", "reservations:refund"]);
    await expect(person.client.query(api.admin.listIntegrations, {})).rejects.toThrow(/FORBIDDEN/);
    // …and is gone as fast.
    await admin.mutation(api.admin.setUserRoles, { userId: person.userId, roles: ["customer"] });
    await expect(person.client.query(api.admin.listReservations, {})).rejects.toThrow(/FORBIDDEN/);

    // Limits.
    await expect(admin.mutation(api.admin.setUserRoles, { userId: person.userId, roles: ["owner"] })).rejects.toThrow(/ROLE_NOT_GRANTABLE/);
    await expect(admin.mutation(api.admin.setUserRoles, { userId: ownerUser._id, roles: ["customer"] })).rejects.toThrow(/ROLE_NOT_GRANTABLE/); // an admin does not manage an owner
    await expect(admin.mutation(api.admin.setUserRoles, { userId: adminUser._id, roles: ["owner"] })).rejects.toThrow(/CANNOT_MANAGE_SELF/);
    await expect(admin.mutation(api.admin.setUserRoles, { userId: person.userId, roles: [] })).rejects.toThrow(/ROLE_REQUIRED/);
    await expect(admin.mutation(api.admin.setUserRoles, { userId: person.userId, roles: ["customer"], customRoleKeys: ["nope"] })).rejects.toThrow(/ROLE_NOT_FOUND/);
    await expect(admin.mutation(api.admin.setUserRoles, { userId: (await demoUser(t, "driver"))._id, roles: ["customer"] })).rejects.toThrow(/DEMO_ACCOUNT_RESTRICTED/);
    // The shared demo administrator can look, not change.
    await expect((await asDemo(t, "admin")).mutation(api.admin.setUserRoles, { userId: person.userId, roles: ["admin"] })).rejects.toThrow(/DEMO_ACCOUNT_RESTRICTED/);
    // An owner can make an owner, and the tenant can never be left without one.
    await owner.mutation(api.admin.setUserRoles, { userId: adminUser._id, roles: ["owner"] });
    await admin.mutation(api.admin.setUserRoles, { userId: ownerUser._id, roles: ["customer"] }); // Adam, now an owner, steps Olivia down
    expect((await get(t, ownerUser._id)).roles).toEqual(["customer"]);
    const third = await newUser(t, { roles: ["admin"], name: "Third" });
    await expect((await as(t, third._id)).mutation(api.admin.setUserRoles, { userId: adminUser._id, roles: ["admin"] })).rejects.toThrow(/ROLE_NOT_GRANTABLE/);

    // Every change is recorded with what it was and what it became.
    const changes = (await rows(t, "auditLogs")).filter((a) => a.action === "user.set_roles" && a.entityId === person.userId);
    expect(changes.map((a) => a.metadata)).toEqual([
      { before: ["customer"], after: ["customer", "refund_desk"] },
      { before: ["customer", "refund_desk"], after: ["customer"] },
    ]);
  });

  test("a disabled account is out at once, cannot get back in, and returns when enabled", async () => {
    const t = await seeded();
    const { owner } = await staff(t);
    const person = await registerAccount(t, "trouble@example.com");
    const second = await t.mutation(api.auth.customer.signInWithEmailPassword, { email: "trouble@example.com", password: TEST_PASSWORD });
    if (second.status !== "complete") throw new Error("sign-in refused");
    const otherDevice = t.withIdentity(sessionIdentity(second.tokens));
    expect(await sessionsOf(t, person.userId)).toHaveLength(2);

    const disabled = await owner.mutation(api.admin.disableUser, { userId: person.userId, reason: "Chargeback fraud" });
    expect(disabled).toEqual({ ok: true, sessionsEnded: 2 });
    // Every device is signed out…
    expect(await person.client.query(api.users.me, {})).toBeNull();
    await expect(otherDevice.query(api.reservations.listMine, {})).rejects.toThrow(/UNAUTHENTICATED/);
    expect((await t.mutation(api.auth.refreshSession, { refreshToken: second.tokens.refreshToken })).kind).toBe("noSession");
    // …and no way back in works: not the password, not a link.
    await expect(t.mutation(api.auth.customer.signInWithEmailPassword, { email: "trouble@example.com", password: TEST_PASSWORD })).rejects.toThrow(/ACCOUNT_DISABLED/);
    const link = await t.mutation(api.auth.customer.sendEmailMagicLink, { email: "trouble@example.com" });
    if (!link.success) throw new Error("link refused");
    await expect(
      t.mutation(api.auth.customer.signInWithEmailMagicLink, { emailCode: codeFrom((await lastEmailTo(t, "trouble@example.com"))!.text), browserSecret: link.browserSecret }),
    ).rejects.toThrow(/ACCOUNT_DISABLED/);
    expect(await sessionsOf(t, person.userId)).toEqual([]);
    expect(await owner.query(api.admin.getUser, { userId: person.userId })).toMatchObject({ status: "disabled", disabledReason: "Chargeback fraud" });

    await owner.mutation(api.admin.enableUser, { userId: person.userId });
    const back = await t.mutation(api.auth.customer.signInWithEmailPassword, { email: "trouble@example.com", password: TEST_PASSWORD });
    expect(back.status).toBe("complete");

    // Whoever disables must be allowed to manage that account; nobody disables themself or the last owner.
    const { ownerUser } = { ownerUser: (await rows(t, "users")).find((u) => u.name === "Olivia Owner")! };
    await expect(owner.mutation(api.admin.disableUser, { userId: ownerUser._id })).rejects.toThrow(/CANNOT_MANAGE_SELF/);
    const coOwner = await newUser(t, { roles: ["owner"], name: "Co Owner" });
    await owner.mutation(api.admin.disableUser, { userId: coOwner._id });
    await expect((await as(t, coOwner._id, { fresh: true })).query(api.admin.listUsers, {})).rejects.toThrow(/ACCOUNT_DISABLED/);
    await expect(person.client.mutation(api.admin.disableUser, { userId: coOwner._id })).rejects.toThrow(/UNAUTHENTICATED|FORBIDDEN/);
    const actions = (await rows(t, "auditLogs")).filter((a) => a.entityId === person.userId && a.action.startsWith("user.")).map((a) => a.action);
    expect(actions).toEqual(["user.disable", "user.enable"]);
  });

  test("an administrator can sign someone out everywhere without disabling them", async () => {
    const t = await seeded();
    const { owner } = await staff(t);
    const person = await registerAccount(t, "lostphone@example.com");
    for (let i = 0; i < 3; i++) await as(t, person.userId, { fresh: true });
    expect(await owner.mutation(api.admin.endUserSessions, { userId: person.userId })).toEqual({ ok: true, sessionsEnded: 4 });
    expect(await person.client.query(api.users.me, {})).toBeNull();
    // The account itself is untouched: they simply sign in again.
    const again = await t.mutation(api.auth.customer.signInWithEmailPassword, { email: "lostphone@example.com", password: TEST_PASSWORD });
    expect(again.status).toBe("complete");
    expect((await get(t, person.userId)).disabledAt).toBeUndefined();
  });

  test("a provider's approval — type, capabilities, place of work, live or not — is set by the back office", async () => {
    const t = await seeded();
    const { owner } = await staff(t);
    const person = await newUser(t, { roles: ["customer", "agent"], name: "Nora New" });
    const client = await as(t, person._id);
    const node = (await rows(t, "nodes")).find((n) => n.trustTier === "sealed_only")!;
    const other = await secondTenant(t);
    const foreignNode = await t.run(async (ctx) => {
      const { _id, _creationTime, ...rest } = (await ctx.db.query("nodes").first())!;
      return await ctx.db.insert("nodes", { ...rest, tenantId: other.tenantId, legacySpotId: undefined, ownerUserId: undefined });
    });
    const profile = { type: "agent" as const, capabilities: ["handover" as const, "intake" as const, "dispenser" as const], ratingAvg: 5, ratingCount: 999, status: "active" as const, homeNodeId: node._id };

    await expect(client.mutation(api.admin.updateProvider, { userId: person._id, profile })).rejects.toThrow(/FORBIDDEN/);
    await expect(owner.mutation(api.admin.updateProvider, { userId: person._id, profile: { ...profile, homeNodeId: foreignNode } })).rejects.toThrow(/NOT_FOUND/);
    await owner.mutation(api.admin.updateProvider, { userId: person._id, profile });

    const stored = (await get(t, person._id)).providerProfile!;
    expect(stored).toMatchObject({ type: "agent", status: "active", homeNodeId: node._id, capabilities: ["handover", "intake", "dispenser"], approvedCapabilities: ["handover", "intake", "dispenser"] });
    // Ratings come from reviews, not from this form.
    expect([stored.ratingAvg, stored.ratingCount]).toEqual([0, 0]);
    expect((await client.query(api.fulfilment.nodeContext, {})).node?._id).toBe(node._id);
    const listed = (await owner.query(api.admin.listProviders, {})).find((p) => p._id === person._id)!;
    expect(listed).toMatchObject({ name: "Nora New", accountStatus: "active", status: "active", homeNodeName: node.name });
    // Going off duty and back on is the provider's own switch…
    await client.mutation(api.partner.updateProfile, { paused: true });
    expect((await get(t, person._id)).providerProfile?.status).toBe("paused");
    await client.mutation(api.partner.updateProfile, { paused: false });
    expect((await get(t, person._id)).providerProfile?.status).toBe("active");
    // …but a pause set by the back office is a suspension, and only the back office lifts it.
    await owner.mutation(api.admin.updateProvider, { userId: person._id, profile: { ...profile, status: "paused" } });
    await expect(client.mutation(api.partner.updateProfile, { paused: false })).rejects.toThrow(/PAUSED_BY_OPERATOR/);
    expect((await get(t, person._id)).providerProfile).toMatchObject({ status: "paused", pausedByOperator: true });
    await owner.mutation(api.admin.updateProvider, { userId: person._id, profile: { ...profile, status: "active", pausedByOperator: true } });
    const resumed = (await get(t, person._id)).providerProfile!;
    expect(resumed.status).toBe("active");
    expect(resumed.pausedByOperator).toBeUndefined();
  });
});
