/**
 * Typed handle to the canonical Convex API. The customer app consumes the
 * backend's generated contract directly in-repo; the satellite repos will consume
 * the published `@rebound/api` package (Phase 4). `api.js` is just the `anyApi`
 * proxy at runtime, so importing it is cheap and pulls no server code.
 */
export { api } from "@rebound/backend/convex/_generated/api";
export type { Id, Doc } from "@rebound/backend/convex/_generated/dataModel";
