/**
 * The admin console, in a real browser against a real local backend. The console
 * itself is the travel-rescue-admin repository, built and served on
 * http://localhost:3000 (`next build && next start`; see README.md here).
 *
 * In order: every page sends a signed-out visitor to sign-in; a new account has
 * no access; an owner invited from the command line accepts and gets the whole
 * console; the owner invites a teammate; a refund asks before it acts; the demo
 * brand partner sees only their own pages and is told when a page is not theirs.
 */
const { open, convexRun, linkFor } = require("./lib.cjs");

const APP = process.env.E2E_ADMIN_URL ?? "http://localhost:3000";

(async () => {
  convexRun("seed:run", { confirm: "ERASE_EVERYTHING" });
  const session = await open({ name: "admin", url: APP, viewport: { width: 1440, height: 900 } });
  const { page, check, text, go, shot, sees, finish } = session;
  let t;
  const signOut = async () => {
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.waitForURL(/\/signin/, { timeout: 15000 });
  };

  // ---- 1. Signed out: every page goes to sign-in
  for (const route of ["/", "/reservations", "/users", "/integrations", "/account"]) {
    await go(route);
    await page.waitForURL(/\/signin/, { timeout: 15000 }).catch(() => undefined);
    check(`${route} sends a signed-out visitor to sign-in`, /\/signin/.test(page.url()));
  }
  await page.getByRole("button", { name: "Try the demo as an administrator" }).waitFor({ timeout: 15000 });
  t = await text();
  check("sign-in offers password, e-mailed link and both demo roles", /Sign in to the console/.test(t) && /E-mail me a sign-in link instead/.test(t) && /as a brand partner/.test(t));
  await shot("01-sign-in");

  // ---- 2. A new account has no access until it is invited
  const email = `owner.${Date.now()}@example.com`;
  await page.getByRole("tab", { name: "Create account" }).click();
  await page.getByLabel("E-mail address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("a long owner passphrase 7");
  await page.getByRole("button", { name: "Create account" }).click();
  check("sign-up says to check the inbox", await sees("Check your inbox"));
  const verify = linkFor(email);
  check("the confirmation link comes back to the console", verify.link.startsWith(APP + "/auth/verify?code="), verify.link.slice(0, 50));
  await page.goto(verify.link, { waitUntil: "networkidle" });
  check("the new account has no access yet", await sees("No access to the console yet", 20000));
  await shot("02-no-access");
  convexRun("bootstrap:inviteOwner", { email, name: "Olga Owner" });
  check("the owner invitation appears without reloading", await sees("invited you as an owner", 15000));
  await page.getByRole("button", { name: "Accept" }).click();
  // Accepting lands on the page they last tried to open (here, /account); the overview is one click away.
  await sees("Your account", 20000);
  await go("/");
  check("accepting opens the whole console", (await sees("Live snapshot", 20000)) && (await page.getByRole("link", { name: "Integrations" }).count()) === 1);
  await shot("03-overview");

  // ---- 3. The owner invites a teammate
  await go("/users");
  await page.getByLabel("E-mail address").fill(`agent.${Date.now()}@example.com`);
  await page.getByRole("checkbox", { name: /^agent/ }).check();
  await page.getByRole("button", { name: "Send invitation" }).click();
  check("an invitation is sent and listed", (await sees(/Invitation sent to/, 10000)) && (await sees("Waiting invitations · 1", 8000)));
  await shot("04-users");

  // ---- 4. Money actions ask first
  await go("/reservations");
  await page.locator("tbody tr").first().click();
  await page.getByRole("button", { name: "Refund" }).click();
  check("a refund asks for confirmation before acting", await sees("Refund this booking?", 8000));
  await shot("05-refund-confirm");
  await page.getByRole("button", { name: "Cancel" }).click();

  // ---- 5. Account page
  await go("/account");
  t = await text();
  check("the account page shows password, e-mail and devices", /Change password/.test(t) && /Signed-in devices/.test(t) && t.includes(email));
  await signOut();

  // ---- 6. A brand partner sees only their own pages
  await page.getByRole("button", { name: "Try the demo as a brand partner" }).click();
  check("a brand partner starts on their brand portal", await sees(/Brand portal/, 20000));
  const links = await page.getByRole("navigation").getByRole("link").allInnerTexts();
  check("their navigation offers only their pages", links.length === 1 && /Brand portal/.test(links[0]), links.join(", "));
  await go("/integrations");
  check("a page outside their role says so instead of failing", (await sees("This page isn't part of your role", 10000)) && !/Secret key/.test(await text()));
  await shot("06-not-your-role");
  await signOut();

  await finish();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
