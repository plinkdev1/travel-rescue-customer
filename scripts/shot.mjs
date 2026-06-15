import http from "node:http";
import { readFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
const [distArg, route, out, mode] = process.argv.slice(2);
const rootDir = path.resolve(distArg);
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".woff": "font/woff", ".woff2": "font/woff2", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".map": "application/json" };
const server = http.createServer(async (req, res) => {
  try { const u = decodeURIComponent((req.url ?? "/").split("?")[0]); let f = path.join(rootDir, u); let i = await stat(f).catch(() => null);
    if (i?.isDirectory()) { f = path.join(f, "index.html"); i = await stat(f).catch(() => null); }
    if (!i) { f = path.join(rootDir, "index.html"); i = await stat(f).catch(() => null); }
    if (!i) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": MIME[path.extname(f)] ?? "application/octet-stream" }); res.end(await readFile(f));
  } catch { res.writeHead(500); res.end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const vp = mode === "phone" ? { width: 414, height: 896 } : { width: 1366, height: 900 };
const b = await chromium.launch({ args: ["--no-sandbox"] });
const pg = await (await b.newContext({ viewport: vp })).newPage();
pg.on("pageerror", () => {});
await pg.goto(`${base}${route}`, { waitUntil: "networkidle", timeout: 45000 }).catch(() => {});
await pg.waitForTimeout(4500);
await mkdir(path.dirname(out), { recursive: true });
await pg.screenshot({ path: out });
await b.close(); server.close();
console.log("SHOT " + out);
