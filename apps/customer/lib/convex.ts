import { ConvexReactClient } from "convex/react";

/**
 * Single Convex client for the app. Points at the local anonymous deployment in
 * dev; set `EXPO_PUBLIC_CONVEX_URL` for a cloud deploy. Baked at build time for
 * the web export.
 */
const url = process.env.EXPO_PUBLIC_CONVEX_URL ?? "http://127.0.0.1:3210";

export const convex = new ConvexReactClient(url, {
  unsavedChangesWarning: false,
});
