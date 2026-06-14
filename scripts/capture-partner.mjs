#!/usr/bin/env node
/**
 * Capture the partner (agent) app's key screens against the live backend.
 * Run from the customer repo (version-matched Playwright). Pulls a job id via
 * `convex run partner:queue`, serves the partner web build, shoots each screen.
 */
import http from "node:http";
import { readFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { execSync } from "node:child_process";
import { chromium } from "playwright";

const distDir = "/home/user/travel-rescue-partner/dist";
const outDir = "/home/user/travel-rescue-partner/docs/screenshots";
const backendDir = "/home/user/travel-rescue-customer/packages/backend";

function convexRun(fn, args = {}) {
  const out = execSync(`npx convex run ${fn} '${JSON.stringify(args)}'`, {
    cwd: backendDir,
    env: { ...process.env, CONVEX_AGENT_MODE: "anonymous" },
    encoding: "utf8",
  });
  return JSON.parse(out.trim());
}

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".woff": "font/woff", ".woff2": "font/woff2" };

async function serve(root) {
  const server = http.createServer(async (req, res) => {
    try {
      const u = decodeURIComponent((req.url ?? "/").split("?")[0]);
      let fp = path.join(root, u);
      let i = await stat(fp).catch(() => null);
      if (i?.isDirectory()) { fp = path.join(fp, "index.html"); i = await stat(fp).catch(() => null); }
      if (!i && !path.extname(u)) { fp = path.join(root, "index.html"); i = await stat(fp).catch(() => null); }
      if (!i) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { "content-type": MIME[path.extname(fp)] ?? "application/octet-stream" });
      res.end(await readFile(fp));
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  await new Promise((r) => server.listen(0, r));
  return server;
}

async function main() {
  const jobs = convexRun("partner:queue");
  const delivery = jobs.find((j) => j.fulfillmentMode === "delivery") ?? jobs[0];
  console.log(`  job=${delivery._id} (${delivery.fulfillmentMode})`);

  await mkdir(outDir, { recursive: true });
  const server = await serve(distDir);
  const base = `http://127.0.0.1:${server.address().port}`;

  const browser = await chromium.launch({ args: ["--ignore-certificate-errors"] });
  const ctx = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.warn("  pageerror:", e.message));

  const routes = [
    ["/onboarding", "01-onboarding", 2600],
    ["/queue", "02-queue", 3000],
    [`/job/${delivery._id}`, "03-job", 5500],
    ["/earnings", "04-earnings", 2600],
    ["/settings", "05-settings", 2600],
    ["/notifications", "06-notifications", 2600],
    ["/signin", "07-signin", 2600],
  ];
  for (const [route, name, wait] of routes) {
    try {
      await page.goto(`${base}${route}`, { waitUntil: "networkidle", timeout: 60000 });
      await page.waitForTimeout(wait);
      await page.screenshot({ path: path.join(outDir, `${name}.png`) });
      console.log(`  ✓ ${name}`);
    } catch (e) {
      console.warn(`  ✗ ${name}:`, e.message);
    }
  }

  // Host walk-in (Phase F) — inject a real demo-host session into the persisted store.
  try {
    const host = convexRun("auth:signInDemo", { role: "host" });
    await page.goto(`${base}/signin`, { waitUntil: "networkidle", timeout: 60000 });
    await page.evaluate(
      ([token]) =>
        localStorage.setItem(
          "rebound-partner",
          JSON.stringify({ state: { onboardingComplete: true, mapsProvider: "google", locale: "en", sessionToken: token }, version: 0 }),
        ),
      [host.token],
    );
    await page.goto(`${base}/walkin`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForTimeout(2800);
    await page.screenshot({ path: path.join(outDir, "08-walkin.png") });
    console.log("  ✓ 08-walkin (host)");
  } catch (e) {
    console.warn("  ✗ 08-walkin:", e.message);
  }

  await browser.close();
  server.close();
  console.log(`Done → ${outDir}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
