/**
 * TEMPORARY security-audit reproduction (deleted before the audit finishes).
 * Session / identity model: issuance, storage, expiry, revocation, throttling,
 * and what survives account erasure. Attack steps use the PUBLIC api only.
 */
import { convexTest } from "convex-test";
import { describe, expect, test, vi } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

async function seeded() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.run, {});
  return t;
}
const rows = (t: any, table: string) => t.run(async (ctx: any) => ctx.db.query(table).collect());

describe("AUDIT session-1: sign-in throttle", () => {
  test("failed attempts are never recorded (the throw rolls the insert back) -> unlimited e-mail enumeration", async () => {
    const t = await seeded();
    // 60 guesses against ONE identifier: limit is documented as 8 / 5 min.
    for (let i = 0; i < 60; i++) {
      await expect(t.mutation(api.auth.signInWithEmail, { email: "nobody@nowhere.test" })).rejects.toThrow(/NO_ACCOUNT/);
    }
    expect((await rows(t, "authAttempts")).length).toBe(0);

    // The distinct error is an existence oracle: known vs unknown e-mail.
    let err: any;
    try { await t.mutation(api.auth.signInWithEmail, { email: "probe@nowhere.test" }); } catch (e) { err = e; }
    expect(JSON.stringify(err.data ?? String(err))).toContain("NO_ACCOUNT");
    const ok: any = await t.mutation(api.auth.signInWithEmail, { email: "demo.merchant@travelrescue.app" });
    expect(ok.token).toMatch(/^sess_/); // an existing e-mail = a session. No password, link or code.
  });

  test("what the throttle DOES count is successful sign-ins -> anyone can lock a known account out (after taking 8 sessions for it)", async () => {
    const t = await seeded();
    const stolen: string[] = [];
    for (let i = 0; i < 8; i++) {
      const s: any = await t.mutation(api.auth.signInWithEmail, { email: "demo.customer@travelrescue.app" });
      stolen.push(s.token);
    }
    expect(new Set(stolen).size).toBe(8);
    // The real customer now cannot sign in for the window...
    await expect(t.mutation(api.auth.signInWithEmail, { email: "demo.customer@travelrescue.app" })).rejects.toThrow(/TOO_MANY_ATTEMPTS/);
    // ...while the attacker's 8 sessions stay valid, and the staff path has its own separate bucket.
    expect(((await t.query(api.auth.currentUser, { token: stolen[0] })) as any).email).toBe("demo.customer@travelrescue.app");
    const viaStaff: any = await t.mutation(api.auth.signInStaff, { email: "demo.customer@travelrescue.app" });
    expect(viaStaff.user.roles).toEqual(["customer"]); // signInStaff does not require a staff role either
    // Demo sign-in is not throttled at all and has no session cap.
    for (let i = 0; i < 50; i++) await t.mutation(api.auth.signInDemo, { role: "admin" });
    const sessions = await rows(t, "sessions");
    expect(sessions.filter((s: any) => s.method === "demo").length).toBe(50);
  });
});

describe("AUDIT session-2: token storage, expiry, revocation", () => {
  test("bearer token is stored verbatim; fixed 30-day life; expired rows are never purged; no revoke-all", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-11-20T00:00:00Z"));
      const t = await seeded();
      const a: any = await t.mutation(api.auth.signInDemo, { role: "admin" });
      const b: any = await t.mutation(api.auth.signInDemo, { role: "admin" });
      console.log("[audit token sample]", a.token);
      expect(a.token).toMatch(/^sess_[0-9a-z]+_[0-9a-z]+$/);

      // Plaintext at rest: whoever can read the table (dashboard, export, backup, a leaky query) has live sessions.
      const stored = await rows(t, "sessions");
      expect(stored.map((s: any) => s.token)).toContain(a.token);
      expect(stored[0].expiresAt - stored[0].createdAt).toBe(30 * 24 * 60 * 60 * 1000);

      // signOut kills exactly one token; the other session of the same user lives on.
      await t.mutation(api.auth.signOut, { token: a.token });
      expect(await t.query(api.auth.currentUser, { token: a.token })).toBeNull();
      expect(((await t.query(api.auth.currentUser, { token: b.token })) as any).roles).toContain("admin");

      // Not sliding: using the session does not extend it; after 30d+1ms it is dead but the row stays forever.
      vi.setSystemTime(new Date("2026-12-20T00:00:00.001Z"));
      expect(await t.query(api.auth.currentUser, { token: b.token })).toBeNull();
      expect((await rows(t, "sessions")).length).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  test("the session is decorative for authorization: privileged calls succeed with NO session, and fail-closed info leaks roles", async () => {
    const t = await seeded();
    const admin: any = await t.query(api.admin.getDemoAdmin, {});
    const customer: any = await t.query(api.users.getDemoCustomer, {});
    expect((await rows(t, "sessions")).length).toBe(0);
    // Works with zero sessions in existence.
    expect(((await t.query(api.admin.listIntegrations, { actorUserId: admin._id })) as any[]).length).toBe(10);
    // Role oracle: the FORBIDDEN error returns the roles of whatever user id was supplied.
    let err: any;
    try { await t.query(api.admin.listUsers, { actorUserId: customer._id }); } catch (e) { err = e; }
    const data = typeof err.data === "string" ? JSON.parse(err.data) : err.data;
    expect(data.code).toBe("FORBIDDEN");
    expect(data.roles).toEqual(["customer"]);
    expect(data.required).toBe("users:manage");
  });
});

describe("AUDIT session-3: erasure does not revoke authority", () => {
  test("a deleted (tombstoned) admin id is still a valid actor, and demo sign-in still issues sessions for it", async () => {
    const t = await seeded();
    const s: any = await t.mutation(api.auth.signInWithEmail, { email: "demo.admin@travelrescue.app" });
    const adminId = s.user._id;
    const del: any = await t.mutation(api.privacy.deleteMyAccount, { token: s.token });
    expect(del.ok).toBe(true);
    const tomb = await t.run(async (ctx: any) => ctx.db.get(adminId));
    expect(tomb.name).toBe("Deleted user");
    expect(tomb.deletedAt).toBeTruthy();
    expect(tomb.roles).toEqual(["admin"]); // roles (and customRoleKeys / providerProfile) survive erasure

    // Still passes every RBAC guard.
    const users: any[] = await t.query(api.admin.listUsers, { actorUserId: adminId });
    expect(users.length).toBe(8);
    const created: any = await t.mutation(api.admin.createUser, { actorUserId: adminId, email: "ghost@evil.test", name: "Ghost", roles: ["owner"] });
    expect(created.ok).toBe(true);
    // And a fresh session can be issued for the erased account.
    const again: any = await t.mutation(api.auth.signInDemo, { role: "admin" });
    expect(again.user._id).toBe(adminId);
    expect(again.user.name).toBe("Deleted user");
  });

  test("GDPR: account takeover by e-mail -> export + destructive delete; and erasure leaves PII behind", async () => {
    const t = await seeded();
    const admin: any = await t.query(api.admin.getDemoAdmin, {});
    // Provision a real-looking customer the normal way (admin.createUser writes the e-mail into the audit log).
    const made: any = await t.mutation(api.admin.createUser, { actorUserId: admin._id, email: "jane.doe@private.test", name: "Jane Doe", roles: ["customer"] });
    const uid = made.userId;
    // Jane has data the erasure does not know about.
    await t.run(async (ctx: any) => {
      const tenant = await ctx.db.query("tenants").first();
      const res = (await ctx.db.query("reservations").collect())[0];
      await ctx.db.patch(uid, { phone: "+351 912 345 678" });
      const blob = await ctx.storage.store(new Blob(["selfie"], { type: "image/png" }));
      await ctx.db.patch(uid, { avatarStorageId: blob });
      await ctx.db.insert("addresses", { userId: uid, label: "Home", formatted: "1 Private Road, Lisbon", geo: { lat: 1, lng: 2 }, isDefault: true });
      await ctx.db.insert("protectionClaims", { tenantId: tenant._id, reservationId: res._id, userId: uid, type: "lost", amountClaimedMinor: 100, evidencePhotoIds: ["https://img.test/jane-passport.jpg"], status: "open", createdAt: Date.now() });
      await ctx.db.insert("reports", { tenantId: tenant._id, reporterUserId: uid, subjectType: "user", subjectId: "x", reason: "harassment", note: "He has my number +351 912 345 678", status: "open", createdAt: Date.now() });
    });

    // Attacker: knows only the e-mail (it is in admin.listUsers, which is itself open — see anon-1).
    const s: any = await t.mutation(api.auth.signInWithEmail, { email: "jane.doe@private.test" });
    const dump: any = await t.query(api.privacy.exportMyData, { token: s.token });
    expect(dump.user.phone).toBe("+351 912 345 678");
    expect(dump.addresses[0].formatted).toBe("1 Private Road, Lisbon");
    // Export is incomplete: no claims, reports, chat messages, referrals, payouts.
    expect(Object.keys(dump).sort()).toEqual(["addresses", "blocks", "exportedAt", "favorites", "notifications", "payments", "reservations", "reviews", "subscriptions", "ugcShares", "user"]);

    const del: any = await t.mutation(api.privacy.deleteMyAccount, { token: s.token });
    expect(del.ok).toBe(true);
    expect((await rows(t, "addresses")).some((a: any) => a.userId === uid)).toBe(false);

    // Residual personal data after "erasure":
    const audit = await rows(t, "auditLogs");
    expect(JSON.stringify(audit)).toContain("jane.doe@private.test"); // audit metadata
    const attempts = await rows(t, "authAttempts");
    expect(JSON.stringify(attempts)).toContain("jane.doe@private.test"); // throttle key
    expect((await rows(t, "protectionClaims")).some((c: any) => c.userId === uid && c.evidencePhotoIds[0].includes("passport"))).toBe(true);
    expect((await rows(t, "reports")).some((r: any) => r.reporterUserId === uid && r.note.includes("912 345 678"))).toBe(true);
    const blobs = await t.run(async (ctx: any) => ctx.db.system.query("_storage").collect());
    expect(blobs.length).toBe(1); // avatar file is unlinked from the user row but never deleted from storage
  });
});
