/**
 * One-off data migrations for a deployment that predates workstream 1.
 *
 *   npx convex run migrations:run
 *
 * Each migration is idempotent and records itself in the `migrations` table, so
 * running this again does nothing. A freshly seeded deployment needs none of
 * them. See docs/UPGRADING.md.
 */
import { ConvexError } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { encryptSecret, integrationContext, isLegacySecret, readLegacySecret } from "./lib/secret";
import { FILES_ADOPTED } from "./storage";

const INVITATION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

async function done(ctx: MutationCtx, name: string): Promise<boolean> {
  return (await ctx.db.query("migrations").withIndex("by_name", (q) => q.eq("name", name)).unique()) !== null;
}

async function record(ctx: MutationCtx, name: string, result: Record<string, unknown>): Promise<void> {
  await ctx.db.insert("migrations", { name, completedAt: Date.now(), result });
}

/**
 * Re-encrypt stored API keys. Before workstream 1 they were obfuscated with a
 * key that shipped in the source; now they are AES-256-GCM encrypted with
 * `SECRETS_KEY`. Fails (and changes nothing) if `SECRETS_KEY` is not set.
 */
async function reencryptSecrets(ctx: MutationCtx): Promise<Record<string, unknown>> {
  const legacyKey = process.env.REBOUND_SECRET_KEY ?? "rebound-poc-secret-key";
  let reencrypted = 0;
  for (const row of await ctx.db.query("integrations").collect()) {
    if (row.secretCiphertext === undefined || !isLegacySecret(row.secretCiphertext)) continue;
    const plain = readLegacySecret(row.secretCiphertext, legacyKey);
    await ctx.db.patch(row._id, { secretCiphertext: await encryptSecret(plain, integrationContext(row.tenantId, row.service)) });
    reencrypted++;
  }
  // Sign-in credentials are no longer rows here (docs/SIGN-IN.md).
  let removed = 0;
  for (const row of await ctx.db.query("integrations").collect()) {
    if (row.service.startsWith("auth_")) {
      await ctx.db.delete(row._id);
      removed++;
    }
  }
  return { reencrypted, signInRowsRemoved: removed };
}

/**
 * Give every file that existing records already point at an owner, so the daily
 * clean-up of abandoned uploads cannot mistake it for one.
 */
async function adoptExistingFiles(ctx: MutationCtx): Promise<Record<string, unknown>> {
  let adopted = 0;
  const adopt = async (
    storageId: Id<"_storage"> | undefined,
    owner: Doc<"users"> | null,
    purpose: Doc<"files">["purpose"],
    visibility: "public" | "private",
    attachedTo: { table: string; id: string },
  ) => {
    if (storageId === undefined || owner === null) return;
    const existing = await ctx.db.query("files").withIndex("by_storage", (q) => q.eq("storageId", storageId)).unique();
    const meta = await ctx.db.system.get(storageId);
    if (existing !== null || meta === null) return;
    await ctx.db.insert("files", {
      storageId,
      ownerUserId: owner._id,
      tenantId: owner.tenantId,
      purpose,
      contentType: meta.contentType ?? "application/octet-stream",
      size: meta.size,
      visibility,
      attachedTo,
      createdAt: meta._creationTime,
    });
    adopted++;
  };
  /** Whoever answers for a tenant's own assets: its first owner, else its first administrator. */
  const stewardOf = async (tenantId: Id<"tenants">): Promise<Doc<"users"> | null> => {
    const staff = await ctx.db.query("users").withIndex("by_tenant", (q) => q.eq("tenantId", tenantId)).collect();
    return staff.find((u) => u.roles.includes("owner")) ?? staff.find((u) => u.roles.includes("admin")) ?? null;
  };

  for (const user of await ctx.db.query("users").collect()) {
    await adopt(user.avatarStorageId, user, "avatar", "public", { table: "users", id: user._id });
  }
  for (const tenant of await ctx.db.query("tenants").collect()) {
    const steward = await stewardOf(tenant._id);
    const logos = tenant.theme?.logos;
    for (const id of [logos?.wordmarkStorageId, logos?.iconStorageId, logos?.splashLogoStorageId]) {
      await adopt(id, steward, "theme_asset", "public", { table: "tenants", id: tenant._id });
    }
    for (const spot of await ctx.db.query("spots").withIndex("by_tenant", (q) => q.eq("tenantId", tenant._id)).collect()) {
      for (const id of spot.photos) await adopt(id, steward, "catalogue_asset", "public", { table: "spots", id: spot._id });
    }
    for (const tier of await ctx.db.query("tiers").withIndex("by_tenant", (q) => q.eq("tenantId", tenant._id)).collect()) {
      await adopt(tier.heroPhotoStorageId, steward, "catalogue_asset", "public", { table: "tiers", id: tier._id });
    }
    for (const item of await ctx.db.query("kitItems").withIndex("by_tenant", (q) => q.eq("tenantId", tenant._id)).collect()) {
      await adopt(item.photoStorageId, steward, "catalogue_asset", "public", { table: "kitItems", id: item._id });
    }
    for (const brand of await ctx.db.query("brands").withIndex("by_tenant", (q) => q.eq("tenantId", tenant._id)).collect()) {
      await adopt(brand.logoStorageId, steward, "brand_asset", "public", { table: "brands", id: brand._id });
    }
    for (const review of await ctx.db.query("reviews").withIndex("by_tenant", (q) => q.eq("tenantId", tenant._id)).collect()) {
      const author = await ctx.db.get(review.userId);
      for (const id of review.photos) await adopt(id, author, "review_photo", "public", { table: "reviews", id: review._id });
    }
  }
  return { adopted };
}

/**
 * Accounts used to be created by an administrator and signed in to by typing
 * their e-mail address. Those accounts have no credentials, so nobody can sign
 * in to them now. Staff and provider accounts are turned into invitations for
 * the same address with the same roles, profile and ownerships: the person
 * creates their own account, proves the address, accepts — and has their access
 * back. The old record is kept, without authority, so history still points
 * somewhere. Demo accounts, walk-in guests and plain customers are left alone.
 */
async function legacyStaffToInvitations(ctx: MutationCtx): Promise<Record<string, unknown>> {
  let invited = 0;
  const now = Date.now();
  for (const user of await ctx.db.query("users").collect()) {
    const legacy = user.authProviders.some((p) => p === "email" || p === "password" || p === "bootstrap" || p === "invited");
    const staffRoles = user.roles.filter((r) => r !== "customer");
    if (!legacy || user.isDemo || user.isWalkIn || user.deletedAt !== undefined || user.email === undefined || staffRoles.length === 0) continue;

    const spots = await ctx.db.query("spots").withIndex("by_owner", (q) => q.eq("ownerUserId", user._id)).collect();
    const nodes = await ctx.db.query("nodes").withIndex("by_owner", (q) => q.eq("ownerUserId", user._id)).collect();
    const brand = await ctx.db.query("brands").withIndex("by_owner", (q) => q.eq("ownerUserId", user._id)).first();
    await ctx.db.insert("invitations", {
      tenantId: user.tenantId,
      email: user.email.trim().toLowerCase(),
      name: user.name,
      roles: staffRoles,
      customRoleKeys: user.customRoleKeys,
      providerProfile: user.providerProfile,
      ownsSpotIds: spots.length > 0 ? spots.map((s) => s._id) : undefined,
      ownsNodeIds: nodes.length > 0 ? nodes.map((n) => n._id) : undefined,
      brandId: brand?._id,
      status: "pending",
      expiresAt: now + INVITATION_TTL_MS,
      sentCount: 0,
      createdAt: now,
    });
    await ctx.db.patch(user._id, {
      roles: [],
      customRoleKeys: undefined,
      email: undefined,
      emailVerified: false,
      authProviders: [],
      disabledAt: now,
      disabledReason: "Replaced by an invitation when sign-in was rebuilt (migrations.ts).",
    });
    invited++;
  }
  return { invited };
}

const MIGRATIONS: [name: string, run: (ctx: MutationCtx) => Promise<Record<string, unknown>>][] = [
  ["secrets.reencrypt", reencryptSecrets],
  [FILES_ADOPTED, adoptExistingFiles],
  ["accounts.legacyStaffToInvitations", legacyStaffToInvitations],
];

export const run = internalMutation({
  args: {},
  handler: async (ctx) => {
    const ran: Record<string, Record<string, unknown>> = {};
    for (const [name, migrate] of MIGRATIONS) {
      if (await done(ctx, name)) continue;
      try {
        const result = await migrate(ctx);
        await record(ctx, name, result);
        ran[name] = result;
      } catch (error) {
        // Stop at the first failure: nothing of this run is committed.
        throw new ConvexError({ code: "MIGRATION_FAILED", migration: name, cause: error instanceof ConvexError ? error.data : String(error) });
      }
    }
    return { ran, upToDate: Object.keys(ran).length === 0 };
  },
});
