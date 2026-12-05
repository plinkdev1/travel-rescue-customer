// Writes README.md in every repository of both editions from one source.
//
//   node scripts/readmes/readmes.mjs           write every README
//   node scripts/readmes/readmes.mjs --check   fail if any README differs from what would be written
//
// Each README = shared header (banner, badges, the proof-of-concept note, the idea in a minute)
// + the repo's own body (scripts/readmes/bodies/<repo>.md) + shared footer (the platform map,
// where it stands, ownership). Banners come from banner.cjs. Edit here or in a body, never in
// a README directly.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { REPOS, ROOT, GH, FACTS } = require("./repos.cjs");
const HERE = path.dirname(new URL(import.meta.url).pathname);
const check = process.argv.includes("--check");

const badge = (label, value, color) =>
  `![${label}](https://img.shields.io/badge/${encodeURIComponent(label).replace(/-/g, "--")}-${encodeURIComponent(value).replace(/-/g, "--")}-${color})`;

function version(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, dir, "package.json"), "utf8")).version; } catch { return null; }
}

function header(r) {
  const rebound = r.edition === "rebound";
  const brandName = rebound ? "Rebound" : "Travel Rescue";
  const color = rebound ? "4F46E5" : "FF5A1F";
  const badges = [
    badge("status", "proof of concept", color),
    badge("role", r.kind, "6B6862"),
    r.public ? null : badge("backend tests", FACTS.backendTests.split(" in")[0], "1E8A5F"),
  ].filter(Boolean).join("\n");
  return `<div align="center">

<img src="./docs/brand/readme-banner.jpg" alt="${brandName} — ${r.title}" width="100%" />

# ${brandName} · ${r.eyebrow.split("·")[0].trim()}

**${r.line}**

${badges}

${contents(r)}

</div>

${tryIt(r)}> [!NOTE]
> **This is a proof of concept**, built end to end by one developer to show product and
> engineering range: ${FACTS.apps} apps on one real-time backend, white-label from day one, in
> two brand editions. It is not a launched company. Cities, prices, reviews and brands on
> screen are samples${r.public ? "" : "; payments are simulated"}.

## The idea in one minute

**The problem.** Millions of bags go astray every year, and the traveller standing at an
empty carousel has the same problem every time: nothing to wear tonight, nothing to brush
their teeth with, and a day of shopping ahead of them. The cause varies — the airline lost
it, it was stolen while they looked the other way, it went over the side of a boat — the
moment doesn't.

**The answer.** A sealed, ready-packed ${rebound ? "Rebound" : "rescue"} kit — clothes in their size, new toiletries,
a charger, a bag — waiting at a café, hotel or locker nearby, or delivered, in about twenty
minutes. When the luggage turns up, they reseal the kit and drop it at any point and the
deposit comes back. Or they keep it and pay its full value. Nobody has to decide at the
worst moment of their trip.

**Why it can work.** Brands pay for a place in the kits, tier by tier — a captive,
high-intent customer opening their product at exactly the moment they need it. And the hard
part, a network of lockers and partner shops in every city, already exists: a luggage-storage
network could carry the kits on shelves it already has, for the same travellers.

${storefront(r)}`;
}

/**
 * Downloads, first thing under the banner: the desktop sandbox (every prototype, offline)
 * and this repo's Android test app when its APK is committed in downloads/.
 */
function tryIt(r) {
  if (r.public) return "";
  const rebound = r.edition === "rebound";
  const name = rebound ? "Rebound" : "Travel Rescue";
  const slug = rebound ? "Rebound" : "Travel-Rescue";
  const host = rebound ? "rebound-ecosystem-bundle" : "travel-rescue-customer";
  const dl = (f) => `${GH}/${host}/raw/main/downloads/${f}`;
  const apks = rebound ? [] : [
    ["Traveller app", "travel-rescue-customer", "travel-rescue-traveller.apk"],
    ["Rescue-point app", "travel-rescue-partner", "travel-rescue-partner.apk"],
    ["Courier app", "travel-rescue-driver", "travel-rescue-driver.apk"],
    ["Servicer app", "travel-rescue-servicer", "travel-rescue-servicer.apk"],
  ].filter(([, repo, f]) => fs.existsSync(path.join(ROOT, repo, "downloads", f)));
  const apkLine = apks.length
    ? `> | **Android phone** | ${apks.map(([label, repo, f]) => `[${label}](${GH}/${repo}/raw/main/downloads/${f})`).join(" · ")} |\n`
    : "";
  return `> [!TIP]
> ### Try it — no setup, no account
>
> | On | Download |
> |---|---|
> | **Windows 10/11** | [${name} Sandbox for Windows](${dl(`${slug}-Sandbox-Windows.zip`)}) |
> | **Mac (Apple silicon, M1–M4)** | [${name} Sandbox for Apple silicon](${dl(`${slug}-Sandbox-Mac-Apple-silicon.zip`)}) |
> | **Mac (Intel)** | [${name} Sandbox for Intel Macs](${dl(`${slug}-Sandbox-Mac-Intel.zip`)}) |
${apkLine}>
> <details><summary><b>How to try it</b> (two minutes)</summary>
>
> **On a computer**
> 1. Download the sandbox for your computer and unzip it.
> 2. Open **${name} Sandbox** — on Windows the \`.exe\` inside the folder (if SmartScreen appears: *More info → Run anyway*); on a Mac, right-click the app → *Open* the first time. These test builds aren't code-signed — signing needs paid Apple and Microsoft certificates, which a proof of concept doesn't carry; the software is the same either way.
> 3. A launcher opens with every prototype — the traveller app, the rescue-point, courier and servicer apps, the admin console, the website, the operations console and the operator toolkit — each running on this computer against its own backend with sample data. Nothing leaves the machine.
> 4. Open any app and press **Try the demo** on its sign-in screen. *Reset sample data* in the launcher starts over.
>${apks.length ? `
> **On an Android phone**
> 1. Keep the sandbox running on your computer.
> 2. Download the app to the phone and install it (Android asks to allow installs from that source the first time).
> 3. Put the phone on the same Wi-Fi as the computer.
> 4. On the app's sign-in screen tap **Backend: … · Change** and enter the address the launcher shows.
> 5. Press **Try the demo**.
>` : ""}
> A proof of concept: cities, prices, reviews and brands are samples; payments are simulated.
> </details>

`;
}

/** Anchor links to the sections every README has, in order. */
function contents(r) {
  const items = [["The idea", "the-idea-in-one-minute"]];
  if (r.dir !== "travel-rescue-website") items.push(["The storefront", "the-storefront"]);
  items.push([r.contentsLabel ?? "This repository", "what-this-repository-is"]);
  items.push([r.public ? "The full product" : r.edition === "rebound" ? "The Rebound apps" : "The platform", r.public ? "the-full-product" : r.edition === "rebound" ? "the-rebound-apps" : "the-platform"]);
  if (!r.public) items.push(["Where it stands", "where-it-stands"]);
  items.push(["Ownership", "ownership"]);
  return items.map(([t, a]) => `<a href="#${a}">${t}</a>`).join(" · ");
}

/**
 * The edition's own website first, so anyone opening the repository sees the brand before
 * the code. Screens live in docs/brand/site-*.png, copied per edition by sync-site-shots.
 */
function storefront(r) {
  if (r.dir === "travel-rescue-website") return "";
  const name = r.edition === "rebound" ? "Rebound" : "Travel Rescue";
  return `## The storefront

The ${name} website — how a traveller first meets the product. Four kit tiers, a booking flow
in the commerce style, built for phones first.

| Home | Four kit tiers |
|:---:|:---:|
| <img src="./docs/brand/site-home.png" width="420" alt="${name} home page" /> | <img src="./docs/brand/site-kits.png" width="420" alt="${name} kit tiers: Essentials, Comfort, Premium, Luxury" /> |
| **A kit page** | **On a phone** |
| <img src="./docs/brand/site-kit-page.png" width="420" alt="${name} Luxury Kit page" /> | <img src="./docs/brand/site-phone.png" width="200" alt="${name} home page on a phone" /> |

`;
}

function platformTable(r) {
  if (r.public) {
    return `## The full product

The live product is eight apps on one real-time backend: the traveller's app you can try here,
an app for rescue points (cafés, hotels, lockers), a courier app, a servicing app for returned
kits, an admin and brand console, an internal operations console, an operator toolkit and the
marketing website — in two brand editions. Their source and backend are private.

`;
  }
  if (r.edition === "rebound") {
    return `## The Rebound apps

The Rebound edition of each app, in [\`repos/\`](./repos). Same platform underneath — one
real-time backend, one typed API — with Rebound's name, mark, indigo palette, Hanken Grotesk
type and voice set by the operator's theme.

| App | For | Built with |
|---|---|---|
${REPOS.filter((x) => x.edition === "travel-rescue" && !["travel-rescue-ecosystem", "travel-rescue-public-demo"].includes(x.dir)).map((x) => {
  const n = x.dir.replace("travel-rescue-", "rebound-");
  return `| [\`${n}\`](./repos/${n}) | ${x.who} | ${x.platform} |`;
}).join("\n")}

`;
  }
  const rows = REPOS.filter((x) => x.edition === "travel-rescue" && !["travel-rescue-ecosystem", "travel-rescue-public-demo"].includes(x.dir));
  const lines = rows.map((x) => {
    const name = x.dir === r.dir ? `**${x.dir}** (this repo)` : `[${x.dir}](${GH}/${x.dir})`;
    return `| ${name} | ${x.who} | ${x.platform} | ${x.eyebrow.split("·").slice(-1)[0].trim()} |`;
  });
  return `## The platform

One Convex backend, owned by [travel-rescue-customer](${GH}/travel-rescue-customer), and the
apps around it. Each app is its own repository and talks to the backend through one typed
API file generated from the backend (${FACTS.publicFunctions} public functions).

| Repository | For | Built with | What it does |
|---|---|---|---|
${lines.join("\n")}

The same apps ship as a second brand, **Rebound**, in
[rebound-ecosystem-bundle](${GH}/rebound-ecosystem-bundle); everything visual comes from the
tenant's theme, so a new edition is configuration, not a fork. The whole family, with a
screenshot tour of every surface, is in [travel-rescue-ecosystem](${GH}/travel-rescue-ecosystem).

`;
}

function standing(r) {
  if (r.public) return "";
  return `## Where it stands

What is verified:

- The backend's ${FACTS.backendTests} run in memory with \`convex-test\`, and the type
  checker passes in every app.
- Real browser journeys drive the customer, partner, driver, servicer and admin apps against a
  local backend: sign in, invitations, hand-overs, deliveries, inspections, money actions.
- Sign-in is real (Convex Auth): every function finds the caller from the session, never from
  an argument; each app has its own sign-in; staff join by invitation only.

What is not done yet, on purpose and in writing${r.edition === "rebound" ? "" : ` ([audit](${GH}/travel-rescue-customer/blob/main/docs/AUDIT-2026-11.md))`}:

- **Payments are simulated.** Stripe Connect is the proposed provider, pending the owner's
  decision; exactly one provider is ever active per operator.
- **Third-party keys are obfuscated, not encrypted**, in the Integrations table. Real
  encryption comes before any real key is stored.
- Tenant separation and money handling are being hardened in the order the audit sets.

`;
}

function ownership(r) {
  return `## Ownership

© 2026 [plinkdev1](${GH}). All rights reserved. Shared for evaluation as a proof of concept;
no licence to use, copy or deploy it is granted without written permission. Brand names inside
the kits are fictional stand-ins. Payment-scheme and other third-party marks belong to their
owners and appear only to show accepted payment methods.
`;
}

let drift = 0;
for (const r of REPOS) {
  const bodyFile = path.join(HERE, "bodies", `${r.dir}.md`);
  if (!fs.existsSync(bodyFile)) { console.log(`skip ${r.dir} (no body yet)`); continue; }
  const body = fs.readFileSync(bodyFile, "utf8").trim() + "\n\n";
  const out = header(r) + body + platformTable(r) + standing(r) + ownership(r);
  const target = path.join(ROOT, r.dir, "README.md");
  const now = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : "";
  if (now === out) continue;
  if (check) { console.log(`README out of date: ${r.dir}`); drift++; continue; }
  fs.writeFileSync(target, out);
  console.log(`wrote ${r.dir}/README.md`);
}
if (check && drift) process.exit(1);
if (check) console.log("READMEs are up to date.");
