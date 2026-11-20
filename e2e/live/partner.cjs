/**
 * The partner app (agents, hosts, hub staff), in a real browser against a real
 * local backend. Lives in this repository because it needs the backend; the app
 * itself is the travel-rescue-partner repository, built and served on
 * http://localhost:8082 (see README.md here).
 *
 * In order: the introduction; every screen asking for sign-in; a new account
 * that has no work here; an invitation turning that account into an agent; the
 * demo agent's queue, a job taken from offer to hand-over, chat, the sealed
 * handover (a wrong seal number refused, the right one accepted), earnings,
 * inbox and settings; the demo host renting to a walk-in; hub staff sealing a
 * kit and sending it to a hand-over point; and a real provider whose profile
 * the operator approves and who then narrows what they offer.
 */
const { open, convexRun, callBackend, linkFor, newcomer, signOut: leave, demo: openDemo } = require("./lib.cjs");

const APP = process.env.E2E_PARTNER_URL ?? "http://localhost:8082";

(async () => {
  convexRun("seed:run", { confirm: "ERASE_EVERYTHING" });
  const session = await open({ name: "partner", url: APP });
  const { page, check, text, settle, go, shot, sees, accessToken, finish } = session;
  const signOut = () => leave(session);
  const demo = (label) => openDemo(session, label);
  let t;

  // ---- 1–3. Introduction, sign-in, a new account with no work, and the invitation that gives it work
  const { email, password } = await newcomer(session, {
    url: APP,
    key: "partner",
    demoButtons: ["Try the demo as an agent", "Try the demo as a host", "Try the demo as hub staff"],
    routes: ["/queue", "/station", "/earnings", "/settings", "/notifications", "/walkin", "/account", "/security"],
    role: "agent",
    roleName: "an agent",
    homeText: "Your queue",
  });
  await go("/settings");
  t = await text();
  check("settings show the account and that the operator has not set a provider profile yet", t.includes(email) && /no provider profile/.test(t));
  await go("/station");
  check("the station says no node is assigned yet", /No node assigned/.test(await text()));
  await go("/security");
  t = await text();
  check("security offers password change, devices and data controls", /Change password/.test(t) && /Signed-in devices/.test(t) && /Download my data/.test(t) && /This device/.test(t));
  await shot("05-security");
  await go("/account");
  await page.getByLabel("Name").fill("Ana Agent");
  await page.getByLabel("Phone number").fill("+351 912 345 678");
  await page.getByRole("button", { name: "Save" }).click();
  check("personal details save", await sees("Saved.", 8000));
  await signOut();
  check("sign-out returns to the sign-in screen", /\/signin/.test(page.url()));
  await page.getByLabel("E-mail address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  check("signing in with the password lands on the queue", await sees("Your queue", 20000));
  await signOut();

  // ---- 4. The demo agent: queue, an open job taken through to hand-over, chat
  await demo("Try the demo as an agent");
  check("the demo agent lands on the queue", /\/queue/.test(page.url()) && (await sees("Your queue")));
  await settle(1500);
  t = await text();
  check("the queue shows their job and an open delivery, the open one without a name or street", /You/.test(t) && /Open/.test(t) && /Area only/.test(t));
  await shot("06-queue");
  await page.getByText("Area only").first().click();
  await page.waitForURL(/\/job\//, { timeout: 15000 });
  check("an open job shows only its area until accepted", (await sees(/once you accept/)) && !/Demo Traveller|Demo ·/.test(await text()) && (await page.getByText("No messages yet.").count()) === 0);
  await shot("07-open-job");
  await page.getByRole("button", { name: "Accept job" }).click();
  check("accepting dispatches the delivery and reveals who it is for", (await sees("Dispatched", 15000)) && (await sees(/Demo · Delivery/, 8000)));
  await page.getByRole("button", { name: "Mark picked up" }).click();
  check("the next step moves the booking on", await sees("Picked up", 15000));
  check("closing a booking is not offered to someone it pays", (await page.getByRole("button", { name: "Complete", exact: true }).count()) === 0);
  await page.getByLabel("Message the traveller").fill("On my way — five minutes.");
  await page.getByRole("button", { name: "Send" }).click();
  check("a chat message is delivered", await sees("On my way — five minutes.", 10000));
  await page.getByRole("button", { name: "Share my location" }).click();
  check("sharing location is confirmed", await sees("Location shared with the traveller.", 10000));
  await shot("08-job-in-progress");

  // ---- 5. Sealed handover: the number is read off the bag, never shown; a wrong one is refused
  await go("/station");
  check("the station shows the sealed-only rule and the kit to hand over", (await sees("Sealed-only")) && /Never open a sealed kit here/.test(await text()) && /To hand over/.test(await text()));
  check("the seal number on file is not displayed to the person checking it", !/SEED-SEAL-\d/.test(await text()));
  await shot("09-station");
  await page.getByRole("button", { name: "Read seal & hand over" }).click();
  await page.getByLabel("Seal number").fill("WRONG-0000");
  await page.getByRole("button", { name: "Confirm handover" }).click();
  check("a wrong seal number blocks the handover with a reason", await sees(/doesn't match this kit's seal/, 10000));
  await shot("10-seal-refused");
  await page.getByRole("button", { name: "Read seal & hand over" }).click();
  check("the demo account is told what the seal would read, as a stand-in", await sees(/Demo: the seal on this bag would read SEED-SEAL-0/, 8000));
  await page.getByRole("link", { name: "Use it" }).click();
  await page.getByRole("button", { name: "Confirm handover" }).click();
  check("the right number completes the handover", (await sees("Handed over.", 10000)) && (await sees("All clear", 8000)));

  // ---- 6. Earnings, inbox, settings
  await go("/earnings");
  t = await text();
  check("earnings show a total and the person's own rates", /Total earned/.test(t) && /What you earn/.test(t) && /€/.test(t));
  await go("/notifications");
  check("the inbox lists the person's notifications", /New job nearby/.test(await text()));
  await page.getByText("Mark all read").click();
  await settle(1200);
  check("marking all read clears the badge", (await page.getByText("Mark all read").count()) === 0);
  await go("/settings");
  t = await text();
  check("the demo profile is shown but locked", /Your provider profile/.test(t) && /Flexible agent/.test(t) && /shared demo account/.test(t) && (await page.getByRole("button", { name: "Save profile" }).getAttribute("aria-disabled")) === "true");
  await shot("11-settings");
  await page.getByRole("radio", { name: "Portuguese (PT)" }).click();
  check("the language changes at once", await sees("Perfil e definições", 8000));
  await page.getByRole("radio", { name: "English", exact: true }).click();
  await settle(500);
  await signOut();

  // ---- 7. The demo host: straight to the walk-in tool
  await demo("Try the demo as a host");
  check("a host lands on the walk-in tool", /\/walkin/.test(page.url()) && (await sees("Rent to a walk-in")));
  await page.getByLabel("Traveller's name").fill("Sam Lostbag");
  await page.getByRole("button", { name: "Rent & generate code" }).click();
  check("renting gives a pickup code", (await sees("Kit reserved", 15000)) && /WALK-[A-Z0-9]{6}/.test(await text()), ((await text()).match(/WALK-[A-Z0-9]{6}/) ?? [""])[0]);
  await shot("12-walk-in-code");
  await page.getByRole("button", { name: "Rent another" }).click();
  await page.getByRole("button", { name: "Profile & settings" }).click();
  await page.waitForURL(/\/settings/, { timeout: 15000 });
  check("the host reaches settings from the walk-in screen", /Host/.test(await text()) && /Rent to a walk-in/.test(await text()));
  await signOut();

  // ---- 8. Hub staff at the trusted hub: seal a kit, send it to a hand-over point
  await demo("Try the demo as hub staff");
  await go("/station");
  check("hub staff see the trusted hub", (await sees("Trusted hub")) && /assembled, sealed, opened and inspected/.test(await text()));
  check("inspection is left to the servicing team", /inspected by your servicing team/.test(await text()) && (await page.getByRole("button", { name: "Open at QC" }).count()) === 0);
  // Put a kit on the assembly bench (in the product this is queued by the back office).
  const token = await accessToken();
  const node = await callBackend("query", "fulfilment:nodeContext", {}, token);
  const tiers = await callBackend("query", "catalogue:listTiers", {});
  const skus = await callBackend("query", "pricing:skusForTier", { tierId: tiers[0]._id });
  await callBackend("mutation", "fulfilment:enqueueAssembly", { skuId: skus[0]._id, hubNodeId: node.node._id, type: "to_stock" }, token);
  check("a queued kit appears on the bench without reloading", await sees("To assemble & seal", 15000));
  await page.getByRole("button", { name: "Seal kit" }).click();
  await page.getByLabel("Seal number").fill("HUB-SEAL-7731");
  await page.getByRole("button", { name: "Confirm seal" }).click();
  check("sealing records the number", (await sees("Sealed.", 10000)) && (await sees("HUB-SEAL-7731", 8000)));
  await page.getByRole("button", { name: "Send to a point" }).click();
  check("sending asks which hand-over point", await sees("Where is this kit going?", 8000));
  await shot("13-choose-point");
  const firstPoint = page.getByRole("button").filter({ hasText: /Lisbon|Lisboa|Rua|Av\.|Praça|Baixa|Chiado|Alfama/ }).first();
  const pointName = ((await firstPoint.getAttribute("aria-label")) ?? "").trim();
  await firstPoint.click();
  check("the kit is sent to the chosen point", await sees(new RegExp("Sent to " + pointName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), 10000), pointName);
  await signOut();

  // ---- 9. A real provider's profile: approved by the operator, narrowed by the provider,
  //         and never losing their place of work
  // The business owner is invited from the command line and creates their account
  // (accounts are the same in every app, so this app's sign-in will do).
  const ownerEmail = `owner.${Date.now()}@example.com`;
  convexRun("bootstrap:inviteOwner", { email: ownerEmail, name: "Olga Owner" });
  await page.getByRole("tab", { name: "Create account" }).click();
  await page.getByLabel("E-mail address").fill(ownerEmail);
  await page.getByLabel("Password").fill("a long owner passphrase 7");
  await page.getByRole("button", { name: "Create account" }).click();
  await sees("Check your inbox");
  await page.goto(linkFor(ownerEmail).link, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Accept" }).click({ timeout: 20000 });
  check("an owner who accepts their invitation can use this app too", await sees("Your queue", 20000));
  // The owner approves the agent from the back office (the Admin console calls this same function).
  const ownerToken = await accessToken();
  const people = await callBackend("query", "admin:listUsers", {}, ownerToken);
  const agentAccount = people.find((person) => person.email === email);
  const points = await callBackend("query", "nodes:nearby", {});
  const point = points.find((node) => node.trustTier === "sealed_only" && node.roles.includes("dispense_point"));
  await callBackend(
    "mutation",
    "admin:updateProvider",
    { userId: agentAccount._id, profile: { type: "agent", capabilities: ["handover", "intake", "delivery", "dispenser", "receiver"], ratingAvg: 0, ratingCount: 0, status: "active", homeNodeId: point._id } },
    ownerToken,
  );
  await signOut();

  await page.getByLabel("E-mail address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await sees("Your queue", 20000);
  await go("/settings");
  t = await text();
  check("the provider sees the profile the operator approved", /Flexible agent/.test(t) && /Active/.test(t) && /Services you offer/.test(t));
  const service = (name) => page.getByRole("checkbox", { name, exact: true });
  check(
    "approved services can be switched; the others are locked",
    (await service("Delivery").getAttribute("aria-checked")) === "true" && (await service("Pickup").getAttribute("aria-disabled")) === "true" && (await service("Storage").getAttribute("aria-disabled")) === "true",
  );
  await service("Delivery").click();
  await page.getByRole("switch", { name: "Taking jobs" }).click();
  await page.getByRole("button", { name: "Save profile" }).click();
  check("narrowing the services and pausing saves", await sees("Saved.", 10000));
  await shot("14-provider-profile");
  await go("/settings");
  check(
    "the change is still there after reloading",
    (await service("Delivery").getAttribute("aria-checked")) === "false" && (await service("Handover").getAttribute("aria-checked")) === "true" && (await page.getByRole("switch", { name: "Taking jobs" }).getAttribute("aria-checked")) === "false" && /Paused/.test(await text()),
  );
  await go("/station");
  check("saving the profile did not lose their place of work", (await sees(point.name, 10000)) && /Sealed-only/.test(await text()), point.name);
  await signOut();

  await finish();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
