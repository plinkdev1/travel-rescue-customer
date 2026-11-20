/**
 * The traveller's whole journey, in a real browser, against a real local backend.
 *
 * It starts from freshly seeded demo data and checks, in order: browsing and a
 * price quote while signed out; that reserving asks for sign-in and keeps the
 * selection; creating an account through the e-mailed link; personal details;
 * sign-in & security; booking at a spot with a discount code; a delivery to a
 * saved address; sign-out; password sign-in returning to where the person was
 * going; sign out everywhere; the e-mailed sign-in link; a password reset; and
 * the shared demo account.
 *
 * It needs three things running, and is not part of `pnpm test:e2e` for that reason:
 *
 *   1. the local backend with development settings
 *        pnpm --filter @rebound/backend dev          (terminal 1)
 *        pnpm --filter @rebound/backend dev:env      (once: demo sign-in on, e-mail captured)
 *   2. the web export, built against it and served on http://localhost:8081
 *      (the address e-mailed links point at by default)
 *        EXPO_PUBLIC_CONVEX_URL=http://127.0.0.1:3210 pnpm --filter @rebound/customer export:web
 *        E2E_PORT=8081 node apps/customer/e2e/serve.mjs                    (terminal 2)
 *   3. this script
 *        node apps/customer/e2e/live/journey.cjs
 *      Set E2E_CHROMIUM_PATH if Playwright's own browser download is not installed.
 *
 * WARNING: it re-seeds the backend it talks to, erasing what is there. It refuses
 * to run against anything but a local deployment.
 */
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const APP = process.env.E2E_APP_URL ?? "http://localhost:8081";
const BACKEND_DIR = path.join(__dirname, "../../../../packages/backend");
const SHOTS = process.env.E2E_SHOTS_DIR ?? path.join(__dirname, "screenshots");
const deployment = (fs.existsSync(path.join(BACKEND_DIR, ".env.local")) ? fs.readFileSync(path.join(BACKEND_DIR, ".env.local"), "utf8") : "").match(/^CONVEX_DEPLOYMENT=([^\s#]+)/m)?.[1] ?? "";
if (!/^(anonymous|local):/.test(deployment)) {
  console.error("This journey re-seeds the backend, so it only runs against a local deployment. packages/backend/.env.local points elsewhere.");
  process.exit(2);
}
fs.mkdirSync(SHOTS, { recursive: true });

const convexRun = (fn, args = {}) => {
  const out = execFileSync("npx", ["convex", "run", fn, JSON.stringify(args)], { cwd: BACKEND_DIR, encoding: "utf8" });
  const start = out.search(/[\[{]/);
  return JSON.parse(out.slice(start));
};
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`); };
const linkFor = (email) => {
  const mails = convexRun("email:outbox", {});
  const mail = mails.find((m) => m.to.includes(email));
  if (!mail) throw new Error("no e-mail captured for " + email);
  const link = (mail.text ?? "").match(/https?:\/\/[^\s<>"']+/)[0];
  return { subject: mail.subject, link };
};

(async () => {
  // Start from the seeded demo data every time (this is the local test deployment only).
  convexRun("seed:run", { confirm: "ERASE_EVERYTHING" });
  const browser = await chromium.launch({ executablePath: process.env.E2E_CHROMIUM_PATH || undefined, args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/favicon|tile\.openstreetmap|Failed to load resource/.test(m.text())) errors.push("console: " + m.text().slice(0, 300)); });
  const shot = (name) => page.screenshot({ path: path.join(SHOTS, name + ".png") });
  const text = async () => (await page.locator("body").innerText()).replace(/\s+/g, " ");
  const go = async (p) => { await page.goto(APP + p, { waitUntil: "networkidle" }); await page.waitForTimeout(700); };

  // Skip first-run onboarding.
  await page.goto(APP + "/", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.setItem("rebound-customer", JSON.stringify({ state: { onboardingComplete: true, returnTo: null, mapsProvider: "google", locale: "en", draft: { quantity: 1, waiver: false, fulfillmentMode: "spot_pickup" } }, version: 2 })));

  // ---- 1. Signed out: browsing works, personal screens ask for sign-in
  await go("/home");
  check("home loads signed out", /spots in|Where do you need a kit/i.test(await text()));
  await go("/bookings");
  check("bookings asks to sign in", /Sign in to continue/.test(await text()));
  await shot("01-bookings-signed-out");
  await go("/profile");
  check("profile asks to sign in, settings still offered", /Sign in to continue/.test(await text()) && /Language/.test(await text()));
  await go("/notifications");
  check("inbox asks to sign in", /Sign in to continue/.test(await text()));

  // ---- 1b. Signed out, the funnel quotes a price; reserving asks to sign in and keeps the selection
  const regions0 = convexRun("regions:list", {});
  const spots0 = convexRun("spots:nearby", { regionId: regions0[0]._id });
  await go(`/book?spotId=${spots0[0]._id}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForTimeout(600);
  await page.getByText(/\/ day · deposit/).nth(1).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForTimeout(1500);
  const quoted = (await text()).match(/Total due now\s*(€[\d.,]+)/);
  check("a signed-out visitor gets a real quote", quoted !== null, quoted ? quoted[1] : "");
  check("reserving asks them to sign in", (await page.getByRole("button", { name: "Sign in", exact: true }).count()) === 1 && /your selection is kept/.test(await text()));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(/\/signin/);

  // ---- 2. Sign-in screen
  await page.getByRole("button", { name: "Try the demo" }).waitFor({ timeout: 10000 });
  let t = await text();
  check("sign-in screen offers password, link and demo; no Google/Apple without credentials", /Welcome back/.test(t) && /E-mail me a sign-in link instead/.test(t) && /Try the demo/.test(t) && !/Continue with Google/.test(t) && !/Continue with Apple/.test(t));
  await shot("02-signin");
  await page.getByLabel("E-mail address").fill("nobody-" + Date.now() + "@example.com");
  await page.getByLabel("Password").fill("some password 12345");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForTimeout(1200);
  check("unknown address gets a plain sentence", /no account with that address/i.test(await text()));

  // ---- 3. Create an account: weak password refused, then the e-mailed link
  const email = `e2e.${Date.now()}@example.com`;
  const password = "correct horse battery 42";
  await page.getByRole("tab", { name: "Create account" }).click();
  await page.getByLabel("E-mail address").fill(email);
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForTimeout(1200);
  check("weak password refused with a reason", /at least 10 characters/i.test(await text()));
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByText("Check your inbox").waitFor({ timeout: 15000 });
  check("sign-up says to check the inbox", (await text()).includes(email));
  await shot("03-check-inbox");
  const verify = linkFor(email);
  check("verification e-mail is branded and links to this app", /Travel Rescue/.test(verify.subject) && verify.link.startsWith(APP + "/auth/verify?code="), verify.subject);
  await page.goto(verify.link, { waitUntil: "networkidle" });
  await page.waitForURL(/\/book/, { timeout: 20000 });
  await page.waitForTimeout(2000);
  t = await text();
  const kept = t.match(/Total due now\s*(€[\d.,]+)/);
  check("opening the link signs the person in and returns them to their booking, selection intact", kept !== null && quoted !== null && kept[1] === quoted[1] && (await page.getByRole("button", { name: "Reserve" }).count()) === 1, kept ? kept[1] : t.slice(0, 120));
  await go("/profile");
  t = await text();
  check("profile shows the new account", t.includes(email) && /Sign out/.test(t) && /Personal details/.test(t));
  await shot("04-profile-signed-in");
  // The link cannot be used twice.
  const second = await context.newPage();
  await second.goto(verify.link, { waitUntil: "networkidle" });
  await second.waitForTimeout(2500);
  check("a used link is refused", /didn't work|expired or was already used/i.test((await second.locator("body").innerText())));
  await second.close();

  // ---- 4. Personal details and security
  await go("/account");
  await page.getByLabel("Name").fill("Edu Tester");
  await page.getByLabel("Phone number").fill("+351 912 345 678");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByText("Saved.").waitFor({ timeout: 10000 });
  check("personal details save", true);
  await go("/security");
  t = await text();
  check("security shows e-mail, password change, devices and privacy", t.includes(email) && /Change password/.test(t) && /This device/.test(t) && /Download my data/.test(t) && /Delete my account/.test(t));
  await shot("05-security");

  // ---- 5. Book a kit at a spot
  const regions = convexRun("regions:list", {});
  const spots = convexRun("spots:nearby", { regionId: regions[0]._id });
  await go(`/book?spotId=${spots[0]._id}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForTimeout(600);
  await page.getByText(/\/ day · deposit/).first().click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForTimeout(1500);
  t = await text();
  check("review shows a total and the discount box", /Total due now/.test(t) && /Discount code/.test(t));
  await page.getByLabel("Discount code").fill("NOTACODE");
  await page.getByRole("button", { name: "Apply" }).click();
  await page.waitForTimeout(1200);
  check("a wrong discount code is refused in words", /isn't valid/.test(await text()));
  await page.getByLabel("Discount code").fill("TRAVEL10");
  await page.getByRole("button", { name: "Apply" }).click();
  await page.getByText("Applied to this booking.").waitFor({ timeout: 10000 });
  check("a valid discount code is claimed and applied", /Discount/.test(await text()));
  await shot("06-review");
  await page.getByRole("button", { name: "Reserve" }).click();
  await page.getByText("Reserved!").waitFor({ timeout: 15000 });
  check("booking succeeds", true);
  await page.getByRole("button", { name: "View bookings" }).click();
  await page.waitForTimeout(1500);
  t = await text();
  check("the booking is listed", /Confirmed/.test(t) && /Cancel booking/.test(t));
  await shot("07-bookings");

  // ---- 6. Delivery needs an address
  await go("/book?mode=delivery");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForTimeout(600);
  await page.getByText(/\/ day · deposit/).first().click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForTimeout(1500);
  check("delivery asks where to", /Deliver to/.test(await text()));
  await page.getByLabel("Address", { exact: true }).fill("Rua Augusta 100, 1100-053 Lisboa");
  await page.getByRole("button", { name: "Save address" }).click();
  await page.waitForTimeout(2000);
  t = await text();
  check("the saved address is selectable and served", /Rua Augusta 100/.test(t) && /Lisbon/.test(t));
  await shot("08-delivery-address");
  await page.getByRole("button", { name: "Book a delivery" }).click();
  await page.getByText("Reserved!").waitFor({ timeout: 15000 });
  check("a delivery is booked to the saved address", true);

  // ---- 7. Sign out, then back in with the password
  await go("/profile");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByText("Sign in to continue").waitFor({ timeout: 10000 });
  check("sign out returns the profile to its signed-out state", true);
  await go("/bookings");
  check("after sign-out the bookings are no longer shown", /Sign in to continue/.test(await text()));
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/signin/);
  await page.getByLabel("E-mail address").fill(email);
  await page.getByLabel("Password").fill("definitely wrong 123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForTimeout(1200);
  check("wrong password refused", /don't match/.test(await text()));
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/bookings/, { timeout: 15000 });
  await page.waitForTimeout(1200);
  check("sign-in returns to where the person was going (bookings) and shows their bookings", /Confirmed/.test(await text()));

  // ---- 8. Sign out everywhere, then the e-mailed sign-in link
  await go("/security");
  await page.getByRole("button", { name: "Sign out everywhere" }).click();
  await page.getByText("Sign in to continue").waitFor({ timeout: 10000 });
  check("sign out everywhere ends this session too", true);
  await go("/signin");
  await page.getByText("E-mail me a sign-in link instead").click();
  await page.getByLabel("E-mail address").fill(email);
  await page.getByRole("button", { name: "Send me a sign-in link" }).click();
  await page.getByText("Check your inbox").waitFor({ timeout: 15000 });
  const link = linkFor(email);
  await page.goto(link.link, { waitUntil: "networkidle" });
  await page.waitForURL(/\/home/, { timeout: 20000 });
  check("the e-mailed link signs in", link.link.startsWith(APP + "/auth/link?code="));

  // ---- 9. Forgotten password
  await go("/profile");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByText("Sign in to continue").waitFor({ timeout: 10000 });
  await go("/auth/forgot");
  await page.getByLabel("E-mail address").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await page.getByText("Check your inbox").waitFor({ timeout: 15000 });
  const reset = linkFor(email);
  await page.goto(reset.link, { waitUntil: "networkidle" });
  await page.getByLabel("New password").waitFor({ timeout: 15000 });
  await page.getByLabel("New password").fill("a brand new password 77");
  await page.getByRole("button", { name: "Save password and sign in" }).click();
  await page.waitForURL(/\/home/, { timeout: 20000 });
  check("a reset link sets a new password and signs in", reset.link.startsWith(APP + "/auth/reset-password?code="));

  // ---- 10. Demo account
  await go("/profile");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByText("Sign in to continue").waitFor({ timeout: 10000 });
  await go("/signin");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await page.waitForURL(/\/home/, { timeout: 15000 });
  await go("/profile");
  t = await text();
  check("the demo opens the shared demo traveller", /Demo/.test(t) && /Sign out/.test(t));
  await go("/bookings");
  check("the demo account has sample bookings", /Track your kit|Rate your trip|Confirmed|Active/.test(await text()));
  await shot("09-demo-bookings");
  await go("/account");
  check("the demo account's details are locked", /shared demo account/.test(await text()));

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (errors.length) console.log("Browser errors:\n  " + [...new Set(errors)].slice(0, 12).join("\n  "));
  process.exit(failed.length === 0 ? 0 : 1);
})().catch((e) => { console.error("ABORTED:", e.message.split("\n")[0]); process.exit(2); });
