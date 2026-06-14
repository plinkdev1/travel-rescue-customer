#!/usr/bin/env node
/** Screenshot the Servicer app vs the live backend. Run from the customer repo. */
import http from "node:http";
import { readFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { execSync } from "node:child_process";
import { chromium } from "playwright";

const distDir = "/home/user/travel-rescue-servicer/dist";
const outDir = "/home/user/travel-rescue-servicer/docs/screenshots";
const backendDir = "/home/user/travel-rescue-customer/packages/backend";
const run = (fn, a = {}) => JSON.parse(execSync(`npx convex run ${fn} '${JSON.stringify(a)}'`, { cwd: backendDir, env: { ...process.env, CONVEX_AGENT_MODE: "anonymous" }, encoding: "utf8" }).trim());
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

async function serve(root) {
  const s = http.createServer(async (req, res) => {
    try {
      const u = decodeURIComponent((req.url ?? "/").split("?")[0]);
      let fp = path.join(root, u); let i = await stat(fp).catch(() => null);
      if (i?.isDirectory()) { fp = path.join(fp, "index.html"); i = await stat(fp).catch(() => null); }
      if (!i && !path.extname(u)) { fp = path.join(root, "index.html"); i = await stat(fp).catch(() => null); }
      if (!i) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { "content-type": MIME[path.extname(fp)] ?? "application/octet-stream" }); res.end(await readFile(fp));
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  await new Promise((r) => s.listen(0, r));
  return s;
}

async function main() {
  const jobs = run("servicer:queue");
  const jobId = jobs[0]?._id;
  await mkdir(outDir, { recursive: true });
  const server = await serve(distDir);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ args: ["--ignore-certificate-errors"] });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.warn("  pageerror:", e.message));
  const shots = [["/onboarding", "01-onboarding", 2600, null], ["/queue", "02-queue", 3000, null], [`/job/${jobId}`, "03-job", 3000, "Start inspection"], ["/earnings", "04-earnings", 2600, null], ["/settings", "05-settings", 2200, null], ["/notifications", "06-notifications", 2600, null], ["/signin", "07-signin", 2600, null]];
  for (const [route, name, wait, click] of shots) {
    try {
      await page.goto(`${base}${route}`, { waitUntil: "networkidle", timeout: 60000 });
      await page.waitForTimeout(wait);
      if (click) { try { await page.getByText(click, { exact: false }).first().click({ timeout: 4000 }); await page.waitForTimeout(1200); } catch (e) { console.warn(`  click ${click}:`, e.message); } }
      await page.screenshot({ path: path.join(outDir, `${name}.png`) });
      console.log(`  ✓ ${name}`);
    } catch (e) { console.warn(`  ✗ ${name}:`, e.message); }
  }
  await browser.close(); server.close(); console.log(`Done → ${outDir}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
