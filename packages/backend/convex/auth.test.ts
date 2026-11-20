/**
 * Sign-in: e-mail + password, e-mail link, the demo switch, and what a session
 * does and does not give.
 */
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { as, asDemo, codeFrom, demoUser, lastEmailTo, newBackend, seeded } from "./test.setup";

const PASSWORD = "correct horse battery staple 42";

async function register(t: Awaited<ReturnType<typeof seeded>>, email: string) {
  const started = await t.mutation(api.auth.customer.signUpWithEmailPassword, { email, password: PASSWORD });
  if (!started.success) throw new Error(`sign-up refused: ${JSON.stringify(started.userError)}`);
  const mail = (await lastEmailTo(t, email))!;
  const done = await t.mutation(api.auth.customer.completeSignUpWithEmailPassword, {
    emailCode: codeFrom(mail.text),
    browserSecret: started.browserSecret,
  });
  if (done.status !== "complete") throw new Error(`verification refused: ${JSON.stringify(done.userError)}`);
  return done.tokens;
}

describe("sign-in", () => {
  test("providers: e-mail always; Google and Apple only with credentials; demo only when switched on", async () => {
    const t = await seeded();
    const p = await t.query(api.auth.providers, {});
    expect(p.emailPassword).toBe(true);
    expect(p.emailLink).toBe(true);
    expect(p.google).toBe(false);
    expect(p.apple).toBe(false);
    expect(p.demo).toBe(true);
    expect(p.demoRoles).toContain("customer");
  });

  test("a new traveller registers, proves their e-mail, and is signed in as a customer", async () => {
    const t = await seeded();
    const tokens = await register(t, "Ana.Silva@example.com");
    const ana = t.withIdentity({ subject: JSON.parse(atob(tokens.accessToken.split(".")[1])).sub });
    const me = await ana.query(api.users.me, {});
    expect(me?.email).toBe("ana.silva@example.com");
    expect(me?.emailVerified).toBe(true);
    expect(me?.roles).toEqual(["customer"]);
    expect(me?.permissions).toEqual([]);
    expect(me?.isDemo).toBe(false);

    // The e-mail is ours: branded subject, a link to the customer app, no library boilerplate.
    const mail = (await lastEmailTo(t, "Ana.Silva@example.com"))!;
    expect(mail.subject).toBe("Confirm your e-mail address for Travel Rescue");
    expect(mail.text).toContain("http://localhost:8081/auth/verify?code=");
  });

  test("nothing is granted before the e-mail is proven, and the link cannot be reused", async () => {
    const t = await seeded();
    const email = "pending@example.com";
    const started = await t.mutation(api.auth.customer.signUpWithEmailPassword, { email, password: PASSWORD });
    if (!started.success) throw new Error("sign-up refused");
    // Cannot sign in yet.
    const early = await t.mutation(api.auth.customer.signInWithEmailPassword, { email, password: PASSWORD });
    expect(early.status).toBe("error");
    // A wrong browser secret does not complete the sign-up.
    const code = codeFrom((await lastEmailTo(t, email))!.text);
    const stolen = await t.mutation(api.auth.customer.completeSignUpWithEmailPassword, { emailCode: code, browserSecret: "not-the-secret" });
    expect(stolen.status).toBe("error");
    // The right one does, once.
    const ok = await t.mutation(api.auth.customer.completeSignUpWithEmailPassword, { emailCode: code, browserSecret: started.browserSecret });
    expect(ok.status).toBe("complete");
    const again = await t.mutation(api.auth.customer.completeSignUpWithEmailPassword, { emailCode: code, browserSecret: started.browserSecret });
    expect(again.status).toBe("error");
  });

  test("password sign-in: right password in, wrong password out, unknown address out", async () => {
    const t = await seeded();
    await register(t, "bo@example.com");
    const good = await t.mutation(api.auth.customer.signInWithEmailPassword, { email: "bo@example.com", password: PASSWORD });
    expect(good.status).toBe("complete");
    const bad = await t.mutation(api.auth.customer.signInWithEmailPassword, { email: "bo@example.com", password: "wrong password 12345" });
    expect(bad).toMatchObject({ status: "error", userError: { error: "INVALID_CREDENTIALS" } });
    const nobody = await t.mutation(api.auth.customer.signInWithEmailPassword, { email: "nobody@example.com", password: PASSWORD });
    expect(nobody).toMatchObject({ status: "error", userError: { error: "USER_NOT_FOUND" } });
  });

  test("weak and common passwords are refused at sign-up", async () => {
    const t = await seeded();
    const short = await t.mutation(api.auth.customer.signUpWithEmailPassword, { email: "c@example.com", password: "short" });
    expect(short.success).toBe(false);
    const common = await t.mutation(api.auth.customer.signUpWithEmailPassword, { email: "c@example.com", password: "password123" });
    expect(common.success).toBe(false);
  });

  test("e-mail link sign-in creates the account on first use and signs in to it afterwards", async () => {
    const t = await seeded();
    const email = "link@example.com";
    const sent = await t.mutation(api.auth.customer.sendEmailMagicLink, { email });
    if (!sent.success) throw new Error("link refused");
    const mail = (await lastEmailTo(t, email))!;
    expect(mail.subject).toBe("Your sign-in link for Travel Rescue");
    const first = await t.mutation(api.auth.customer.signInWithEmailMagicLink, { emailCode: codeFrom(mail.text), browserSecret: sent.browserSecret });
    if (first.status !== "complete") throw new Error("link sign-in refused");

    const sentAgain = await t.mutation(api.auth.customer.sendEmailMagicLink, { email });
    if (!sentAgain.success) throw new Error("link refused");
    const second = await t.mutation(api.auth.customer.signInWithEmailMagicLink, {
      emailCode: codeFrom((await lastEmailTo(t, email))!.text),
      browserSecret: sentAgain.browserSecret,
    });
    if (second.status !== "complete") throw new Error("link sign-in refused");
    expect(second.tokens.userId).toBe(first.tokens.userId); // same account, not a second one
  });

  test("each app's e-mailed links land on that app", async () => {
    const t = await seeded();
    await t.mutation(api.auth.driver.sendEmailMagicLink, { email: "driver@example.com" });
    expect((await lastEmailTo(t, "driver@example.com"))!.text).toContain("http://localhost:8084/auth/link?code=");
    await t.mutation(api.auth.admin.sendEmailMagicLink, { email: "boss@example.com" });
    expect((await lastEmailTo(t, "boss@example.com"))!.text).toContain("http://localhost:3000/auth/link?code=");
  });

  test("signing out ends the session at once, even though the token has not expired", async () => {
    const t = await seeded();
    const tokens = await register(t, "out@example.com");
    const session = t.withIdentity({ subject: JSON.parse(atob(tokens.accessToken.split(".")[1])).sub });
    expect(await session.query(api.auth.isAuthenticated, {})).toBe(true);
    await t.mutation(api.auth.signOut, { refreshToken: tokens.refreshToken });
    expect(await session.query(api.auth.isAuthenticated, {})).toBe(false);
    expect(await session.query(api.users.me, {})).toBeNull();
    await expect(session.query(api.reservations.listMine, {})).rejects.toThrow(/UNAUTHENTICATED/);
  });

  test("a made-up or unknown session identifies nobody", async () => {
    const t = await seeded();
    const customer = await demoUser(t, "customer");
    // Claiming to be a user id, or an arbitrary string, is not a session.
    for (const subject of [customer._id as string, "not-a-session", ""]) {
      const fake = t.withIdentity({ subject });
      expect(await fake.query(api.users.me, {})).toBeNull();
      await expect(fake.query(api.notifications.list, {})).rejects.toThrow(/UNAUTHENTICATED/);
    }
    expect(await t.query(api.users.me, {})).toBeNull();
  });
});

describe("demo sign-in", () => {
  test("with the switch on, it opens the demo account for the requested role — and only a demo account", async () => {
    const t = await seeded();
    const result = await t.mutation(api.auth.signInDemo, { role: "admin" });
    if (result.status !== "complete") throw new Error("demo refused");
    const admin = await demoUser(t, "admin");
    expect(result.tokens.userId).toBe(admin._id);
    const me = await (await as(t, admin._id)).query(api.users.me, {});
    expect(me?.isDemo).toBe(true);
    expect(me?.permissions).toEqual(["*"]);
  });

  test("a role with no demo account is refused rather than falling back to a real one", async () => {
    const t = await seeded();
    // Turn every demo admin into a real account: the demo switch must not reach it.
    const admin = await demoUser(t, "admin");
    await t.run(async (ctx) => ctx.db.patch(admin._id, { isDemo: false }));
    const result = await t.mutation(api.auth.signInDemo, { role: "admin" });
    expect(result).toMatchObject({ status: "error", userError: { error: "NO_DEMO_ACCOUNT" } });
  });

  test("with the switch off, it refuses", async () => {
    const t = await seeded();
    process.env.DEMO_SIGN_IN = "";
    try {
      const result = await t.mutation(api.auth.signInDemo, { role: "customer" });
      expect(result).toMatchObject({ status: "error", userError: { error: "DEMO_DISABLED" } });
      expect((await t.query(api.auth.providers, {})).demo).toBe(false);
    } finally {
      process.env.DEMO_SIGN_IN = "enabled";
    }
  });

  test("a demo account cannot be given real credentials", async () => {
    const t = await seeded();
    // demo.customer@travelrescue.app belongs to the demo customer; proving that
    // address by e-mail must not become a way into (or a duplicate of) it.
    const email = "demo.customer@travelrescue.app";
    const sent = await t.mutation(api.auth.customer.sendEmailMagicLink, { email });
    if (!sent.success) throw new Error("link refused");
    await expect(
      t.mutation(api.auth.customer.signInWithEmailMagicLink, { emailCode: codeFrom((await lastEmailTo(t, email))!.text), browserSecret: sent.browserSecret }),
    ).rejects.toThrow(/EMAIL_IN_USE/);
  });

  test("an empty backend has no demo accounts to open", async () => {
    const t = newBackend();
    await expect(t.mutation(api.auth.signInDemo, { role: "customer" })).rejects.toThrow();
  });

  test("demo accounts can click through the product", async () => {
    const t = await seeded();
    const customer = await asDemo(t, "customer");
    expect((await customer.query(api.reservations.listMine, {})).length).toBeGreaterThan(0);
  });

  test("a demo account is shared, so a visitor cannot change who it appears to be or upload to it", async () => {
    const t = await seeded();
    const customer = await asDemo(t, "customer");
    const before = await demoUser(t, "customer");
    for (const change of [{ name: "Something rude" }, { phone: "+351900000000" }, { marketingOptIn: true }]) {
      await expect(customer.mutation(api.users.updateProfile, change)).rejects.toThrow(/DEMO_ACCOUNT_RESTRICTED/);
    }
    await expect(customer.mutation(api.storage.generateUploadUrl, { purpose: "avatar" })).rejects.toThrow(/DEMO_ACCOUNT_RESTRICTED/);
    await expect(customer.mutation(api.storage.generateUploadUrl, { purpose: "review_photo" })).rejects.toThrow(/DEMO_ACCOUNT_RESTRICTED/);
    await expect(customer.mutation(api.users.removeAvatar, {})).rejects.toThrow(/DEMO_ACCOUNT_RESTRICTED/);
    // The language of the visit is the visitor's own choice.
    await customer.mutation(api.users.updateProfile, { locale: "pt-PT" });
    const after = await demoUser(t, "customer");
    expect([after.name, after.phone, after.marketingOptIn]).toEqual([before.name, before.phone, before.marketingOptIn]);
    expect(after.locale).toBe("pt-PT");
  });
});
