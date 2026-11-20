#!/usr/bin/env node
/**
 * Settings for a LOCAL development backend, so every app can be clicked through
 * without real keys:
 *
 *   DEMO_SIGN_IN=enabled    one-tap demo sign-in (demo accounts only)
 *   EMAIL_DELIVERY=outbox   e-mail is captured in the `emailOutbox` table, not sent
 *   SECRETS_KEY=<random>    generated once for this machine; encrypts Admin → Integrations
 *
 *   pnpm --filter @rebound/backend dev:env      (with `convex dev` running)
 *
 * Safe to run again: it never replaces an existing SECRETS_KEY. It refuses to
 * touch anything but a local deployment — a real one is configured by hand, see
 * docs/SIGN-IN.md ("Deployment settings").
 */
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const envFile = join(root, ".env.local");
if (!existsSync(envFile)) {
  console.error("No .env.local here yet. Start the backend first:  npx convex dev");
  process.exit(1);
}
const deployment = /^CONVEX_DEPLOYMENT=([^\s#]+)/m.exec(readFileSync(envFile, "utf8"))?.[1] ?? "";
if (!/^(anonymous|local):/.test(deployment) && !process.argv.includes("--force")) {
  console.error(
    `This sets demo-friendly settings and is meant for a local deployment only.\n` +
      `.env.local points at "${deployment.split(":")[0] || "?"}:…". For a real deployment follow docs/SIGN-IN.md.\n` +
      `(Pass --force if this really is a throwaway deployment.)`,
  );
  process.exit(1);
}

const convex = (...args) => execFileSync("npx", ["convex", ...args], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

const existing = new Set(
  convex("env", "list")
    .split("\n")
    .map((line) => /^([A-Z][A-Z0-9_]*)\b/.exec(line.trim())?.[1])
    .filter(Boolean),
);

const done = [];
const set = (name, value) => {
  convex("env", "set", name, value);
  done.push(name);
};
set("DEMO_SIGN_IN", "enabled");
set("EMAIL_DELIVERY", "outbox");
if (existing.has("SECRETS_KEY")) {
  console.log("SECRETS_KEY is already set — left as it is.");
} else {
  set("SECRETS_KEY", randomBytes(32).toString("base64"));
}

console.log(`Set on ${deployment.split(":")[0]} deployment: ${done.join(", ")}.`);
console.log("Next:  pnpm --filter @rebound/backend seed   (loads the demo data)");
