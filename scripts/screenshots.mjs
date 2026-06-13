#!/usr/bin/env node
/**
 * Capture UI screenshots of the exported Expo web build (E9 release workflow).
 *
 * Usage:
 *   node scripts/screenshots.mjs <distDir> <outDir> [route:name ...]
 *
 * Serves the static SPA (with index.html fallback for client routes) and shoots
 * each route at a phone viewport into <outDir>/<name>.png.
 */
import http from "node:http";
import { readFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const distDir = path.resolve(process.argv[2] ?? "apps/customer/dist");
const outDir = path.resolve(process.argv[3] ?? "docs/screenshots");
const routeArgs = process.argv.slice(4);

const DEFAULT_ROUTES = [["/", "01-home"]];
const routes =
  routeArgs.length > 0
    ? routeArgs.map((a) => {
        const i = a.indexOf(":");
        return i === -1 ? [a, a.replace(/\W+/g, "-")] : [a.slice(0, i), a.slice(i + 1)];
      })
    : DEFAULT_ROUTES;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".map": "application/json; charset=utf-8",
};

async function serveStatic(root) {
  const server = http.createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent((req.url ?? "/").split("?")[0]);
      let filePath = path.join(root, urlPath);
      let info = await stat(filePath).catch(() => null);
      if (info?.isDirectory()) {
        filePath = path.join(filePath, "index.html");
        info = await stat(filePath).catch(() => null);
      }
      // SPA fallback: unknown route (no file extension) → index.html.
      if (!info && !path.extname(urlPath)) {
        filePath = path.join(root, "index.html");
        info = await stat(filePath).catch(() => null);
      }
      if (!info) {
        res.writeHead(404);
        res.end("not found");
        return;
      }
      const body = await readFile(filePath);
      res.writeHead(200, { "content-type": MIME[path.extname(filePath)] ?? "application/octet-stream" });
      res.end(body);
    } catch (err) {
      res.writeHead(500);
      res.end(String(err));
    }
  });
  await new Promise((r) => server.listen(0, r));
  return server;
}

async function main() {
  await mkdir(outDir, { recursive: true });
  const server = await serveStatic(distDir);
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  console.log(`Serving ${distDir} at ${base}`);

  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.warn("  pageerror:", e.message));

  for (const [route, name] of routes) {
    const url = `${base}${route}`;
    console.log(`→ ${url}  →  ${name}.png`);
    await page.goto(url, { waitUntil: "networkidle", timeout: 60000 }).catch((e) =>
      console.warn("  nav warn:", e.message),
    );
    // Allow Convex subscriptions + web fonts + map tiles to settle.
    await page.waitForTimeout(2500);
    await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  }

  await browser.close();
  server.close();
  console.log(`Done → ${outDir}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
