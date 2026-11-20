/// <reference types="vite/client" />
/**
 * Test harness: an in-memory backend with the sign-in components registered, the
 * demo data seeded, and helpers to call functions *as* a particular account.
 *
 * `as(t, userId)` asks the auth core for a real session for that user and
 * returns a client carrying it, so tests exercise exactly the path production
 * takes: token → session → user → permission check. There is no way to "pass"
 * an identity to a function, in tests or anywhere else.
 *
 * (The file name has two dots on purpose: Convex does not deploy such files and
 * vitest does not treat it as a test.)
 */
import { convexTest } from "convex-test";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerEmail } from "@convex-dev/auth/components/email/test";
import { registerGoogleOauth } from "@convex-dev/auth/components/google/test";
import { registerAppleOauth } from "@convex-dev/auth/components/apple/test";
import { register as registerRateLimiter } from "@convex-dev/rate-limiter/test";
import { register as registerResend } from "@convex-dev/resend/test";
import { api, components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { SESSION_LIFETIMES } from "./lib/authSetup";
import schema from "./schema";

// Deployment settings for the test backend (see lib/env.ts).
process.env.CONVEX_CLOUD_URL ??= "https://test-backend.convex.cloud";
process.env.CONVEX_SITE_URL ??= "https://test-backend.convex.site";
process.env.SECRETS_KEY = "dGVzdC1vbmx5LWtleS0zMi1ieXRlcy1sb25nLTAxMjM="; // "test-only-key-32-bytes-long-0123"
process.env.EMAIL_DELIVERY = "outbox";
process.env.DEMO_SIGN_IN = "enabled";

export const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts", "!./**/*.setup.ts"]);

export type Backend = ReturnType<typeof newBackend>;

/** Which backend a signed-in client belongs to (so sessions are cached per backend). */
const backendRoots = new WeakMap<object, object>();

/** The address test requests appear to come from (TEST-NET-3; rate limits key on it). */
export const TEST_IP = "203.0.113.7";

/** An empty backend with every component the app mounts. */
export function newBackend() {
  const t = convexTest(schema, modules);
  registerCore(t);
  registerPassword(t);
  registerEmail(t);
  registerGoogleOauth(t);
  registerAppleOauth(t);
  registerResend(t);
  registerRateLimiter(t);
  // Calls are made as a client request would be: with a network address.
  return t.withRequestMetadata({ ip: TEST_IP, userAgent: "vitest" });
}

/** A backend holding the demo data (two cities, every role, live bookings). */
export async function seeded() {
  const t = newBackend();
  await t.mutation(internal.seed.run, {});
  return t;
}

const sessions = new WeakMap<object, Map<string, Backend>>();

/**
 * A client that calls functions as `userId`, through a real session. The same
 * session is reused for the same backend and user; pass `fresh` for a new one
 * (a second device, or to test what happens when one is ended).
 */
export async function as(t: Backend, userId: Id<"users">, options: { fresh?: boolean } = {}) {
  const root = backendRoots.get(t) ?? t;
  let mine = sessions.get(root);
  if (mine === undefined) sessions.set(root, (mine = new Map()));
  const cached = mine.get(userId);
  if (cached !== undefined && !options.fresh) return cached;
  const tokens = await t.run(
    async (ctx) =>
      await ctx.runMutation(components.auth.public._internal_dangerous_signIn, {
        claims: { method: "test", profile: {} },
        componentPath: "auth",
        userId,
        ...SESSION_LIFETIMES,
      }),
  );
  const client = t.withIdentity(sessionIdentity(tokens));
  backendRoots.set(client, root);
  if (!options.fresh) mine.set(userId, client);
  return client;
}

export type Role = Doc<"users">["roles"][number];

/** The seeded demo account holding `role`. */
export async function demoUser(t: Backend, role: Role): Promise<Doc<"users">> {
  const user = await t.run(async (ctx) => {
    const users = await ctx.db.query("users").collect();
    return users.find((u) => u.isDemo === true && u.roles.includes(role)) ?? null;
  });
  if (user === null) throw new Error(`The seed has no demo account with the role "${role}".`);
  return user;
}

/** A client signed in as the seeded demo account holding `role`. */
export async function asDemo(t: Backend, role: Role) {
  return await as(t, (await demoUser(t, role))._id);
}

/** A new, real (non-demo) account of the seeded tenant, with the given roles. */
export async function newUser(
  t: Backend,
  fields: Partial<Doc<"users">> & { roles?: Role[] } = {},
): Promise<Doc<"users">> {
  return await t.run(async (ctx) => {
    const tenant = (await ctx.db.query("tenants").first())!;
    const id = await ctx.db.insert("users", {
      tenantId: tenant._id,
      roles: ["customer"],
      name: "Test Person",
      emailVerified: false,
      phoneVerified: false,
      authProviders: ["emailPassword"],
      locale: "en",
      marketingOptIn: false,
      referralCode: `TEST-${Math.random().toString(36).slice(2, 10).toUpperCase()}`,
      walletCreditMinor: 0,
      pushTokens: [],
      createdAt: Date.now(),
      ...fields,
    });
    return (await ctx.db.get(id))!;
  });
}

/** A second tenant with one administrator and one customer — for tenant-separation tests. */
export async function secondTenant(t: Backend) {
  return await t.run(async (ctx) => {
    const first = (await ctx.db.query("tenants").first())!;
    const { _id, _creationTime, ...rest } = first;
    const tenantId = await ctx.db.insert("tenants", { ...rest, name: "Other Brand", slug: "other-brand" });
    const base = {
      tenantId,
      emailVerified: false,
      phoneVerified: false,
      authProviders: ["emailPassword"],
      locale: "en",
      marketingOptIn: false,
      walletCreditMinor: 0,
      pushTokens: [],
      createdAt: Date.now(),
    };
    const adminId = await ctx.db.insert("users", { ...base, roles: ["admin"], name: "Other Admin", referralCode: "OTHER-ADMIN" });
    const customerId = await ctx.db.insert("users", { ...base, roles: ["customer"], name: "Other Customer", referralCode: "OTHER-CUSTOMER" });
    return { tenantId, adminId, customerId };
  });
}

/** The newest captured e-mail to `to` (tests run with EMAIL_DELIVERY=outbox). */
export async function lastEmailTo(t: Backend, to: string): Promise<{ subject: string; text: string } | null> {
  return await t.run(async (ctx) => {
    const rows = await ctx.db.query("emailOutbox").withIndex("by_created").order("desc").collect();
    const row = rows.find((r) => r.to.includes(to));
    return row === undefined ? null : { subject: row.subject, text: row.text ?? "" };
  });
}

/** The `code` query parameter of the first link in an e-mail body. */
export function codeFrom(text: string): string {
  const link = text.match(/[a-z][a-z0-9+.-]*:\/\/[^\s<>"']+/i)?.[0];
  if (link === undefined) throw new Error("The e-mail contains no link.");
  const code = new URL(link).searchParams.get("code");
  if (code === null) throw new Error("The e-mail link carries no code.");
  return code;
}

export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Midnight UTC, `n` days from today. Tests book relative to now: a fixed
 * calendar date turns into "in the past" the day the calendar catches up.
 */
export function day(n: number): number {
  return Math.floor(Date.now() / DAY_MS) * DAY_MS + n * DAY_MS;
}

export const TEST_PASSWORD = "correct horse battery staple 42";

/**
 * Create a real account the way a person does: sign up with an e-mail address
 * and a password in one of the apps, open the e-mailed link, and be signed in.
 * Returns a client carrying that (fresh) session.
 */
export async function registerAccount(
  t: Backend,
  email: string,
  app: "customer" | "partner" | "driver" | "servicer" | "admin" | "ops" = "customer",
) {
  const started = await t.mutation(api.auth[app].signUpWithEmailPassword, { email, password: TEST_PASSWORD });
  if (!started.success) throw new Error(`sign-up refused: ${JSON.stringify(started.userError)}`);
  const mail = await lastEmailTo(t, email);
  if (mail === null) throw new Error("no verification e-mail was sent");
  const done = await t.mutation(api.auth[app].completeSignUpWithEmailPassword, {
    emailCode: codeFrom(mail.text),
    browserSecret: started.browserSecret,
  });
  if (done.status !== "complete") throw new Error(`verification refused: ${JSON.stringify(done.userError)}`);
  const userId = done.tokens.userId as Id<"users">;
  return { userId, tokens: done.tokens, client: t.withIdentity(sessionIdentity(done.tokens)) };
}
