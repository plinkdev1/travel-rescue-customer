/**
 * Shared by the live journeys in this folder: a real browser, a real local
 * backend, and the few things every journey needs — re-seeding, reading the
 * e-mails the backend captured, and a list of named checks with a verdict.
 *
 * See README.md here for how to run one.
 */
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const BACKEND_DIR = process.env.E2E_BACKEND_DIR ?? path.join(__dirname, "../../packages/backend");
const BACKEND_URL = process.env.E2E_BACKEND_URL ?? "http://127.0.0.1:3210";

/** These journeys erase and re-seed the backend, so they only ever run against a local one. */
function assertLocalBackend() {
  const envFile = path.join(BACKEND_DIR, ".env.local");
  const deployment = (fs.existsSync(envFile) ? fs.readFileSync(envFile, "utf8") : "").match(/^CONVEX_DEPLOYMENT=([^\s#]+)/m)?.[1] ?? "";
  if (!/^(anonymous|local):/.test(deployment)) {
    console.error("This journey re-seeds the backend, so it only runs against a local deployment. packages/backend/.env.local points elsewhere.");
    process.exit(2);
  }
}

/** Run a backend function from the command line (internal ones included — this is the operator's own machine). */
function convexRun(fn, args = {}) {
  const out = execFileSync("npx", ["convex", "run", fn, JSON.stringify(args)], { cwd: BACKEND_DIR, encoding: "utf8" });
  const start = out.search(/[\[{]/);
  return start === -1 ? null : JSON.parse(out.slice(start));
}

/** Call a public backend function over HTTP, optionally as a signed-in person (their access token). */
async function callBackend(kind, fnPath, args, accessToken) {
  const response = await fetch(`${BACKEND_URL}/api/${kind}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
    body: JSON.stringify({ path: fnPath, args, format: "json" }),
  });
  const body = await response.json();
  if (body.status !== "success") throw new Error(`${fnPath}: ${body.errorMessage ?? JSON.stringify(body)}`);
  return body.value;
}

/** The newest captured e-mail to an address, and the link inside it. */
function linkFor(email) {
  const mail = convexRun("email:outbox", { to: email })[0];
  if (!mail) throw new Error("no e-mail captured for " + email);
  const link = (mail.text ?? "").match(/https?:\/\/[^\s<>"']+/)[0];
  return { subject: mail.subject, link };
}

/**
 * Open the app in a phone-sized browser window.
 * `storageKey` + `preferences` skip the first-run introduction when given.
 */
async function open({ name, url, shotsDir, storageKey, preferences, viewport }) {
  assertLocalBackend();
  const shots = process.env.E2E_SHOTS_DIR ?? shotsDir ?? path.join(__dirname, "screenshots", name);
  fs.mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.E2E_CHROMIUM_PATH || undefined, args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: viewport ?? { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  const watch = (p) => {
    p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
    p.on("console", (m) => {
      if (m.type() === "error" && !/favicon|tile\.openstreetmap|Failed to load resource/.test(m.text())) errors.push("console: " + m.text().slice(0, 300));
    });
  };
  watch(page);

  const results = [];
  const check = (label, ok, detail = "") => {
    results.push({ label, ok });
    console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? "  — " + detail : ""}`);
  };
  const text = async (p = page) => (await p.locator("body").innerText()).replace(/\s+/g, " ");
  const settle = (ms = 700) => page.waitForTimeout(ms);
  const go = async (route) => {
    await page.goto(url + route, { waitUntil: "networkidle" });
    await settle();
  };
  const shot = (file) => page.screenshot({ path: path.join(shots, file + ".png") });
  /**
   * Wait until the page shows `pattern` (a string or RegExp); false if it never does.
   * Only what is actually visible counts: the navigator keeps the screens
   * underneath the current one in the page, hidden.
   */
  const sees = async (pattern, timeout = 15000) => {
    try {
      await page.getByText(pattern).filter({ visible: true }).first().waitFor({ timeout });
      return true;
    } catch {
      return false;
    }
  };
  /** The signed-in person's access token, as the app keeps it in this browser. */
  const accessToken = () =>
    page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => /jwt/i.test(k));
      return key ? localStorage.getItem(key) : null;
    });

  if (storageKey) {
    await page.goto(url + "/", { waitUntil: "domcontentloaded" });
    await page.evaluate(([key, state]) => localStorage.setItem(key, JSON.stringify({ state, version: 2 })), [storageKey, preferences ?? {}]);
  }

  const finish = async () => {
    await browser.close();
    const failed = results.filter((r) => !r.ok);
    console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
    if (errors.length > 0) console.log(`Browser errors (${errors.length}):\n  ` + [...new Set(errors)].slice(0, 12).join("\n  "));
    process.exit(failed.length === 0 && errors.length === 0 ? 0 : 1);
  };

  return { browser, context, page, watch, check, text, settle, go, shot, sees, accessToken, finish, errors };
}

/**
 * The part every provider app has in common, start to finish: the introduction,
 * a sign-in screen that offers the right things, every work screen refusing a
 * signed-out visitor, a brand-new account that has no work here, and an
 * invitation turning that account into a provider. Leaves the new provider
 * signed in on their first screen and returns their address and password.
 *
 *   app      { url, key, demoButtons: [...], routes: [...], role, roleName, homeText }
 */
async function newcomer(session, app) {
  const { page, check, text, go, shot, sees } = session;

  await go("/");
  check("first visit shows the introduction", /\/onboarding/.test(page.url()) && (await page.getByRole("button", { name: /Continue|Get started/ }).count()) === 1);
  await shot("01-introduction");
  await page.getByRole("button", { name: "Skip" }).click();
  await page.waitForURL(/\/signin/, { timeout: 15000 });
  await page.getByRole("button", { name: app.demoButtons[0] }).waitFor({ timeout: 15000 });
  let t = await text();
  check(
    "sign-in offers password, e-mailed link and the demo; no Google/Apple without credentials",
    /Sign in to work/.test(t) && /E-mail me a sign-in link instead/.test(t) && app.demoButtons.every((label) => t.includes(label)) && !/Continue with Google|Continue with Apple/.test(t),
  );
  await shot("02-sign-in");
  for (const route of app.routes) {
    await go(route);
    await page.waitForURL(/\/signin/, { timeout: 15000 }).catch(() => undefined);
    check(`${route} asks for sign-in when signed out`, /\/signin/.test(page.url()));
  }

  await go("/signin");
  await page.getByLabel("E-mail address").fill("nobody-" + Date.now() + "@example.com");
  await page.getByLabel("Password").fill("some password 12345");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  check("an unknown address gets a plain sentence", await sees(/no account with that address/i, 8000));

  const email = `${app.role}.${Date.now()}@example.com`;
  const password = "correct horse battery 42";
  await page.getByRole("tab", { name: "Create account" }).click();
  check("creating an account explains that work comes from an invitation", /comes from an invitation/.test(await text()));
  await page.getByLabel("E-mail address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  check("sign-up says to check the inbox", (await sees("Check your inbox")) && (await text()).includes(email));
  const verify = linkFor(email);
  check(`the confirmation link comes back to the ${app.key} app`, verify.link.startsWith(app.url + "/auth/verify?code="), verify.link.slice(0, 60));
  await page.goto(verify.link, { waitUntil: "networkidle" });
  check("the new account is signed in but has no work in this app", await sees("No work in this app yet", 20000));
  t = await text();
  check("the screen names the account and how access is given", t.includes(email) && /Users & access/.test(t) && /Use a different account/.test(t));
  await shot("03-no-work-yet");
  await go(app.routes[0]);
  check("its address bar cannot reach the work screens either", /No work in this app yet/.test(await text()) && !(await text()).includes(app.homeText));

  // The operator invites the address; accepting gives the account its work, there and then.
  const tenant = await callBackend("query", "tenants:getCurrent", {});
  convexRun("invitations:createFromCommandLine", { email, roles: [app.role], tenantId: tenant._id });
  check("the invitation appears without reloading", await sees("You have an invitation", 15000));
  t = await text();
  check("it says who invites and as what", t.includes(`invited you as ${app.roleName}`), (t.match(/[^.]*invited you as[^.]*\./) ?? [""])[0].trim());
  await shot("04-invitation");
  await page.getByRole("button", { name: "Accept" }).click();
  check("accepting opens the work screens at once", await sees(app.homeText, 20000));
  return { email, password };
}

/** Sign out from the settings screen and wait for the sign-in screen. */
async function signOut(session) {
  const { page, go } = session;
  await go("/settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(/\/signin/, { timeout: 15000 });
  await page.getByRole("button", { name: "Sign in", exact: true }).waitFor({ timeout: 15000 });
}

/** Open one of the shared demo accounts from the sign-in screen. */
async function demo(session, label) {
  const { page, settle } = session;
  await page.getByRole("button", { name: label }).click();
  await page.waitForURL((u) => !/\/signin/.test(u.pathname), { timeout: 20000 });
  await settle(1200);
}

module.exports = { open, convexRun, callBackend, linkFor, newcomer, signOut, demo, BACKEND_URL };
