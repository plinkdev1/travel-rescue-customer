/* eslint-disable */
/**
 * OFFLINE SHIM — see server.js. The module list below is maintained by hand
 * while Convex egress is blocked; `npx convex dev` regenerates it from the
 * actual contents of convex/ once egress is allowed.
 */
import type { ApiFromModules, FilterApi, FunctionReference } from "convex/server";
import type * as healthcheck from "../healthcheck.js";
import type * as seed from "../seed.js";

declare const fullApi: ApiFromModules<{
  healthcheck: typeof healthcheck;
  seed: typeof seed;
}>;
export declare const api: FilterApi<typeof fullApi, FunctionReference<any, "public">>;
export declare const internal: FilterApi<typeof fullApi, FunctionReference<any, "internal">>;
