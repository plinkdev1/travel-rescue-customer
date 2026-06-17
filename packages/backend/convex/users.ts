/**
 * Users read API. Until Convex Auth lands (Phase 2), the apps run in "demo mode"
 * and resolve the seeded demo customer so Bookings/Profile are populated and the
 * §13.3 loop is clickable. Auth will replace `getDemoCustomer` with the signed-in
 * identity; the shape stays the same.
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { resolveTenant } from "./lib/tenant";

/** Attach an uploaded avatar (storageId from storage.generateUploadUrl). */
export const setAvatar = mutation({
  args: { userId: v.id("users"), storageId: v.id("_storage") },
  handler: async (ctx, { userId, storageId }) => {
    const u = await ctx.db.get(userId);
    if (!u) throw new ConvexError({ code: "USER_NOT_FOUND" });
    await ctx.db.patch(userId, { avatarStorageId: storageId });
    return { ok: true };
  },
});

function publicUser(u: {
  _id: Id<"users">;
  name?: string;
  email?: string;
  locale: string;
  walletCreditMinor: number;
  referralCode: string;
  marketingOptIn: boolean;
  roles: string[];
  isDemo?: boolean;
  avatarStorageId?: Id<"_storage">;
  providerProfile?: unknown;
}) {
  return {
    _id: u._id,
    name: u.name ?? "Traveller",
    email: u.email ?? null,
    locale: u.locale,
    walletCreditMinor: u.walletCreditMinor,
    referralCode: u.referralCode,
    marketingOptIn: u.marketingOptIn,
    roles: u.roles,
    isDemo: u.isDemo ?? false,
    avatarStorageId: u.avatarStorageId ?? null,
    providerProfile: u.providerProfile ?? null,
  };
}

export const getDemoCustomer = query({
  args: { tenantId: v.optional(v.id("tenants")), slug: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const users = await ctx.db
      .query("users")
      .withIndex("by_tenant", (q) => q.eq("tenantId", t._id))
      .collect();
    const demo =
      users.find((u) => u.isDemo && u.roles.includes("customer")) ??
      users.find((u) => u.roles.includes("customer"));
    return demo ? publicUser(demo) : null;
  },
});

export const getDemoAgent = query({
  args: { tenantId: v.optional(v.id("tenants")), slug: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const t = await resolveTenant(ctx, args);
    const users = await ctx.db
      .query("users")
      .withIndex("by_tenant", (q) => q.eq("tenantId", t._id))
      .collect();
    const demo =
      users.find((u) => u.isDemo && u.roles.includes("agent")) ??
      users.find((u) => u.roles.includes("agent"));
    return demo ? publicUser(demo) : null;
  },
});

const demoByRole = (role: string) =>
  query({
    args: { tenantId: v.optional(v.id("tenants")), slug: v.optional(v.string()) },
    handler: async (ctx, args) => {
      const t = await resolveTenant(ctx, args);
      const users = await ctx.db
        .query("users")
        .withIndex("by_tenant", (q) => q.eq("tenantId", t._id))
        .collect();
      const demo = users.find((u) => u.isDemo && u.roles.includes(role as any)) ?? users.find((u) => u.roles.includes(role as any));
      return demo ? publicUser(demo) : null;
    },
  });

export const getDemoDriver = demoByRole("driver");
export const getDemoServicer = demoByRole("servicer");
