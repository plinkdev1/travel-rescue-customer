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

  test("email sign-in creates a real user + session; currentUser resolves it", async () => {
    const t = await seeded();
    const out = await t.mutation(api.auth.signInWithEmail, { email: "New.Traveller@Example.com" });
    expect(out.token).toMatch(/^sess_/);
    expect(out.user.email).toBe("new.traveller@example.com");
    expect(out.user.roles).toContain("customer");

    const me = await t.query(api.auth.currentUser, { token: out.token });
    expect(me?._id).toBe(out.user._id);
    expect(me?.sessionMethod).toBe("email");

    // Signing in again with the same email reuses the user (no duplicate).
    const again = await t.mutation(api.auth.signInWithEmail, { email: "new.traveller@example.com" });
    expect(again.user._id).toBe(out.user._id);
    expect(again.token).not.toBe(out.token); // fresh session token
  });

  test("invalid email is rejected", async () => {
    const t = await seeded();
    await expect(t.mutation(api.auth.signInWithEmail, { email: "not-an-email" })).rejects.toThrow();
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
    const out = await t.mutation(api.auth.signInStaff, { email: "demo.admin@rebound.app" });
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
