#!/usr/bin/env node
/**
 * Screenshot the running Next.js admin (desktop viewport) into a target dir.
 * Usage: node scripts/capture-admin.mjs <baseUrl> <outDir>
 * Run from the customer repo (which has a version-matched Playwright + browser).
 */
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.argv[2] ?? "http://127.0.0.1:3031";
const outDir = path.resolve(process.argv[3] ?? "/home/user/travel-rescue-admin/docs/screenshots");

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
];

async function main() {
  await mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({ args: ["--ignore-certificate-errors"] });
  const ctx = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.warn("  pageerror:", e.message));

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
  await browser.close();
  console.log(`Done → ${outDir}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
