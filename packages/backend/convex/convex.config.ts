/**
 * The deployment's components.
 *
 * Sign-in is Convex Auth: a core component that owns sessions (rotating refresh
 * tokens, deployment-signed access tokens) plus one component per sign-in method.
 * The app keeps ownership of the `users` table; the components only ever hold an
 * opaque user id. E-mail goes out through the Resend component (queue, retries,
 * batching); `convex/email.ts` decides whether a message is really sent.
 *
 * Deployment settings (environment values) are read in `convex/lib/env.ts` and
 * listed in `.env.example`; none is required to run the demo locally — see
 * `docs/SIGN-IN.md`.
 */
import { defineApp } from "convex/server";
import auth from "@convex-dev/auth/convex.config.js";
import authEmail from "@convex-dev/auth/components/email/convex.config.js";
import authPassword from "@convex-dev/auth/components/password/convex.config.js";
import authGoogle from "@convex-dev/auth/components/google/convex.config.js";
import authApple from "@convex-dev/auth/components/apple/convex.config.js";
import resend from "@convex-dev/resend/convex.config.js";
import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";

const app = defineApp();

// The core must be mounted under its default name, `auth`: access tokens are
// issued as `${CONVEX_CLOUD_URL}/components/auth` and `auth.config.ts` accepts
// only that issuer.
app.use(auth);
app.use(authEmail);
app.use(authPassword);
// Google and Apple read their credentials here, when the backend is deployed:
// after setting or changing them (`npx convex env set AUTH_GOOGLE_CLIENT_ID …`),
// deploy again. Without credentials the components are installed but idle, and
// `auth.providers` tells the apps to hide the buttons. The values cannot be
// bound by reference (`app.env.…`) because a referenced variable must then be set
// on every deployment, including local development and the demo.
const unset = "not-configured";
app.use(authGoogle, {
  httpPrefix: "/oauth/google",
  env: {
    CLIENT_ID: process.env.AUTH_GOOGLE_CLIENT_ID ?? unset,
    CLIENT_SECRET: process.env.AUTH_GOOGLE_CLIENT_SECRET ?? unset,
  },
});
app.use(authApple, {
  httpPrefix: "/oauth/apple",
  env: {
    CLIENT_ID: process.env.AUTH_APPLE_CLIENT_ID ?? unset,
    TEAM_ID: process.env.AUTH_APPLE_TEAM_ID ?? unset,
    KEY_ID: process.env.AUTH_APPLE_KEY_ID ?? unset,
    PRIVATE_KEY: process.env.AUTH_APPLE_PRIVATE_KEY ?? unset,
  },
});
app.use(resend);
app.use(rateLimiter);

export default app;
