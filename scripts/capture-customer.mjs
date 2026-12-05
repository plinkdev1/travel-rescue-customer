#!/usr/bin/env node
/**
 * Capture the customer app's key screens against the live local backend.
 * Pulls real ids (region / spot / tier) via `convex run`, serves the exported
 * web build, and shoots each route — including the funnel steps + a tour overlay.
 *
 * Usage: node scripts/capture-customer.mjs
 */
import { existsSync } from "node:fs";
import http from "node:http";
import { readFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(root, "apps/customer/dist");
const outDir = path.join(root, "docs/screenshots");
const backendDir = path.join(root, "packages/backend");

function convexRun(fn, args = {}) {
  const out = execSync(`npx convex run ${fn} '${JSON.stringify(args)}'`, {
    cwd: backendDir,
    env: { ...process.env, CONVEX_AGENT_MODE: "anonymous" },
    encoding: "utf8",
  });
  return JSON.parse(out.trim());
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

async function serveStatic(rootDir) {
  const server = http.createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent((req.url ?? "/").split("?")[0]);
      let filePath = path.join(rootDir, urlPath);
      let info = await stat(filePath).catch(() => null);
      if (info?.isDirectory()) {
        filePath = path.join(filePath, "index.html");
        info = await stat(filePath).catch(() => null);
      }
      if (!info && !path.extname(urlPath)) {
        filePath = path.join(rootDir, "index.html");
        info = await stat(filePath).catch(() => null);
      }
      if (!info) {
        res.writeHead(404);
        res.end("not found");
        return;
      }
      res.writeHead(200, { "content-type": MIME[path.extname(filePath)] ?? "application/octet-stream" });
      res.end(await readFile(filePath));
    } catch (err) {
      res.writeHead(500);
      res.end(String(err));
    }
  });
  await new Promise((r) => server.listen(0, r));
  return server;
}

async function main() {
  console.log("Fetching ids from live backend…");
  const regions = convexRun("regions:list");
  const lisbon = regions.find((r) => r.name === "Lisbon") ?? regions[0];
  const spots = convexRun("spots:nearby", { regionId: lisbon._id });
  const tiers = convexRun("catalogue:listTiers");
  const spotId = spots[0]._id;
  const tier2 = (tiers.find((t) => t.level === 2) ?? tiers[1] ?? tiers[0])._id;
  const customer = convexRun("users:getDemoCustomer");
  const reservations = convexRun("reservations:listForUser", { userId: customer._id });
  const activeRes = (reservations.find((r) => ["active", "dispatched", "confirmed"].includes(r.status)) ?? reservations[0])?._id;
  const doneRes = (reservations.find((r) => ["returned", "completed"].includes(r.status)) ?? reservations[0])?._id;
  console.log(`  region=${lisbon._id} spot=${spotId} tier=${tier2} track=${activeRes} rate=${doneRes}`);

  await mkdir(outDir, { recursive: true });
  const server = await serveStatic(distDir);
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  console.log(`Serving ${distDir} at ${base}`);

  // The sandbox egress proxy MITMs TLS with a CA that Chromium doesn't trust, so
  // external CDNs (fonts, Leaflet, OSM tiles) fail cert checks here. Ignore cert
  // errors for screenshots only — the deployed app is unaffected.
  const browser = await chromium.launch({ args: ["--ignore-certificate-errors"], ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}) });
  const ctx = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.warn("  pageerror:", e.message));

  const shot = async (route, name, { wait = 2600, click, scrollY } = {}) => {
    try {
      await page.goto(`${base}${route}`, { waitUntil: "networkidle", timeout: 60000 });
      await page.waitForTimeout(wait);
      if (scrollY) {
        await page.evaluate((y) => {
          // Find the element that actually scrolls (RN Web wraps ScrollView in a
          // div with overflow); pick the one with the most hidden content.
          let best = null;
          let bestDiff = 0;
          for (const el of Array.from(document.querySelectorAll("*"))) {
            const diff = el.scrollHeight - el.clientHeight;
            const oy = getComputedStyle(el).overflowY;
            if (diff > bestDiff && (oy === "auto" || oy === "scroll")) {
              best = el;
              bestDiff = diff;
            }
          }
          (best ?? document.scrollingElement ?? document.body).scrollTop = y;
          window.scrollTo(0, y);
        }, scrollY);
        await page.waitForTimeout(900);
      }
      if (click) {
        try {
          await page.getByText(click, { exact: false }).first().click({ timeout: 5000 });
          await page.waitForTimeout(1200);
        } catch (e) {
          console.warn(`  click "${click}" failed:`, e.message);
        }
      }
      await page.screenshot({ path: path.join(outDir, `${name}.png`) });
      console.log(`  ✓ ${name}`);
    } catch (e) {
      console.warn(`  ✗ ${name}:`, e.message);
    }
  };

  await shot("/onboarding", "01-onboarding");
  await shot("/home", "02-home", { wait: 6500 }); // allow Leaflet + OSM tiles
  await shot(`/spot/${spotId}`, "03-spot-detail");
  await shot("/book", "04-book-dates");
  await shot("/book?step=1", "05-book-tier");
  await shot(`/book?step=2&tierId=${tier2}&spotId=${spotId}`, "06-book-review");
  await shot(`/book?step=2&tierId=${tier2}&spotId=${spotId}&mode=delivery`, "16-book-choose-driver", { scrollY: 520 });
  await shot("/bookings", "07-bookings");
  await shot("/profile", "08-profile");
  await shot("/delivery", "09-delivery");
  await shot("/tours", "10-tours");
  await shot("/tours", "11-tour-overlay", { click: "Replay tour" });
  await shot("/settings", "12-settings");
  if (activeRes) await shot(`/track/${activeRes}`, "13-track", { wait: 6000 });
  if (doneRes) await shot(`/rate/${doneRes}`, "14-rate");
  await shot("/signin", "15-signin");
  await shot("/notifications", "20-notifications");

  await browser.close();
  server.close();
  console.log(`Done → ${outDir}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
