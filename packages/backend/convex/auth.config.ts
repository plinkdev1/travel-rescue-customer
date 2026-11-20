/**
 * Which access tokens this deployment accepts: only the ones its own auth
 * component signs (issuer `${CONVEX_CLOUD_URL}/components/auth`, verified against
 * the deployment's JWKS). No third-party identity provider is trusted directly —
 * Google and Apple sign-ins are exchanged for one of these sessions server-side.
 */
import type { AuthConfig } from "convex/server";
import { convexAuthProvider } from "@convex-dev/auth/server";

export default {
  providers: [convexAuthProvider()],
} satisfies AuthConfig;
