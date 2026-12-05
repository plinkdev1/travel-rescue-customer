// The desktop sandbox — every prototype app, offline, on its own backend with sample data.
//
// On start it copies the seeded sandbox data into the user's app-data folder (first run, or
// after "Reset sample data"), starts the bundled backend program on 127.0.0.1:47210, serves
// each app's static build on its own port, and shows a launcher. Closing the launcher stops
// everything. Nothing leaves the computer.
const { app, BrowserWindow, ipcMain, shell } = require("electron");
const { spawn } = require("child_process");
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = __dirname;
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, "sandbox.json"), "utf8"));
const BACKEND_PORT = CFG.backendPort ?? 47210, SITE_PORT = BACKEND_PORT + 1;
const BASE = CFG.appPortBase ?? 47301;
const BRAND = CFG.brand ?? { name: "Travel Rescue" };
const APPS = [
  { id: "customer", name: "Traveller app", port: BASE + 0, phone: true, blurb: "Find a kit, book, follow it, return it." },
  { id: "partner", name: "Rescue point", port: BASE + 1, phone: true, blurb: "Hand over with a seal check, take returns, walk-ins." },
  { id: "driver", name: "Courier", port: BASE + 2, phone: true, blurb: "Delivery and return legs, pay per leg." },
  { id: "servicer", name: "Servicer", port: BASE + 3, phone: true, blurb: "Inspect, clean, reseal, restock." },
  { id: "admin", name: "Admin & brand console", port: BASE + 4, phone: false, blurb: "Reservations, money, partners, brands, roles." },
  { id: "website", name: "Website", port: BASE + 5, phone: false, blurb: "The storefront, four kit tiers." },
  { id: "ops", name: "Operations console", port: BASE + 6, phone: false, blurb: "Operator health, settlements, incidents." },
  { id: "toolkit", name: "Operator toolkit", port: BASE + 7, phone: false, blurb: "Revenue planner, data, handbook, theme." },
];

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".webp": "image/webp", ".ico": "image/x-icon", ".ttf": "font/ttf", ".woff": "font/woff", ".woff2": "font/woff2", ".txt": "text/plain", ".map": "application/json" };

function serve(dir, port) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent((req.url || "/").split("?")[0]);
      let file = path.join(dir, p);
      if (!file.startsWith(dir)) { res.writeHead(403); return res.end(); }
      try {
        if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
        if (!fs.existsSync(file)) {
          const html = path.join(dir, p.replace(/\/$/, "") + ".html");
          file = fs.existsSync(html) ? html : path.join(dir, "index.html");
        }
        res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream" });
        fs.createReadStream(file).pipe(res);
      } catch (e) { res.writeHead(500); res.end(String(e)); }
    });
    server.on("error", (e) => { console.error(`port ${port}: ${e.code}`); resolve(null); });
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

// Each edition keeps its own data, keyed by its backend instance — never shared.
const dataDir = () => path.join(app.getPath("userData"), `sandbox-data-${CFG.instanceName}`);
function freshData() {
  fs.rmSync(dataDir(), { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, "data"), dataDir(), { recursive: true });
}

let backend = null;
function startBackend() {
  if (!fs.existsSync(path.join(dataDir(), "convex_local_backend.sqlite3"))) freshData();
  const bin = path.join(ROOT, "backend", process.platform === "win32" ? "convex-local-backend.exe" : "convex-local-backend");
  if (process.platform !== "win32") { try { fs.chmodSync(bin, 0o755); } catch {} }
  backend = spawn(bin, [
    "--port", String(BACKEND_PORT), "--site-proxy-port", String(SITE_PORT),
    "--instance-name", CFG.instanceName, "--instance-secret", CFG.instanceSecret,
    "--local-storage", path.join(dataDir(), "convex_local_storage"), "--disable-beacon",
    path.join(dataDir(), "convex_local_backend.sqlite3"),
  ], { stdio: "ignore", windowsHide: true });
  backend.on("exit", (code) => { backend = null; send("backend", { up: false, code }); });
}
function stopBackend() { if (backend) { backend.kill(); backend = null; } }

async function waitForBackend(ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const ok = await new Promise((r) => http.get(`http://127.0.0.1:${BACKEND_PORT}/version`, (res) => { res.resume(); r(res.statusCode === 200); }).on("error", () => r(false)));
    if (ok) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === "IPv4" && !a.internal) return a.address;
  return null;
}

let launcher = null;
let status = { up: false, starting: true };
const send = (ch, data) => launcher && !launcher.isDestroyed() && launcher.webContents.send(ch, data);

function openApp(id) {
  const a = APPS.find((x) => x.id === id);
  if (!a) return;
  const w = new BrowserWindow({
    width: a.phone ? 410 : 1360, height: a.phone ? 860 : 880, title: `${BRAND.name} — ${a.name}`,
    backgroundColor: BRAND.paper ?? "#F1F0EC", autoHideMenuBar: true,
    webPreferences: { partition: `persist:${a.id}` },
  });
  w.loadURL(`http://127.0.0.1:${a.port}/`);
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://127.0.0.1:")) return { action: "allow" };
    shell.openExternal(url); return { action: "deny" };
  });
}

// One sandbox at a time: a second launch focuses the first.
if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => { if (launcher) { if (launcher.isMinimized()) launcher.restore(); launcher.focus(); } });

app.whenReady().then(async () => {
  ipcMain.handle("apps", () => APPS);
  ipcMain.handle("brand", () => BRAND);
  ipcMain.on("open", (_e, id) => openApp(id));
  ipcMain.handle("status", () => status);
  ipcMain.handle("reset", async () => {
    stopBackend(); await new Promise((r) => setTimeout(r, 800)); freshData(); startBackend();
    const ok = await waitForBackend(); status = { up: ok, lan: lanAddress(), port: BACKEND_PORT }; send("backend", status); return ok;
  });
  launcher = new BrowserWindow({
    width: 1120, height: 760, title: `${BRAND.name} Sandbox`, backgroundColor: BRAND.paper ?? "#F1F0EC", autoHideMenuBar: true,
    webPreferences: { preload: path.join(ROOT, "launcher", "preload.js") },
  });
  launcher.loadFile(path.join(ROOT, "launcher", "index.html"));
  const busy = [];
  for (const a of APPS) if (!(await serve(path.join(ROOT, "apps", a.id), a.port))) busy.push(a.port);
  if (busy.length) send("backend", { up: false, error: `Another program is using port ${busy.join(", ")}. Close it and start the sandbox again.` });
  startBackend();
  const up = await waitForBackend();
  status = { up, lan: lanAddress(), port: BACKEND_PORT };
  send("backend", status);
  launcher.on("closed", () => app.quit());
});

app.on("window-all-closed", () => app.quit());
app.on("before-quit", stopBackend);
