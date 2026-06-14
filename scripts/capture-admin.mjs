#!/usr/bin/env node
/**
 * Screenshot the running Next.js admin (desktop viewport) into a target dir.
 * The console is now session-gated, so we capture the sign-in screen first, then
 * inject a real demo-admin session token (via `convex run auth:signInDemo`) into
 * localStorage and capture the authed console pages.
 * Usage: node scripts/capture-admin.mjs <baseUrl> <outDir>
 * Run from the customer repo (which has a version-matched Playwright + browser).
 */
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const base = process.argv[2] ?? "http://127.0.0.1:3031";
const outDir = path.resolve(process.argv[3] ?? "/home/user/travel-rescue-admin/docs/screenshots");
const backendDir = path.join(root, "packages/backend");
const TOKEN_KEY = "rebound-admin-session";

function convexRun(fn, args = {}) {
  const out = execSync(`npx convex run ${fn} '${JSON.stringify(args)}'`, {
    cwd: backendDir,
    env: { ...process.env, CONVEX_AGENT_MODE: "anonymous" },
    encoding: "utf8",
  });
  return JSON.parse(out.trim());
}

const routes = [
  ["/", "01-overview", null],
  ["/reservations", "02-reservations", 'tbody tr:has-text("Completed")'],
  ["/integrations", "03-integrations", null],
  ["/payments", "04-payments", null],
  ["/fees", "05-fees", null],
  ["/providers", "06-providers", null],
  ["/white-label", "07-white-label", null],
  ["/markets", "08-markets", null],
  ["/roles", "09-roles", null],
  ["/monetization", "10-monetization", null],
  ["/audit", "11-audit", null],
  ["/users", "12-users", null],
  ["/reviews", "14-reviews", null],
];

async function main() {
  await mkdir(outDir, { recursive: true });
  console.log("Issuing a demo-admin session…");
  const session = convexRun("auth:signInDemo", { role: "admin" });

  const browser = await chromium.launch({ args: ["--ignore-certificate-errors"] });
  const ctx = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.warn("  pageerror:", e.message));

  // 1) Sign-in screen (no token yet).
  try {
    await page.goto(`${base}/`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForTimeout(2000);
    await page.screenshot({ path: path.join(outDir, "00-signin.png") });
    console.log("  ✓ 00-signin");
  } catch (e) {
    console.warn("  ✗ 00-signin:", e.message);
  }

  // 2) Inject a real session token, then capture the authed console.
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [TOKEN_KEY, session.token]);

  for (const [route, name, clickSel] of routes) {
    try {
      await page.goto(`${base}${route}`, { waitUntil: "networkidle", timeout: 60000 });
      await page.waitForTimeout(2600);
      if (clickSel) {
        try {
          await page.locator(clickSel).first().click({ timeout: 5000 });
          await page.waitForTimeout(1500);
        } catch (e) {
          console.warn(`  click ${clickSel} failed:`, e.message);
        }
      }
      await page.screenshot({ path: path.join(outDir, `${name}.png`) });
      console.log(`  ✓ ${name}`);
    } catch (e) {
      console.warn(`  ✗ ${name}:`, e.message);
    }
  }
  // Brand portal as a MERCHANT — shows the permission-scoped console nav.
  try {
    const merchant = convexRun("auth:signInDemo", { role: "merchant" });
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [TOKEN_KEY, merchant.token]);
    await page.goto(`${base}/brand`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForTimeout(2600);
    await page.screenshot({ path: path.join(outDir, "13-brand-portal.png") });
    console.log("  ✓ 13-brand-portal (merchant)");
  } catch (e) {
    console.warn("  ✗ 13-brand-portal:", e.message);
  }

  await browser.close();
  console.log(`Done → ${outDir}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
