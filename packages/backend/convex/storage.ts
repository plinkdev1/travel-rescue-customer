/**
 * File storage (Convex built-in — no external bucket/keys). Upload flow:
 *   1) client calls `generateUploadUrl` → 2) POSTs the file to it → 3) gets a
 *   `storageId` → 4) attaches it (e.g. `users.setAvatar`, or review/custody photos).
 * `url` resolves a storageId to a signed URL for display.
 */
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => await ctx.storage.generateUploadUrl(),
});

export const url = query({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, { storageId }) => await ctx.storage.getUrl(storageId),
});
