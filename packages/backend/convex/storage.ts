/**
 * File uploads (Convex storage).
 *
 *   1. `generateUploadUrl({ purpose })`  — signed-in callers only, rate limited
 *   2. the client POSTs the file to that URL and receives a `storageId`
 *   3. `register({ storageId, purpose })` — checks type and size, records the
 *      caller as the owner; a file that fails the check is deleted on the spot
 *   4. the file is attached where it belongs (e.g. `users.setAvatar`)
 *
 * A file nobody registered is not served by `url` and is removed by the daily
 * clean-up. Replacing a file deletes the old one; erasing an account deletes the
 * files it owns (privacy.ts).
 */
import { ConvexError, v } from "convex/values";
import { internalMutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { userMutation, viewerQuery } from "./lib/functions";
import { enforceRateLimit } from "./lib/rateLimits";
import { PERMISSIONS, type Permission } from "./lib/rbac";
import { requireNotDemo, userCan } from "./lib/session";

const MB = 1024 * 1024;
const IMAGES = ["image/jpeg", "image/png", "image/webp"];

type Purpose = Doc<"files">["purpose"];

/** What each kind of upload may be. SVG is refused everywhere: it can carry script. */
const RULES: Record<Purpose, { maxBytes: number; types: string[]; visibility: "public" | "private"; staff?: Permission }> = {
  avatar: { maxBytes: 5 * MB, types: IMAGES, visibility: "public" },
  review_photo: { maxBytes: 8 * MB, types: IMAGES, visibility: "public" },
  chat_attachment: { maxBytes: 8 * MB, types: [...IMAGES, "application/pdf"], visibility: "private" },
  claim_photo: { maxBytes: 8 * MB, types: IMAGES, visibility: "private" },
  custody_photo: { maxBytes: 8 * MB, types: IMAGES, visibility: "private", staff: PERMISSIONS.ORDERS_FULFIL },
  brand_asset: { maxBytes: 5 * MB, types: IMAGES, visibility: "public", staff: PERMISSIONS.CATALOGUE_MANAGE },
  catalogue_asset: { maxBytes: 8 * MB, types: IMAGES, visibility: "public", staff: PERMISSIONS.CATALOGUE_MANAGE },
  theme_asset: { maxBytes: 5 * MB, types: IMAGES, visibility: "public", staff: PERMISSIONS.THEME_MANAGE },
};

const vPurpose = v.union(
  v.literal("avatar"),
  v.literal("review_photo"),
  v.literal("chat_attachment"),
  v.literal("custody_photo"),
  v.literal("claim_photo"),
  v.literal("brand_asset"),
  v.literal("catalogue_asset"),
  v.literal("theme_asset"),
);

async function assertMayUpload(ctx: QueryCtx, user: Doc<"users">, purpose: Purpose): Promise<void> {
  // The shared demo accounts cannot put files on the platform: anyone can open
  // them, and what they upload would be served to the next visitor.
  requireNotDemo(user);
  const permission = RULES[purpose].staff;
  if (permission !== undefined && !(await userCan(ctx, user, permission))) {
    throw new ConvexError({ code: "FORBIDDEN", required: permission });
  }
}

export const generateUploadUrl = userMutation({
  args: { purpose: vPurpose },
  handler: async (ctx, { purpose }) => {
    await assertMayUpload(ctx, ctx.user, purpose);
    await enforceRateLimit(ctx, "upload", { userId: ctx.user._id });
    const rule = RULES[purpose];
    return { url: await ctx.storage.generateUploadUrl(), maxBytes: rule.maxBytes, contentTypes: rule.types };
  },
});

export const register = userMutation({
  args: { storageId: v.id("_storage"), purpose: vPurpose },
  handler: async (ctx, { storageId, purpose }) => {
    await assertMayUpload(ctx, ctx.user, purpose);
    const existing = await ctx.db
      .query("files")
      .withIndex("by_storage", (q) => q.eq("storageId", storageId))
      .unique();
    if (existing !== null) {
      if (existing.ownerUserId !== ctx.user._id) throw new ConvexError({ code: "FILE_NOT_FOUND" });
      return { storageId, contentType: existing.contentType, size: existing.size };
    }
    const meta = await ctx.db.system.get(storageId);
    if (meta === null) throw new ConvexError({ code: "FILE_NOT_FOUND" });
    const rule = RULES[purpose];
    const contentType = (meta.contentType ?? "").split(";")[0].trim().toLowerCase();
    if (!rule.types.includes(contentType) || meta.size > rule.maxBytes || meta.size === 0) {
      await ctx.storage.delete(storageId);
      throw new ConvexError({
        code: !rule.types.includes(contentType) ? "FILE_TYPE_NOT_ALLOWED" : "FILE_TOO_LARGE",
        allowed: rule.types,
        maxBytes: rule.maxBytes,
      });
    }
    await ctx.db.insert("files", {
      storageId,
      ownerUserId: ctx.user._id,
      tenantId: ctx.user.tenantId,
      purpose,
      contentType,
      size: meta.size,
      visibility: rule.visibility,
      createdAt: Date.now(),
    });
    return { storageId, contentType, size: meta.size };
  },
});

/**
 * A display URL for a registered file: anyone for a public file; the owner or
 * the tenant's staff for a private one. `null` for anything else — including a
 * file that was never registered.
 */
export const url = viewerQuery({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, { storageId }) => {
    const file = await ctx.db
      .query("files")
      .withIndex("by_storage", (q) => q.eq("storageId", storageId))
      .unique();
    if (file === null) return null;
    if (file.visibility === "private") {
      const viewer = ctx.viewer;
      if (viewer === null) return null;
      const isOwner = file.ownerUserId === viewer._id;
      const isStaff = viewer.tenantId === file.tenantId && (await userCan(ctx, viewer, PERMISSIONS.RESERVATIONS_READ));
      if (!isOwner && !isStaff) return null;
    }
    return await ctx.storage.getUrl(storageId);
  },
});

// --- helpers for the modules that attach files --------------------------------

/** The caller's own registered file of the expected kind, or FILE_NOT_FOUND. */
export async function requireOwnedFile(
  ctx: QueryCtx,
  user: Doc<"users">,
  storageId: Id<"_storage">,
  purpose: Purpose,
): Promise<Doc<"files">> {
  const file = await ctx.db
    .query("files")
    .withIndex("by_storage", (q) => q.eq("storageId", storageId))
    .unique();
  if (file === null || file.ownerUserId !== user._id || file.purpose !== purpose) {
    throw new ConvexError({ code: "FILE_NOT_FOUND" });
  }
  return file;
}

/** Delete a stored file and its record. Safe to call for a file that is already gone. */
export async function deleteOwnedFile(ctx: MutationCtx, storageId: Id<"_storage">): Promise<void> {
  const file = await ctx.db
    .query("files")
    .withIndex("by_storage", (q) => q.eq("storageId", storageId))
    .unique();
  if (file !== null) await ctx.db.delete(file._id);
  if ((await ctx.db.system.get(storageId)) !== null) await ctx.storage.delete(storageId);
}

/** Delete every file an account owns, except those in `keep`. Returns how many went. */
export async function deleteFilesOwnedBy(
  ctx: MutationCtx,
  userId: Id<"users">,
  keep: (file: Doc<"files">) => boolean = () => false,
): Promise<number> {
  const files = await ctx.db
    .query("files")
    .withIndex("by_owner", (q) => q.eq("ownerUserId", userId))
    .collect();
  let deleted = 0;
  for (const file of files) {
    if (keep(file)) continue;
    await deleteOwnedFile(ctx, file.storageId);
    deleted++;
  }
  return deleted;
}

const ORPHAN_AFTER_MS = 24 * 60 * 60 * 1000;
export const FILES_ADOPTED = "files.adoptExisting";

/**
 * Daily clean-up (crons.ts): remove uploads that nobody registered within a day,
 * and registered files that were never attached to anything.
 *
 * It does nothing until the `files.adoptExisting` migration has recorded every
 * file an older deployment already references — otherwise those would look like
 * abandoned uploads.
 */
export const removeOrphans = internalMutation({
  args: {},
  handler: async (ctx) => {
    const adopted = await ctx.db
      .query("migrations")
      .withIndex("by_name", (q) => q.eq("name", FILES_ADOPTED))
      .unique();
    if (adopted === null) return { removed: 0, skipped: "files.adoptExisting has not run" };
    const cutoff = Date.now() - ORPHAN_AFTER_MS;
    const stored = await ctx.db.system
      .query("_storage")
      .withIndex("by_creation_time", (q) => q.gt("_creationTime", adopted.completedAt).lt("_creationTime", cutoff))
      .take(200);
    let removed = 0;
    for (const item of stored) {
      const file = await ctx.db
        .query("files")
        .withIndex("by_storage", (q) => q.eq("storageId", item._id))
        .unique();
      if (file === null || file.attachedTo === undefined) {
        if (file !== null) await ctx.db.delete(file._id);
        await ctx.storage.delete(item._id);
        removed++;
      }
    }
    return { removed };
  },
});
