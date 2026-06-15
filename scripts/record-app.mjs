#!/usr/bin/env node
/**
 * Record a walkthrough video of one app's web build against a static server
 * (and, for backend apps, the live local Convex deployment). Playwright drives a
 * scripted flow and captures it as .webm (the sandbox ffmpeg encodes VP8).
 *
 * Usage: node scripts/record-app.mjs <app> <distDir> <outFile>
 *   <app>      key into STEPS below (drives the flow + viewport)
 *   <distDir>  built web output to serve (expo dist / next / vite dist)
 *   <outFile>  where to write the .webm
 */
import http from "node:http";
import { readFile, mkdir, stat, rename, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const [app, distArg, outArg] = process.argv.slice(2);
if (!app || !distArg || !outArg) { console.error("usage: record-app.mjs <app> <distDir> <outFile>"); process.exit(2); }
const distDir = path.resolve(distArg);
const outFile = path.resolve(outArg);

const PHONE = { width: 414, height: 896 };
const DESK = { width: 1366, height: 900 };

// ids injected via env so routes show real data
const RES_TRACK = process.env.RES_TRACK ?? "";   // a reservation with a custody trail
const RES_DELIVERY = process.env.RES_DELIVERY ?? ""; // a delivery leg (driver job)

// Per-app flow. step kinds: { wait } | { scroll } | { goto } | { click } | { type }
const PLANS = {
  website:    { vp: DESK, steps: [{ wait: 2500 }, { scroll: 600 }, { scroll: 1300 }, { scroll: 2100 }, { scroll: 3000 }, { scroll: 3900 }, { scroll: 0 }, { wait: 800 }] },
  toolkit:    { vp: DESK, steps: [{ wait: 2200 }, { scroll: 500 }, { scroll: 1200 }, { scroll: 2000 }, { scroll: 0 }, { wait: 600 }] },
  internalops:{ vp: DESK, steps: [{ wait: 2200 }, { scroll: 500 }, { scroll: 1200 }, { scroll: 0 }, { wait: 600 }] },
  admin:      { vp: DESK, steps: [
    { wait: 2500 }, { click: "Continue as demo admin", wait: 3500 },
    { goto: "/nodes", wait: 3000 }, { goto: "/catalogue", wait: 3000, scroll: 400 }, { scroll: 0 },
    { goto: "/custody", wait: 3000 }, { goto: "/protection", wait: 3000 }, { goto: "/deployment", wait: 3500, scroll: 400 }, { scroll: 0, wait: 800 },
  ] },
  customer:   { vp: PHONE, steps: [
    { wait: 2500 }, { goto: "/home", wait: 5500 }, { goto: "/kit", wait: 3500, scroll: 450 }, { scroll: 950 }, { scroll: 0, wait: 700 },
    { goto: `/track/${RES_TRACK}`, wait: 4000, scroll: 500 }, { scroll: 1000 }, { scroll: 0 }, { goto: "/bookings", wait: 2500 },
  ] },
  partner:    { vp: PHONE, steps: [{ wait: 2500 }, { goto: "/queue", wait: 3000 }, { goto: "/station", wait: 4000, scroll: 450 }, { scroll: 0, wait: 700 }, { goto: "/earnings", wait: 2200 }] },
  servicer:   { vp: PHONE, steps: [{ wait: 2500 }, { goto: "/queue", wait: 3000 }, { goto: "/qc", wait: 4000, scroll: 350 }, { scroll: 0, wait: 700 }, { goto: "/earnings", wait: 2200 }] },
  driver:     { vp: PHONE, steps: [{ wait: 2500 }, { goto: "/queue", wait: 3000 }, { goto: `/job/${RES_DELIVERY}`, wait: 4000, scroll: 500 }, { scroll: 1050 }, { scroll: 0, wait: 700 }, { goto: "/earnings", wait: 2200 }] },
};

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".ttf": "font/ttf", ".woff": "font/woff", ".woff2": "font/woff2", ".map": "application/json" };

function serve(rootDir) {
  return http.createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent((req.url ?? "/").split("?")[0]);
      let filePath = path.join(rootDir, urlPath);
      let info = await stat(filePath).catch(() => null);
      if (info?.isDirectory()) { filePath = path.join(filePath, "index.html"); info = await stat(filePath).catch(() => null); }
      if (!info) { filePath = path.join(rootDir, "index.html"); info = await stat(filePath).catch(() => null); } // SPA fallback
      if (!info) { res.writeHead(404); res.end("not found"); return; }
      const body = await readFile(filePath);
      res.writeHead(200, { "Content-Type": MIME[path.extname(filePath)] ?? "application/octet-stream" });
      res.end(body);
    } catch { res.writeHead(500); res.end("err"); }
  });
}

const plan = PLANS[app] ?? PLANS.website;
// distArg may be an already-running URL (e.g. `next start`) instead of a static dir.
const useUrl = /^https?:\/\//.test(distArg);
const server = useUrl ? null : serve(distDir);
if (server) await new Promise((r) => server.listen(0, r));
const base = useUrl ? distArg.replace(/\/$/, "") : `http://127.0.0.1:${server.address().port}`;
const tmpDir = await mkdir(path.join(os.tmpdir(), `rec-${app}-${Date.now()}`), { recursive: true }).then((d) => d ?? path.join(os.tmpdir(), `rec-${app}-${Date.now()}`));
const videoDir = path.join(os.tmpdir(), `rec-${app}-${Date.now()}`);
await mkdir(videoDir, { recursive: true });

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: plan.vp, recordVideo: { dir: videoDir, size: plan.vp } });
const page = await context.newPage();
page.on("pageerror", () => {});

try {
  await page.goto(base, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  for (const s of plan.steps) {
    if (s.goto) await page.goto(`${base}${s.goto}`, { waitUntil: "networkidle", timeout: 30000 }).catch(() => {});
    if (s.click) await page.getByText(s.click, { exact: false }).first().click({ timeout: 4000 }).catch(() => {});
    if (s.type) await page.keyboard.type(s.type).catch(() => {});
    if (typeof s.scroll === "number") await page.evaluate((y) => window.scrollTo({ top: y, behavior: "smooth" }), s.scroll).catch(() => {});
    await page.waitForTimeout(s.wait ?? 1400);
  }
  await page.screenshot({ path: outFile.replace(/\.webm$/, ".png") }).catch(() => {});
} finally {
  await context.close(); // finalizes the video
  await browser.close();
  if (server) server.close();
}

const vid = await page.video()?.path();
await mkdir(path.dirname(outFile), { recursive: true });
if (vid) { await rename(vid, outFile).catch(async () => { await readFile(vid).then((b) => import("node:fs/promises").then((fs) => fs.writeFile(outFile, b))); }); }
await rm(videoDir, { recursive: true, force: true }).catch(() => {});
const sz = await stat(outFile).then((s) => s.size).catch(() => 0);
console.log(`RECORDED ${app} -> ${outFile} (${(sz / 1024 / 1024).toFixed(2)} MB)`);
process.exit(sz > 0 ? 0 : 1);
