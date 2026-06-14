/**
 * Auth groundfloor — real session issuance + resolution (Phase 0/2), keyless,
 * against the seed.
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

describe("auth (E: Convex Auth groundfloor)", () => {
  test("providers reports keyless email/demo on + OAuth gated by configured keys", async () => {
    const t = await seeded();
    const p = await t.query(api.auth.providers, {});
    expect(p.emailEnabled).toBe(true);
    expect(p.demoEnabled).toBe(true);
    // Seed leaves auth_google/apple/facebook present but unconfigured.
    expect(p.oauth.every((o) => o.configured === false)).toBe(true);
  });

  test("email sign-in logs in an EXISTING account; unknown email is rejected (no self-signup)", async () => {
    const t = await seeded();
    // The seeded customer can sign in.
    const out = await t.mutation(api.auth.signInWithEmail, { email: "demo.customer@travelrescue.app" });
    expect(out.token).toMatch(/^sess_/);
    expect(out.user.email).toBe("demo.customer@travelrescue.app");
    const me = await t.query(api.auth.currentUser, { token: out.token });
    expect(me?._id).toBe(out.user._id);
    // A stranger's email cannot create access.
    await expect(t.mutation(api.auth.signInWithEmail, { email: "stranger@nowhere.com" })).rejects.toThrow();
  });

  test("invalid email is rejected", async () => {
    const t = await seeded();
    await expect(t.mutation(api.auth.signInWithEmail, { email: "not-an-email" })).rejects.toThrow();
  });

  test("admin provisions an account (only admins/owner can); the new user can then sign in", async () => {
    const t = await seeded();
    const adminId = await t.run(async (ctx: any) =>
      (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("admin"))._id,
    );
    const before = await t.query(api.admin.listUsers, { actorUserId: adminId });
    const created = await t.mutation(api.admin.createUser, {
      actorUserId: adminId,
      email: "New.Staff@Example.com",
      name: "New Staff",
      roles: ["merchant"],
    });
    expect(created.ok).toBe(true);
    const after = await t.query(api.admin.listUsers, { actorUserId: adminId });
    expect(after.length).toBe(before.length + 1);

    // The provisioned user can now sign in by email.
    const signin = await t.mutation(api.auth.signInWithEmail, { email: "new.staff@example.com" });
    expect(signin.user.roles).toContain("merchant");

    // Duplicate email rejected.
    await expect(
      t.mutation(api.admin.createUser, { actorUserId: adminId, email: "new.staff@example.com", name: "Dup", roles: ["customer"] }),
    ).rejects.toThrow();

    // A non-admin (customer) cannot provision accounts.
    const customer = (await t.query(api.users.getDemoCustomer, {}))!;
    await expect(
      t.mutation(api.admin.createUser, { actorUserId: customer._id, email: "x@y.com", name: "X", roles: ["customer"] }),
    ).rejects.toThrow();
  });

  test("demo sign-in resolves the seeded demo customer with a session", async () => {
    const t = await seeded();
    const out = await t.mutation(api.auth.signInDemo, {});
    expect(out.user.isDemo).toBe(true);
    expect(out.user.roles).toContain("customer");
    const me = await t.query(api.auth.currentUser, { token: out.token });
    expect(me?.sessionMethod).toBe("demo");
  });

  test("staff sign-in resolves an existing privileged user; unknown email is rejected", async () => {
    const t = await seeded();
    const out = await t.mutation(api.auth.signInStaff, { email: "demo.admin@travelrescue.app" });
    expect(out.user.roles).toContain("admin");
    const me = await t.query(api.auth.currentUser, { token: out.token });
    expect(me?.roles).toContain("admin");
    // No self-signup for staff.
    await expect(t.mutation(api.auth.signInStaff, { email: "stranger@nowhere.com" })).rejects.toThrow();
  });

  test("signOut invalidates the session; bad token resolves to null", async () => {
    const t = await seeded();
    const out = await t.mutation(api.auth.signInDemo, {});
    await t.mutation(api.auth.signOut, { token: out.token });
    expect(await t.query(api.auth.currentUser, { token: out.token })).toBeNull();
    expect(await t.query(api.auth.currentUser, { token: "sess_bogus" })).toBeNull();
  });
});
