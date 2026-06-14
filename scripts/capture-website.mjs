#!/usr/bin/env node
/** Screenshot the marketing website — hero + key sections + full page. Run from customer repo. */
import http from "node:http";
import { readFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const distDir = "/home/user/travel-rescue-website/dist";
const outDir = "/home/user/travel-rescue-website/docs/screenshots";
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

async function main() {
  await mkdir(outDir, { recursive: true });
  const server = await serve(distDir);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ args: ["--ignore-certificate-errors"] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(base, { waitUntil: "networkidle", timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(outDir, "01-hero.png") });
  console.log("  ✓ 01-hero");

  // Section shots via scrollIntoView on the section anchors.
  const sections = [
    ["how-it-works", "02-how-it-works"],
    ["delivery", "03-delivery"],
    ["kits", "04-why-us"],
    ["cities", "05-cities"],
    ["faq", "06-faq"],
  ];
  for (const [id, name] of sections) {
    try {
      await page.evaluate((i) => document.getElementById(i)?.scrollIntoView({ block: "start" }), id);
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(outDir, `${name}.png`) });
      console.log(`  ✓ ${name}`);
    } catch (e) { console.warn(`  ✗ ${name}:`, e.message); }
  }
  await page.screenshot({ path: path.join(outDir, "07-full.png"), fullPage: true });
  console.log("  ✓ 07-full");
  await browser.close();
  server.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
