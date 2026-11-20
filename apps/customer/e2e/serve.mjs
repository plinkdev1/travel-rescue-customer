#!/usr/bin/env node
/**
 * Tiny static server for a web export (by default the customer's,
 * `apps/customer/dist`) with SPA fallback. Used as Playwright's `webServer` for
 * e2e — see `playwright.config.ts` — and by hand for the live journeys.
 *
 * The shell boots with NO backend (onboarding renders a brand splash while the
 * content queries are pending); data-driven specs additionally need a seeded
 * Convex deployment the export points at (default http://127.0.0.1:3210).
 */
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
// E2E_DIR serves another export instead (a satellite app's, for the journeys in /e2e/live).
const distDir = path.resolve(process.env.E2E_DIR ?? path.join(dir, "../dist"));
const PORT = Number(process.env.E2E_PORT ?? 4310);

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
};

const server = http.createServer(async (req, res) => {
  try {
    const urlPath = decodeURIComponent((req.url ?? "/").split("?")[0]);
    let filePath = path.join(distDir, urlPath);
    let info = await stat(filePath).catch(() => null);
    if (info?.isDirectory()) {
      filePath = path.join(filePath, "index.html");
      info = await stat(filePath).catch(() => null);
    }
    // SPA fallback: extensionless route → index.html (Expo Router client routing).
    if (!info && !path.extname(urlPath)) {
      filePath = path.join(distDir, "index.html");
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

server.listen(PORT, "127.0.0.1", () => {
  // eslint-disable-next-line no-console
  console.log(`e2e static server → http://127.0.0.1:${PORT}  (dist: ${distDir})`);
});
