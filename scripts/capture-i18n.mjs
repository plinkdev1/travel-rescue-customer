#!/usr/bin/env node
/** Screenshot the customer app in several languages (sets the persisted locale
 *  before load). Run from the customer repo. */
import http from "node:http";
import { readFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const distDir = "/home/user/travel-rescue-customer/apps/customer/dist";
const outDir = "/home/user/travel-rescue-customer/docs/screenshots";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg" };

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
  await mkdir(outDir, { recursive: true });
  const server = await serve(distDir);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ args: ["--ignore-certificate-errors"] });

  const shots = [
    ["en", "/settings", "16-languages", 2600],
    ["es", "/home", "17-home-es", 6000],
    ["ja", "/home", "18-home-ja", 6000],
    ["ar", "/home", "19-home-ar", 6000],
  ];
  for (const [locale, route, name, wait] of shots) {
    const ctx = await browser.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
    });
    await ctx.addInitScript((loc) => {
      window.localStorage.setItem(
        "rebound-customer",
        JSON.stringify({ state: { onboardingComplete: true, signedIn: false, userEmail: null, mapsProvider: "google", locale: loc }, version: 0 }),
      );
    }, locale);
    const page = await ctx.newPage();
    try {
      await page.goto(`${base}${route}`, { waitUntil: "networkidle", timeout: 60000 });
      await page.waitForTimeout(wait);
      await page.screenshot({ path: path.join(outDir, `${name}.png`) });
      console.log(`  ✓ ${name} (${locale})`);
    } catch (e) {
      console.warn(`  ✗ ${name}:`, e.message);
    }
    await ctx.close();
  }
  await browser.close();
  server.close();
  console.log(`Done → ${outDir}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
