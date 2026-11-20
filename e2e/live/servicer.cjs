/**
 * The servicer app, in a real browser against a real local backend. The app
 * itself is the travel-rescue-servicer repository, built and served on
 * http://localhost:8083 (see README.md here).
 *
 * In order: the introduction and sign-in; a new account with no work; an
 * invitation turning it into a servicer; the demo servicer taking a returned
 * kit through inspection to an outcome; quality control at the trusted hub
 * (open a sealed return, pass it); earnings; settings; sign-out.
 */
const { open, convexRun, newcomer, signOut, demo } = require("./lib.cjs");

const APP = process.env.E2E_SERVICER_URL ?? "http://localhost:8083";

(async () => {
  convexRun("seed:run", { confirm: "ERASE_EVERYTHING" });
  const session = await open({ name: "servicer", url: APP });
  const { page, check, text, settle, go, shot, sees, finish } = session;
  let t;

  // ---- 1. Introduction, sign-in, a new account with no work, and the invitation that gives it work
  await newcomer(session, {
    url: APP,
    key: "servicer",
    demoButtons: ["Try the demo as a servicer"],
    routes: ["/queue", "/qc", "/earnings", "/settings", "/notifications", "/account", "/security"],
    role: "servicer",
    roleName: "a servicer",
    homeText: "Service queue",
  });
  await go("/qc");
  check("a servicer without a hub is told so", await sees("No hub assigned", 10000));
  await signOut(session);

  // ---- 2. The demo servicer: a returned kit from inspection to outcome
  await demo(session, "Try the demo as a servicer");
  check("the demo servicer lands on the service queue", /\/queue/.test(page.url()) && (await sees("Service queue")));
  await settle(1500);
  check("the queue shows a kit awaiting service", /Awaiting service/.test(await text()));
  await shot("05-queue");
  await page.getByText("Awaiting service").first().click();
  await page.waitForURL(/\/job\//, { timeout: 15000 });
  await page.getByRole("button", { name: "Start inspection" }).click();
  check("starting the job makes it this servicer's", await sees("In progress", 15000));
  await page.getByRole("checkbox", { name: "Passes quality check" }).click();
  check("a kit that fails the check cannot go back into circulation", (await page.getByRole("radio", { name: "Laundered & re-bagged" }).count()) === 0);
  await page.getByRole("checkbox", { name: "Passes quality check" }).click();
  await page.getByRole("radio", { name: "Laundered & re-bagged" }).click();
  await page.getByLabel("Inspection notes").fill("Washed at 60°C, zip replaced.");
  await shot("06-job");
  await page.getByRole("button", { name: "Complete & pay out" }).click();
  check("completing the job records the outcome and pays the fee", (await sees("Job complete", 15000)) && /Laundered & re-bagged/.test(await text()));
  await page.getByRole("button", { name: "Back to queue" }).click();
  await page.waitForURL(/\/queue/, { timeout: 15000 });

  // ---- 3. Quality control at the trusted hub
  await go("/qc");
  check("the inspector's hub is a trusted QC hub with a sealed return to open", (await sees("Trusted QC hub")) && /To open/.test(await text()));
  check("the return seal number on file is not displayed", !/SEED-RET-\d/.test(await text()));
  await shot("07-qc");
  await page.getByRole("button", { name: "Open at QC" }).click();
  check("opening is recorded and the decision is asked for", (await sees("Opened for inspection.", 10000)) && (await sees("Decision", 8000)));
  await page.getByRole("button", { name: "Pass · release" }).click();
  check("passing releases the deposit", (await sees(/Passed — the deposit is released/, 10000)) && (await sees("All clear", 8000)));

  // ---- 4. Earnings and settings
  await go("/earnings");
  t = await text();
  check("earnings count the serviced job", /Total earned/.test(t) && /Jobs serviced & paid/.test(t));
  await shot("08-earnings");
  await go("/settings");
  t = await text();
  check("settings show what this servicer handles, and no navigation app choice", /What you service/.test(t) && /Laundry/.test(t) && /Repair/.test(t) && !/Navigation app/.test(t) && !/Services you offer/.test(t));
  await shot("09-settings");
  await signOut(session);
  check("sign-out returns to the sign-in screen", /\/signin/.test(page.url()));

  await finish();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
