#!/usr/bin/env node
/** Screenshot the internal-ops console (5 tools + an extra Insights state). Run from the customer repo. */
import http from "node:http";
import { readFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const distDir = "/home/user/travel-rescue-internal-ops/dist";
const outDir = "/home/user/travel-rescue-internal-ops/docs/screenshots";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

async function serve(root) {
  const server = http.createServer(async (req, res) => {
    try {
      const u = decodeURIComponent((req.url ?? "/").split("?")[0]);
      let fp = path.join(root, u);
      let i = await stat(fp).catch(() => null);
      if (i?.isDirectory()) { fp = path.join(fp, "index.html"); i = await stat(fp).catch(() => null); }
      if (!i) { fp = path.join(root, "index.html"); i = await stat(fp).catch(() => null); }
      if (!i) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { "content-type": MIME[path.extname(fp)] ?? "application/octet-stream" });
      res.end(await readFile(fp));
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  await new Promise((r) => server.listen(0, r));
  return server;
}

const nav = (page, label) => page.locator(`.bg-panel button:has-text(${JSON.stringify(label)})`).first().click();
const suggest = async (page, q) => { await page.locator(`aside >> text=${JSON.stringify(q)}`).first().click().catch(() => {}); await page.waitForTimeout(450); };

async function main() {
  await mkdir(outDir, { recursive: true });
  const server = await serve(distDir);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ args: ["--ignore-certificate-errors"] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(base, { waitUntil: "networkidle", timeout: 60000 });
  await page.waitForTimeout(1200);

  // 01 — Ops Insights (net + at-risk)
  await suggest(page, "What's the platform net and blended take rate?");
  await suggest(page, "Which tenant is most at risk?");
  await page.screenshot({ path: path.join(outDir, "01-insights.png") });

  const tabs = [
    ["Tenant Health", "02-tenant-health"],
    ["Settlements", "03-settlements"],
    ["Release Console", "04-release"],
    ["Incident Commander", "05-incident"],
  ];
  for (const [label, name] of tabs) {
    await nav(page, label);
    await page.waitForTimeout(650);
    await page.screenshot({ path: path.join(outDir, `${name}.png`) });
    console.log("captured", name);
  }

  // 06 — Ops Insights again (fresh mount), a different conversation
  await nav(page, "Ops Insights");
  await page.waitForTimeout(500);
  await suggest(page, "Is any tenant running two payment providers?");
  await suggest(page, "How many open incidents right now?");
  await page.screenshot({ path: path.join(outDir, "06-insights-providers.png") });
  console.log("captured 06-insights-providers");

  await browser.close();
  await new Promise((r) => server.close(r));
  console.log("done →", outDir);
}
main().catch((e) => { console.error(e); process.exit(1); });
