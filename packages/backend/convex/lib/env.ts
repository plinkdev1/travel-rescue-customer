/**
 * Deployment settings — every environment value the backend reads, in one place.
 *
 * Set them with `npx convex env set NAME value` (or in the Convex dashboard); they
 * are documented in `.env.example` and `docs/SIGN-IN.md`. Third-party API keys do
 * NOT belong here: they are entered in Admin → Integrations and stored encrypted
 * (`integrations` table). The exceptions are the values the platform needs before
 * anyone can sign in to Admin: the key that encrypts that store, the sign-in
 * providers' credentials, and a fallback mail key for the very first owner.
 */

const read = (name: string): string | undefined => {
  const value = process.env[name];
  return value === undefined || value.trim() === "" ? undefined : value.trim();
};

/** The six apps a person can sign in to. Each has its own web origin. */
export const APPS = ["customer", "partner", "driver", "servicer", "admin", "ops"] as const;
export type AppKey = (typeof APPS)[number];

const APP_URL_ENV: Record<AppKey, string> = {
  customer: "SITE_URL",
  partner: "PARTNER_APP_URL",
  driver: "DRIVER_APP_URL",
  servicer: "SERVICER_APP_URL",
  admin: "ADMIN_APP_URL",
  ops: "OPS_APP_URL",
};

/** Local development defaults: the ports the apps are served on in `docs/RUN-LOCAL.md`. */
const LOCAL_APP_URL: Record<AppKey, string> = {
  customer: "http://localhost:8081",
  partner: "http://localhost:8082",
  servicer: "http://localhost:8083",
  driver: "http://localhost:8084",
  admin: "http://localhost:3000",
  ops: "http://localhost:8087",
};

/** Public origin of an app, without a trailing slash. E-mailed links land here. */
export function appUrl(app: AppKey): string {
  return (read(APP_URL_ENV[app]) ?? LOCAL_APP_URL[app]).replace(/\/+$/, "");
}

/** Whether an app's origin was set explicitly (false ⇒ the localhost default is in use). */
export function appUrlConfigured(app: AppKey): boolean {
  return read(APP_URL_ENV[app]) !== undefined;
}

/** Every origin a Google / Apple sign-in may return to. */
export function appOrigins(): string[] {
  const origins = new Set<string>();
  for (const app of APPS) {
    try {
      origins.add(new URL(appUrl(app)).origin);
    } catch {
      /* a malformed value is reported by deploymentChecks() */
    }
  }
  return [...origins];
}

/**
 * One-tap demo sign-in. Off unless the deployment says `DEMO_SIGN_IN=enabled`;
 * even then it only ever opens accounts marked `isDemo`.
 */
export function demoSignInEnabled(): boolean {
  return read("DEMO_SIGN_IN") === "enabled";
}

/**
 * `outbox`: e-mails are written to the `emailOutbox` table instead of being sent
 * (local development, automated tests of the apps, the public demo).
 * `provider` (default): e-mails go out through Resend; sending fails loudly when
 * no key is configured, so a production deployment can never silently drop a
 * sign-in link.
 */
export function emailDelivery(): "outbox" | "provider" {
  return read("EMAIL_DELIVERY") === "outbox" ? "outbox" : "provider";
}

/** Bootstrap mail key, used only until one is saved in Admin → Integrations. */
export function fallbackResendKey(): string | undefined {
  return read("RESEND_API_KEY");
}

/** Bootstrap sender, e.g. `Travel Rescue <hello@example.com>`. */
export function fallbackEmailFrom(): string | undefined {
  return read("EMAIL_FROM");
}

/** 32 random bytes, base64 — encrypts the Integrations key store (lib/secret.ts). */
export function secretsKey(): string | undefined {
  return read("SECRETS_KEY");
}

const NOT_CONFIGURED = "not-configured";

/**
 * Whether a social sign-in provider has credentials. The provider components
 * read their credentials when the backend is deployed (`convex.config.ts`), so a
 * change takes effect on the next deploy.
 */
export function socialProviderConfigured(provider: "google" | "apple"): boolean {
  const names =
    provider === "google"
      ? ["AUTH_GOOGLE_CLIENT_ID", "AUTH_GOOGLE_CLIENT_SECRET"]
      : ["AUTH_APPLE_CLIENT_ID", "AUTH_APPLE_TEAM_ID", "AUTH_APPLE_KEY_ID", "AUTH_APPLE_PRIVATE_KEY"];
  return names.every((name) => {
    const value = read(name);
    return value !== undefined && value !== NOT_CONFIGURED;
  });
}

/** What an operator should fix before real users arrive. Empty ⇒ nothing to do. */
export function deploymentChecks(): { level: "error" | "warn"; code: string; message: string }[] {
  const out: { level: "error" | "warn"; code: string; message: string }[] = [];
  if (secretsKey() === undefined) {
    out.push({ level: "error", code: "SECRETS_KEY_MISSING", message: "SECRETS_KEY is not set: API keys cannot be saved in Admin → Integrations." });
  }
  if (demoSignInEnabled()) {
    out.push({ level: "warn", code: "DEMO_SIGN_IN_ENABLED", message: "One-tap demo sign-in is on. Turn it off (unset DEMO_SIGN_IN) on a deployment with real users." });
  }
  if (emailDelivery() === "outbox") {
    out.push({ level: "warn", code: "EMAIL_OUTBOX", message: "E-mails are captured, not sent (EMAIL_DELIVERY=outbox). Unset it and add a Resend key to send real e-mail." });
  }
  for (const app of APPS) {
    if (!appUrlConfigured(app)) {
      out.push({ level: "warn", code: "APP_URL_DEFAULT", message: `${APP_URL_ENV[app]} is not set: links for the ${app} app point at ${LOCAL_APP_URL[app]}.` });
    } else {
      try {
        const url = new URL(appUrl(app));
        if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
          out.push({ level: "warn", code: "APP_URL_NOT_HTTPS", message: `${APP_URL_ENV[app]} should be an https origin.` });
        }
      } catch {
        out.push({ level: "error", code: "APP_URL_INVALID", message: `${APP_URL_ENV[app]} is not a valid URL.` });
      }
    }
  }
  return out;
}
