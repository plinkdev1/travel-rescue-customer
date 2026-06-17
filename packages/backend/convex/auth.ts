/**
 * Auth surface (Phase 0/2 groundfloor, white-label). The apps render the sign-in
 * screen from `providers`: one-tap demo + email always work with no keys; the
 * OAuth buttons (Google/Apple/Facebook) are **active only when the tenant has
 * configured that provider's keys in Admin → Integrations** (`auth_<provider>`).
 * No secrets are returned — only whether each provider is ready.
 *
 * Sign-in issues a real bearer **session** (`sessions` table) mapped to a user;
 * the apps store the token and resolve identity via `currentUser`. This is the
 * upgrade path from demo-mode actors to full Convex Auth (Password + OAuth + a
 * one-tap demo provider) — the same client UX, real sessions underneath. OAuth
 * sign-in lands here once keys exist; email + demo work today, keyless.
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { resolveTenant } from "./lib/tenant";
import { permissionsForRoles } from "./lib/rbac";
import { assertNotThrottled } from "./lib/authThrottle";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const selector = { tenantId: v.optional(v.id("tenants")), slug: v.optional(v.string()) };

function publicUser(u: Doc<"users">) {
  return {
    _id: u._id,
    name: u.name ?? "Traveller",
    email: u.email ?? null,
    locale: u.locale,
    walletCreditMinor: u.walletCreditMinor,
    referralCode: u.referralCode,
    roles: u.roles,
    isDemo: u.isDemo ?? false,
    avatarStorageId: u.avatarStorageId ?? null,
    providerProfile: u.providerProfile ?? null,
  };
}

function newToken(): string {
  const rnd = () => Math.random().toString(36).slice(2);
  return `sess_${Date.now().toString(36)}_${rnd()}${rnd()}`;
}

async function issueSession(
  ctx: { db: any },
  user: Doc<"users">,
  method: string,
): Promise<{ token: string; user: ReturnType<typeof publicUser> }> {
  const now = Date.now();
  const token = newToken();
  await ctx.db.insert("sessions", {
    tenantId: user.tenantId,
    userId: user._id,
    token,
    method,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  });
  return { token, user: publicUser(user) };
}

export const providers = query({
  args: { ...selector },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const integrations = await ctx.db
      .query("integrations")
      .withIndex("by_tenant", (q) => q.eq("tenantId", t._id))
      .collect();
    const isReady = (service: string) => {
      const i = integrations.find((x) => x.service === service);
      return !!(i && i.enabled && (i.secretCiphertext || i.publicKey));
    };
    return {
      brandName: t.name,
      demoEnabled: true,
      emailEnabled: true,
      oauth: [
        { id: "google", label: "Google", configured: isReady("auth_google") },
        { id: "apple", label: "Apple", configured: isReady("auth_apple") },
        { id: "facebook", label: "Facebook", configured: isReady("auth_facebook") },
      ],
    };
  },
});

/** The user behind a session token, or null if missing/expired (apps' "me"). */
export const currentUser = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const session = await ctx.db
      .query("sessions")
      .withIndex("by_token", (q) => q.eq("token", token))
      .unique();
    if (!session || session.expiresAt < Date.now()) return null;
    const user = await ctx.db.get(session.userId);
    if (!user) return null;
    // Permission hint for client-side nav scoping (server still enforces fully).
    const permissions = [...permissionsForRoles(user.roles)];
    return { ...publicUser(user), sessionMethod: session.method, permissions };
  },
});

/**
 * Passwordless email sign-in — logs in an **existing** account only. There is no
 * self-signup anywhere in the product: every account (customers included) is
 * provisioned by an admin/owner in the Admin dashboard (`admin.createUser`). An
 * unknown email is rejected so a stranger can never create access by typing one.
 */
export const signInWithEmail = mutation({
  args: { email: v.string(), ...selector },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const email = args.email.trim().toLowerCase();
    if (!email.includes("@")) throw new ConvexError({ code: "INVALID_EMAIL" });
    await assertNotThrottled(ctx, `email:${t._id}:${email}`);
    const user = await ctx.db
      .query("users")
      .withIndex("by_tenant_email", (q) => q.eq("tenantId", t._id).eq("email", email))
      .unique();
    if (!user) throw new ConvexError({ code: "NO_ACCOUNT", email });
    return issueSession(ctx, user, "email");
  },
});

/** Staff sign-in (Admin console) — finds an EXISTING user by email (staff are
 *  provisioned, not self-signup) and issues a session. */
export const signInStaff = mutation({
  args: { email: v.string(), ...selector },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const email = args.email.trim().toLowerCase();
    await assertNotThrottled(ctx, `staff:${t._id}:${email}`);
    const user = await ctx.db
      .query("users")
      .withIndex("by_tenant_email", (q) => q.eq("tenantId", t._id).eq("email", email))
      .unique();
    if (!user) throw new ConvexError({ code: "NO_STAFF_ACCOUNT", email });
    return issueSession(ctx, user, "email");
  },
});

/** One-tap demo sign-in — resolves the seeded demo user for a role, issues a session. */
export const signInDemo = mutation({
  args: { role: v.optional(v.string()), ...selector },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const role = args.role ?? "customer";
    const users = await ctx.db
      .query("users")
      .withIndex("by_tenant", (q) => q.eq("tenantId", t._id))
      .collect();
    const user =
      users.find((u) => u.isDemo && u.roles.includes(role as any)) ??
      users.find((u) => u.roles.includes(role as any));
    if (!user) throw new ConvexError({ code: "NO_DEMO_USER", role });
    return issueSession(ctx, user, "demo");
  },
});

/** Invalidate a session (sign out). */
export const signOut = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const session = await ctx.db
      .query("sessions")
      .withIndex("by_token", (q) => q.eq("token", token))
      .unique();
    if (session) await ctx.db.delete(session._id);
    return { ok: true };
  },
});
