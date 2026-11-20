/**
 * Regression tests for the November 2026 audit — the session and identity model:
 * how a session is obtained, what is stored, how long it lasts, how it ends,
 * and what an erased account leaves behind.
 *
 * Each test is one attack that was reproduced against the old backend
 * (docs/audit/01-backend-security.md; the original reproductions are in
 * packages/backend/audit-repros/__audit_authz_session.test.ts). Here each one
 * asserts that the attack is refused.
 */
import { afterEach, describe, expect, test, vi } from "vitest";
import { sessionIdentity } from "@convex-dev/auth/test";
import { api, components, internal } from "./_generated/api";
import type { Doc, Id, TableNames } from "./_generated/dataModel";
import { SESSION_LIFETIMES } from "./lib/sessionPolicy";
import schema from "./schema";
import { as, asDemo, codeFrom, DAY_MS, demoUser, lastEmailTo, newUser, registerAccount, seeded, TEST_PASSWORD, type Backend } from "./test.setup";

afterEach(() => vi.useRealTimers());

const rows = <T extends TableNames>(t: Backend, table: T) => t.run(async (ctx) => (await ctx.db.query(table).collect()) as Doc<T>[]);
const sessionsOf = (t: Backend, userId: Id<"users">) => t.run(async (ctx) => ctx.runQuery(components.auth.public.listSessions, { userId }));
/** Every row of every app table, as one string — to look for something that must not be stored. */
async function everythingStored(t: Backend): Promise<string> {
  const tables = Object.keys(schema.tables) as TableNames[];
  return JSON.stringify(await t.run(async (ctx) => Promise.all(tables.map((table) => ctx.db.query(table).collect()))));
}
const claims = (accessToken: string) => JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString()) as { sub: string; iat: number; exp: number };

describe("audit — getting a session", () => {
  test("S1. an address alone opens nothing, and guessing addresses or passwords is slowed", async () => {
    const t = await seeded();
    await registerAccount(t, "known@example.com");

    // There is no sign-in that takes only an e-mail address (the old one did, for any account).
    for (const name of ["signInWithEmail", "signInStaff", "currentUser"]) {
      await expect(t.mutation((api as any).auth[name], { email: "demo.merchant@travelrescue.app" })).rejects.toThrow();
    }
    // The e-mailed link answers the same for an address with an account and one without…
    const known = await t.mutation(api.auth.customer.sendEmailMagicLink, { email: "known@example.com" });
    const unknown = await t.mutation(api.auth.customer.sendEmailMagicLink, { email: "nobody@nowhere.test" });
    expect(Object.keys(known).sort()).toEqual(Object.keys(unknown).sort());
    if (!known.success || !unknown.success) throw new Error("link refused");
    // …and is worth nothing without the mailbox: a guessed code, or the real code in another browser, is refused.
    const guessed = await t.mutation(api.auth.customer.signInWithEmailMagicLink, { emailCode: "000000", browserSecret: known.browserSecret });
    expect(guessed.status).toBe("error");
    const realCode = codeFrom((await lastEmailTo(t, "known@example.com"))!.text);
    const elsewhere = await t.mutation(api.auth.customer.signInWithEmailMagicLink, { emailCode: realCode, browserSecret: "another-browser" });
    expect(elsewhere.status).toBe("error");

    // Password guesses against one account: five, then it is locked for a while —
    // and the failed attempts counted, although each of them "failed".
    for (let i = 0; i < 5; i++) {
      const wrong = await t.mutation(api.auth.customer.signInWithEmailPassword, { email: "known@example.com", password: `wrong password ${i} xyz` });
      expect(wrong).toMatchObject({ status: "error", userError: { error: "INVALID_CREDENTIALS" } });
    }
    const locked = await t.mutation(api.auth.customer.signInWithEmailPassword, { email: "known@example.com", password: TEST_PASSWORD });
    expect(locked).toMatchObject({ status: "error", userError: { error: "RATE_LIMITED" } });

    // Address guesses from one network address: a budget per hour, then refused.
    const scanner = t.withRequestMetadata({ ip: "198.51.100.23", userAgent: "scanner" });
    let answered = 0;
    let limited = false;
    for (let i = 0; i < 80 && !limited; i++) {
      const probe = await scanner.mutation(api.auth.customer.signInWithEmailPassword, { email: `guess${i}@nowhere.test`, password: TEST_PASSWORD });
      if (probe.status === "error" && probe.userError.error === "RATE_LIMITED") limited = true;
      else answered++;
    }
    expect(limited).toBe(true);
    expect(answered).toBeLessThanOrEqual(60);
    // Sign-up is not a way around it: it takes from the same budget.
    const viaSignUp = await scanner.mutation(api.auth.customer.signUpWithEmailPassword, { email: "known@example.com", password: TEST_PASSWORD });
    expect(viaSignUp).toMatchObject({ success: false, userError: { error: "RATE_LIMITED" } });
    // Everyone else is unaffected.
    const neighbour = await t.withRequestMetadata({ ip: "198.51.100.24" }).mutation(api.auth.customer.signInWithEmailPassword, { email: "nobody@nowhere.test", password: TEST_PASSWORD });
    expect(neighbour).toMatchObject({ status: "error", userError: { error: "USER_NOT_FOUND" } });
  });

  test("S2. knowing an address gives no session and cannot lock its owner out; demo sign-in and sessions per account are bounded", async () => {
    const t = await seeded();
    const owner = await registerAccount(t, "target@example.com");

    // The attacker burns the account's password attempts. No tokens were handed out along the way.
    for (let i = 0; i < 8; i++) {
      const attempt = await t.mutation(api.auth.customer.signInWithEmailPassword, { email: "target@example.com", password: `guess number ${i} abc` });
      expect(attempt.status).toBe("error");
    }
    expect(await sessionsOf(t, owner.userId)).toHaveLength(1); // only the owner's own
    // The owner is not locked out: the link to their mailbox still signs them in…
    const link = await t.mutation(api.auth.customer.sendEmailMagicLink, { email: "target@example.com" });
    if (!link.success) throw new Error("link refused");
    const viaLink = await t.mutation(api.auth.customer.signInWithEmailMagicLink, { emailCode: codeFrom((await lastEmailTo(t, "target@example.com"))!.text), browserSecret: link.browserSecret });
    expect(viaLink.status).toBe("complete");
    // …and their existing session never stopped working.
    expect((await owner.client.query(api.users.me, {}))?.email).toBe("target@example.com");

    // There is one way in for everyone; no separate "staff" door with its own rules.
    await expect(t.mutation((api as any).auth.signInStaff, { email: "demo.customer@travelrescue.app" })).rejects.toThrow();

    // Demo sign-in is limited per network address…
    const visitor = t.withRequestMetadata({ ip: "198.51.100.40" });
    const outcomes: string[] = [];
    for (let i = 0; i < 25; i++) {
      const result = await visitor.mutation(api.auth.signInDemo, { role: "admin" });
      outcomes.push(result.status === "complete" ? "ok" : result.userError.error);
    }
    expect(outcomes.filter((o) => o === "ok")).toHaveLength(20);
    expect(outcomes.filter((o) => o === "RATE_LIMITED")).toHaveLength(5);
    // …and an account never holds more than a hundred sessions, however many times it signs in.
    const busy = await newUser(t);
    for (let i = 0; i < 104; i++) await as(t, busy._id, { fresh: true });
    expect((await sessionsOf(t, busy._id)).length).toBeLessThanOrEqual(100);
  });
});

describe("audit — what a session is, how long it lasts, how it ends", () => {
  test("S3. tokens are not stored, sessions expire and are purged, a replayed token ends the session, and all sessions can be ended at once", async () => {
    const t = await seeded();
    const { tokens, userId, client } = await registerAccount(t, "tokens@example.com");

    // The access token is a signed, ten-minute pass that names a session; it is not kept anywhere.
    const pass = claims(tokens.accessToken);
    expect(pass.exp - pass.iat).toBe(SESSION_LIFETIMES.accessTokenTtlSeconds);
    expect(tokens.accessToken.split(".")).toHaveLength(3);
    const stored = (await everythingStored(t)) + JSON.stringify(await sessionsOf(t, userId));
    expect(stored).not.toContain(tokens.accessToken);
    expect(stored).not.toContain(tokens.refreshToken);
    expect(stored).not.toContain(tokens.accessToken.split(".")[2]); // nor its signature

    // Renewing rotates the refresh token…
    const renewed = await t.mutation(api.auth.refreshSession, { refreshToken: tokens.refreshToken });
    if (renewed.kind !== "rotated") throw new Error("refresh refused");
    expect(renewed.tokens.refreshToken).not.toBe(tokens.refreshToken);
    const renewedAgain = await t.mutation(api.auth.refreshSession, { refreshToken: renewed.tokens.refreshToken });
    expect(renewedAgain.kind).toBe("rotated");
    // …and presenting one that has been superseded — what a copied token looks like — ends the session for everyone holding it.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 60_000);
    expect((await t.mutation(api.auth.refreshSession, { refreshToken: tokens.refreshToken })).kind).toBe("noSession");
    expect(await client.query(api.users.me, {})).toBeNull();
    expect(await sessionsOf(t, userId)).toEqual([]);
    vi.useRealTimers();

    // Signing out ends one session; "sign out everywhere" and an administrator end them all.
    const first = await t.mutation(api.auth.customer.signInWithEmailPassword, { email: "tokens@example.com", password: TEST_PASSWORD });
    const second = await t.mutation(api.auth.customer.signInWithEmailPassword, { email: "tokens@example.com", password: TEST_PASSWORD });
    if (first.status !== "complete" || second.status !== "complete") throw new Error("sign-in refused");
    const phone = t.withIdentity(sessionIdentity(first.tokens));
    const laptop = t.withIdentity(sessionIdentity(second.tokens));
    expect((await phone.query(api.users.mySessions, {})).map((s) => s.current)).toEqual([false, true]); // newest first
    await t.mutation(api.auth.signOut, { refreshToken: first.tokens.refreshToken });
    expect(await phone.query(api.users.me, {})).toBeNull();
    expect(await laptop.query(api.users.me, {})).not.toBeNull();
    const third = await t.mutation(api.auth.customer.signInWithEmailPassword, { email: "tokens@example.com", password: TEST_PASSWORD });
    if (third.status !== "complete") throw new Error("sign-in refused");
    const tablet = t.withIdentity(sessionIdentity(third.tokens));
    expect(await laptop.mutation(api.users.signOutEverywhere, {})).toEqual({ ok: true, sessionsEnded: 2 });
    expect(await laptop.query(api.users.me, {})).toBeNull();
    expect(await tablet.query(api.users.me, {})).toBeNull();
    expect((await t.mutation(api.auth.refreshSession, { refreshToken: third.tokens.refreshToken })).kind).toBe("noSession");

    // A session does not outlive thirty days, used or not. Access is a ten-minute
    // pass that only a refresh can replace, and past thirty days a refresh is refused.
    const last = await t.mutation(api.auth.customer.signInWithEmailPassword, { email: "tokens@example.com", password: TEST_PASSWORD });
    const idle = await t.mutation(api.auth.customer.signInWithEmailPassword, { email: "tokens@example.com", password: TEST_PASSWORD });
    if (last.status !== "complete" || idle.status !== "complete") throw new Error("sign-in refused");
    const old = t.withIdentity(sessionIdentity(last.tokens));
    const signedInAt = Date.now();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(signedInAt + 29 * DAY_MS);
    const kept = await t.mutation(api.auth.refreshSession, { refreshToken: last.tokens.refreshToken });
    if (kept.kind !== "rotated") throw new Error("a session inside its life was not renewed");
    vi.setSystemTime(signedInAt + 30 * DAY_MS + 60_000); // renewed yesterday — and still over
    expect((await t.mutation(api.auth.refreshSession, { refreshToken: kept.tokens.refreshToken })).kind).toBe("noSession");
    expect(await old.query(api.users.me, {})).toBeNull();
    await expect(old.query(api.reservations.listMine, {})).rejects.toThrow(/UNAUTHENTICATED/);

    // A session nobody came back to leaves a dead row behind: it no longer counts
    // as a signed-in device, and the daily sweep deletes it.
    expect(await sessionsOf(t, userId)).toHaveLength(1);
    expect((await t.run(async (ctx) => (await ctx.db.get(userId))!)).sessionsPurgedAt).toBeUndefined();
    const swept = await t.mutation(internal.maintenance.sweep, {});
    expect(swept.sessionsRemoved).toBe(1);
    expect(await sessionsOf(t, userId)).toEqual([]);
    expect((await t.mutation(api.auth.refreshSession, { refreshToken: idle.tokens.refreshToken })).kind).toBe("noSession");
    expect((await t.mutation(internal.maintenance.sweep, {})).sessionsRemoved).toBe(0); // nothing left to do for this account
    // Signing in again starts the clock afresh.
    vi.useRealTimers();
  });

  test("S4. authority comes from the session and nothing else, and a refusal says only what is missing", async () => {
    const t = await seeded();
    const admin = await demoUser(t, "admin");
    const customer = await demoUser(t, "customer");

    // No session, no access — whoever's id is offered. (The old calls took an `actorUserId`.)
    await expect(t.query(api.admin.listIntegrations, {})).rejects.toThrow(/UNAUTHENTICATED/);
    await expect(t.query(api.admin.listIntegrations, { actorUserId: admin._id } as never)).rejects.toThrow();
    await expect(t.query(api.admin.listUsers, { actorUserId: admin._id } as never)).rejects.toThrow();
    // Claiming to be someone — an id, an e-mail, a made-up token subject — is not a session.
    for (const subject of [admin._id as string, admin.email!, "admin", `${admin._id}|${admin._id}`]) {
      const impostor = t.withIdentity({ subject, email: admin.email, name: "Demo Admin" });
      expect(await impostor.query(api.users.me, {})).toBeNull();
      await expect(impostor.query(api.admin.listIntegrations, {})).rejects.toThrow(/UNAUTHENTICATED/);
    }
    // A real session of someone without the permission is told what is missing, and nothing about anybody.
    const refusal = await (await as(t, customer._id)).query(api.admin.listUsers, {}).then(
      () => null,
      (error: { data?: unknown }) => (typeof error.data === "string" ? JSON.parse(error.data) : error.data),
    );
    expect(refusal).toEqual({ code: "FORBIDDEN", required: "users:manage" });
    // With the permission, through a session, it works.
    expect((await (await as(t, admin._id)).query(api.admin.listIntegrations, {})).length).toBeGreaterThan(0);
  });
});

describe("audit — erasure ends authority and leaves no personal data", () => {
  test("S5. an erased administrator is nobody: no roles, no session, no way back in — not even through the demo switch", async () => {
    const t = await seeded();
    // A real administrator (alongside the owner, so the tenant keeps one).
    await newUser(t, { roles: ["owner"], name: "Owner" });
    const { userId, client, tokens } = await registerAccount(t, "boss@example.com", "admin");
    await t.run(async (ctx) => ctx.db.patch(userId, { roles: ["admin"], customRoleKeys: ["auditor"], name: "The Boss" }));
    expect((await client.query(api.admin.listUsers, {})).length).toBeGreaterThan(0);

    expect((await client.mutation(api.privacy.deleteMyAccount, {})).ok).toBe(true);
    const tombstone = await t.run(async (ctx) => (await ctx.db.get(userId))!);
    expect(tombstone.deletedAt).toBeTypeOf("number");
    expect(tombstone).toMatchObject({ roles: [], authProviders: [] });
    expect(tombstone.customRoleKeys).toBeUndefined();
    expect(tombstone.providerProfile).toBeUndefined();

    // The session it was erased from is gone, and its tokens renew nothing.
    await expect(client.query(api.admin.listUsers, {})).rejects.toThrow(/UNAUTHENTICATED/);
    await expect(client.mutation(api.invitations.create, { email: "ghost@evil.test", roles: ["owner"] })).rejects.toThrow(/UNAUTHENTICATED/);
    expect((await t.mutation(api.auth.refreshSession, { refreshToken: tokens.refreshToken })).kind).toBe("noSession");
    expect(await sessionsOf(t, userId)).toEqual([]);
    // Even a session minted for the tombstone (which nothing can do any more) carries no authority.
    const ghost = await as(t, userId, { fresh: true });
    expect(await ghost.query(api.users.me, {})).toBeNull();
    await expect(ghost.query(api.admin.listUsers, {})).rejects.toThrow(/UNAUTHENTICATED/);
    // No sign-in reaches it: not the password, not a link, not the demo switch.
    const password = await t.mutation(api.auth.admin.signInWithEmailPassword, { email: "boss@example.com", password: TEST_PASSWORD });
    expect(password.status).toBe("error");
    const demo = await t.mutation(api.auth.signInDemo, { role: "admin" });
    if (demo.status !== "complete") throw new Error("demo refused");
    expect(demo.tokens.userId).toBe((await demoUser(t, "admin"))._id);
    expect(demo.tokens.userId).not.toBe(userId);
    // And a demo account itself cannot be erased into a tombstone that the switch would then open.
    await expect((await asDemo(t, "admin")).mutation(api.privacy.deleteMyAccount, {})).rejects.toThrow(/DEMO_ACCOUNT_RESTRICTED/);
  });

  test("S6. knowing an e-mail address is not a way to export or erase its account, and erasure leaves nothing personal behind", async () => {
    const t = await seeded();
    const email = "jane.doe@private.test";
    const phone = "+351912345678";
    // Jane is invited as a driver, signs up, accepts — and accumulates data.
    const admin = await as(t, (await newUser(t, { roles: ["owner"], name: "Owner" }))._id);
    await admin.mutation(api.invitations.create, { email, name: "Jane Doe", roles: ["driver"] });
    const jane = await registerAccount(t, email, "driver");
    const pending = await jane.client.query(api.invitations.mine, {});
    await jane.client.mutation(api.invitations.accept, { invitationId: pending[0]._id });
    await jane.client.mutation(api.users.updateProfile, { name: "Jane Doe", phone });
    const uid = jane.userId;
    await t.run(async (ctx) => {
      const user = (await ctx.db.get(uid))!;
      const booking = (await ctx.db.query("reservations").collect()).find((r) => r.status === "completed")!;
      const blob = await ctx.storage.store(new Blob(["selfie"], { type: "image/png" }));
      await ctx.db.insert("files", { storageId: blob, ownerUserId: uid, tenantId: user.tenantId, purpose: "avatar", visibility: "public", contentType: "image/png", size: 6, attachedTo: { table: "users", id: uid }, createdAt: Date.now() });
      await ctx.db.patch(uid, { avatarStorageId: blob });
      await ctx.db.insert("addresses", { userId: uid, label: "Home", formatted: "1 Private Road, Lisbon", geo: { lat: 38.7, lng: -9.1 }, isDefault: true });
      await ctx.db.insert("protectionClaims", { tenantId: user.tenantId, reservationId: booking._id, userId: uid, type: "lost", amountClaimedMinor: 100, evidencePhotoIds: ["https://img.test/jane-passport.jpg"], status: "denied", createdAt: Date.now() });
      await ctx.db.insert("reports", { tenantId: user.tenantId, reporterUserId: uid, subjectType: "user", subjectId: "x", reason: "harassment", note: `He has my number ${phone}`, status: "open", createdAt: Date.now() });
    });

    // An attacker who knows only the address gets no session, so no export and no erasure.
    const attacker = await t.mutation(api.auth.customer.signInWithEmailPassword, { email, password: "not the password 123" });
    expect(attacker.status).toBe("error");
    await expect(t.mutation(api.privacy.exportMyData, {})).rejects.toThrow(/UNAUTHENTICATED/);
    await expect(t.mutation(api.privacy.deleteMyAccount, {})).rejects.toThrow(/UNAUTHENTICATED/);
    await expect(t.mutation(api.privacy.exportMyData, { token: "sess_guess", email } as never)).rejects.toThrow();
    // Not even a real session of the account is enough once it is a few minutes old: erasure asks for a fresh sign-in.
    const stale = await as(t, uid, { fresh: true });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 11 * 60_000);
    await expect(stale.mutation(api.privacy.deleteMyAccount, {})).rejects.toThrow(/RECENT_SIGN_IN_REQUIRED/);
    vi.useRealTimers();

    // Jane's own export is complete: it includes the kinds of record the old one left out.
    const mine = await jane.client.mutation(api.privacy.exportMyData, {});
    expect(mine.account).toMatchObject({ email, phone, name: "Jane Doe", roles: ["customer", "driver"] });
    expect(mine.addresses).toHaveLength(1);
    expect(mine.protectionClaims).toHaveLength(1);
    expect(mine.reports).toHaveLength(1);
    expect(mine.invitations).toHaveLength(1);
    expect(mine.files).toHaveLength(1);
    for (const section of ["chatMessages", "payouts", "referrals", "reviews", "notifications", "favorites", "blocks", "subscriptions", "ugcShares", "payments", "reservations"]) {
      expect(mine).toHaveProperty(section);
    }

    // Jane signs in afresh and erases her account.
    const fresh = await t.mutation(api.auth.driver.signInWithEmailPassword, { email, password: TEST_PASSWORD });
    if (fresh.status !== "complete") throw new Error("sign-in refused");
    const result = await t.withIdentity(sessionIdentity(fresh.tokens)).mutation(api.privacy.deleteMyAccount, {});
    expect(result.ok).toBe(true);

    // Nothing that identifies her is left in any table: not her address, name, phone number, street, or what she typed and attached.
    const left = await everythingStored(t);
    for (const trace of [email, "jane.doe", "Jane Doe", phone, "912345678", "1 Private Road", "passport", "harassment note", "He has my number"]) {
      expect(left).not.toContain(trace);
    }
    // The records the business must keep are still there, stripped.
    expect((await rows(t, "protectionClaims")).find((c) => c.userId === uid)).toMatchObject({ amountClaimedMinor: 100, status: "denied", evidencePhotoIds: [] });
    const report = (await rows(t, "reports")).find((r) => r.reporterUserId === uid)!;
    expect(report).toMatchObject({ reason: "harassment", status: "open" });
    expect(report.note).toBeUndefined();
    // The avatar file is deleted from storage, not merely unlinked.
    expect((await rows(t, "files")).filter((f) => f.ownerUserId === uid)).toEqual([]);
    expect(await t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).length)).toBe(0);
    // The sign-in components hold nothing for her either: the address is free again.
    expect(await t.run(async (ctx) => ctx.runQuery(components.authEmail.verifiedEmails.getEmails, { userId: uid }))).toEqual([]);
    expect((await registerAccount(t, email)).userId).not.toBe(uid);
    // The audit trail still shows that an invitation was sent and accepted — without saying to whom.
    const trail = await admin.query(api.admin.listAuditLogs, { limit: 100 });
    const invited = trail.find((entry) => entry.action === "invitation.create")!;
    expect(invited.entityLabel).toBeNull();
    expect(JSON.stringify(trail)).not.toContain("jane");
  });
});
