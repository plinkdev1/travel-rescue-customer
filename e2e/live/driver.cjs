/**
 * The driver app, in a real browser against a real local backend. The app itself
 * is the travel-rescue-driver repository, built and served on
 * http://localhost:8084 (see README.md here).
 *
 * In order: the introduction and sign-in; a new account with no work; an
 * invitation turning it into a driver; the demo driver taking an open delivery
 * from offer to delivered and being paid for it once; earnings; settings; sign-out.
 */
const { open, convexRun, newcomer, signOut, demo } = require("./lib.cjs");

const APP = process.env.E2E_DRIVER_URL ?? "http://localhost:8084";

(async () => {
  convexRun("seed:run", { confirm: "ERASE_EVERYTHING" });
  const session = await open({ name: "driver", url: APP });
  const { page, check, text, settle, go, shot, sees, finish } = session;
  let t;

  // ---- 1. Introduction, sign-in, a new account with no work, and the invitation that gives it work
  const { email } = await newcomer(session, {
    url: APP,
    key: "driver",
    demoButtons: ["Try the demo as a driver"],
    routes: ["/queue", "/earnings", "/settings", "/notifications", "/account", "/security"],
    role: "driver",
    roleName: "a driver",
    homeText: "Available legs",
  });
  check("a driver the operator has not approved yet is offered no legs", await sees("No legs right now", 10000));
  await go("/settings");
  t = await text();
  check("settings show the account and that there is no provider profile yet", t.includes(email) && /no provider profile/.test(t));
  await signOut(session);

  // ---- 2. The demo driver: an open delivery, from offer to delivered
  await demo(session, "Try the demo as a driver");
  check("the demo driver lands on the legs on offer", /\/queue/.test(page.url()) && (await sees("Available legs")));
  await settle(1500);
  t = await text();
  check("open legs show only the area they go to", /Deliver to traveller/.test(t) && /Open/.test(t) && /Area only/.test(t) && !/Rua Augusta/.test(t));
  await shot("05-legs");
  await page.getByText("Deliver to traveller").first().click();
  await page.waitForURL(/\/job\//, { timeout: 15000 });
  check("an open leg explains why it pays what it pays, and hides the street until accepted", (await sees("What this leg pays")) && (await sees(/once you accept/)) && !/Rua Augusta/.test(await text()));
  check("it cannot be finished by someone who has not taken it", (await page.getByRole("button", { name: "Mark delivered" }).count()) === 0);
  await shot("06-open-leg");
  await page.getByRole("button", { name: "Accept this leg" }).click();
  check("accepting dispatches it and reveals the address", (await sees("Dispatched", 15000)) && (await sees(/Rua Augusta/, 8000)));
  check("delivering waits for the seal check", (await page.getByRole("button", { name: "Mark delivered" }).getAttribute("aria-disabled")) === "true");
  await page.getByRole("button", { name: "Share my location" }).click();
  check("sharing location is confirmed", await sees("Location shared with the traveller.", 10000));
  await page.getByRole("checkbox", { name: "Seal intact" }).click();
  await page.getByRole("button", { name: "Mark delivered" }).click();
  check("finishing the leg pays it", (await sees("Leg complete", 15000)) && /€\d/.test(await text()), ((await text()).match(/€[\d.,]+ was added/) ?? [""])[0]);
  await shot("07-leg-complete");
  await page.getByRole("button", { name: "Back to legs" }).click();
  await page.waitForURL(/\/queue/, { timeout: 15000 });

  // ---- 3. Earnings and settings
  await go("/earnings");
  t = await text();
  check("earnings count the paid leg and show the driver's own rates", /Total earned/.test(t) && /Legs completed & paid/.test(t) && /What you earn/.test(t) && !/€0\.00\s+1\b/.test(t));
  await shot("08-earnings");
  await go("/settings");
  t = await text();
  check("the demo profile is shown but locked, with the navigation app choice", /Your provider profile/.test(t) && /Driver/.test(t) && /shared demo account/.test(t) && /Navigation app/.test(t) && !/Rent to a walk-in/.test(t));
  await shot("09-settings");
  await signOut(session);
  check("sign-out returns to the sign-in screen", /\/signin/.test(page.url()));

  await finish();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
