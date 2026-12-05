// Builds the Rebound edition of every app from the Travel Rescue repositories.
//
//   node scripts/editions/rebound.mjs            write rebound-ecosystem-bundle/repos/rebound-<app>
//   node scripts/editions/rebound.mjs --check    fail if any edition differs from what would be written
//
// Rebound is the same platform in another brand. Each app's tracked source is copied and the
// brand is swapped: name, indigo palette, Hanken Grotesk, the Rebound website as the default
// build. Screenshots are not copied — each edition's are captured in its own colours
// (docs/screenshots in each rebound-<app>). Never edit an edition by hand; change the Travel
// Rescue original and run this again.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../..");
const BUNDLE = path.join(ROOT, "rebound-ecosystem-bundle/repos");
const APPS = ["customer", "partner", "driver", "servicer", "admin", "internal-ops", "operator-toolkit", "website"];
const check = process.argv.includes("--check");

/** Paths never copied into an edition. */
const SKIP = [/^docs\/screenshots\//, /^docs\/videos\//, /^docs\/brand\/readme-banner/, /^demodocs\/.*\.(png|jpe?g|webp)$/i, /^releases\//, /^scripts\/(readmes|editions)\//, /^docs\/(REVIEW-FOR-FABLE|RESUME-HERE|NEW-SESSION-PROMPT|PITCH-BRIEF)\.md$/, /^docs\/tasklog/, /^TASKLOG\.md$/, /(^|\/)\.env(\..*)?$/, /^\.github\//];
const TEXT = /\.(ts|tsx|js|cjs|mjs|json|md|css|html|txt|yml|yaml|sh|svg|example|gitignore)$/i;

/** Ordered swaps: specific before general. */
const SWAPS = [
  // palette — the button colour first (ink in Travel Rescue, a second indigo in Rebound)
  [/cta: "#141414"/g, 'cta: "#5B52F0"'],
  [/"brand\/cta": "#141414"/g, '"brand/cta": "#5B52F0"'],
  [/\["brand\/cta"\] \?\? "#141414"/g, '["brand/cta"] ?? "#5B52F0"'],
  [/#FF5A1F/gi, "#4F46E5"], [/#E2480F/gi, "#4338CA"], [/#2A2420/gi, "#5C1A46"], [/#FFE4D6/gi, "#E9E5FB"],
  [/#FFF1E9/gi, "#ECEAFE"], [/#141414/gi, "#16161A"], [/#6B6862/gi, "#6E7079"], [/#F1F0EC/gi, "#F4F5F7"],
  // type
  [/family=Archivo:wght@500;600;700;800;900&family=Inter\+Tight:wght@400;500;600;700;800/g, "family=Hanken+Grotesk:wght@400;500;600;700;800;900"],
  [/fontFamily: \{ display: "Archivo", body: "Inter Tight" \}/g, 'fontFamily: { display: "Hanken Grotesk", body: "Hanken Grotesk" }'],
  [/display: "Archivo",\n(\s*)body: "Inter Tight",/g, 'display: "Hanken Grotesk",\n$1body: "Hanken Grotesk",'],
  [/fontFamily: "Inter Tight", headingFontFamily: "Archivo"/g, 'fontFamily: "Hanken Grotesk", headingFontFamily: "Hanken Grotesk"'],
  [/"Inter Tight"/g, '"Hanken Grotesk"'],
  [/Archivo display face \(with Inter Tight for text\)/g, "Hanken Grotesk face"], [/Archivo \+ Inter Tight/g, "Hanken Grotesk"],
  [/Travel Rescue type: Archivo for display, Inter Tight for text \(Rebound uses Hanken Grotesk\)\./g, "Rebound type: Hanken Grotesk throughout."],
  // the website builds the Rebound edition by default
  [/import\.meta\.env\.VITE_BRAND \?\? "travel-rescue"/g, 'import.meta.env.VITE_BRAND ?? "rebound"'],
  // names
  [/github\.com\/plinkdev1\/travel-rescue-/g, "github.com/plinkdev1/rebound-ecosystem-bundle/tree/main/repos/rebound-"],
  [/travel-rescue-/g, "rebound-"], [/TRAVEL RESCUE/g, "REBOUND"], [/Travel Rescue/g, "Rebound"],
  [/travel rescue/g, "rebound"], [/travelrescue/g, "rebound"], [/TravelRescue/g, "Rebound"],
  [/@travel-rescue\//g, "@rebound/"], [/one file like `travelRescue\.ts`/g, "one file like `rebound.ts`"],
];

/** What each app is, for its edition README. */
const ABOUT = {
  customer: "the traveller's app (Expo — iOS, Android, web) and the backend every Rebound app talks to",
  partner: "the app at every rescue point — hand-overs with a seal check, returns, walk-in rentals",
  driver: "the courier's app — delivery and return legs, pay per leg",
  servicer: "the servicing app — inspect, launder, reseal and restock returned kits",
  admin: "the admin and brand console (Next.js)",
  "internal-ops": "the platform team's console — operator health, settlements, releases, incidents",
  "operator-toolkit": "the operator toolkit — revenue planner, data importer, handbook, theme studio",
  website: "the Rebound marketing website",
};

/** Edition-only changes after the swaps: files dropped, files rewritten. */
function finish(app, want) {
  want.set("README.md", Buffer.from(`# rebound-${app}

The **Rebound** edition of ${ABOUT[app]}.

It is generated from [travel-rescue-${app}](https://github.com/plinkdev1/travel-rescue-${app}) by
\`scripts/editions/rebound.mjs\` in the canonical repository: the same code with Rebound's
name, indigo palette (\`#4F46E5\`), Hanken Grotesk type and voice. Do not edit it by hand —
change the original and generate again. Screens of this edition, in its own colours, are in
[\`docs/screenshots/\`](./docs/screenshots).

How to install, run and test it is the same as the original's; see the
[bundle README](../../README.md) for the whole Rebound family.
`));
  // Expo apps: Rebound gets its own Expo projects — never the Travel Rescue project ids.
  for (const f of ["app.json", "apps/customer/app.json"]) {
    if (!want.has(f)) continue;
    const j = JSON.parse(want.get(f).toString());
    if (j.expo?.extra?.eas) delete j.expo.extra.eas;
    want.set(f, Buffer.from(JSON.stringify(j, null, 2) + "\n"));
  }
  if (app !== "website") return;
  want.delete("src/brands/travelRescue.ts");
  // The Rebound brand lives with this generator, not in the Travel Rescue website.
  const overlay = path.join(path.dirname(new URL(import.meta.url).pathname), "rebound/website");
  for (const f of execFileSync("find", [".", "-type", "f"], { cwd: overlay, encoding: "utf8" }).split("\n").filter(Boolean)) {
    want.set(f.replace(/^\.\//, ""), fs.readFileSync(path.join(overlay, f)));
  }
  want.set("src/brands/index.ts", Buffer.from(want.get("src/brands/index.ts").toString()
    .replace('import { travelRescue } from "./travelRescue";', 'import { rebound } from "./rebound";')
    .replace('const BRANDS: Record<string, Brand> = { "travel-rescue": travelRescue };', "const BRANDS: Record<string, Brand> = { rebound };")
    .replace("?? travelRescue;", "?? rebound;")
    .replace("The Rebound edition is generated in rebound-ecosystem-bundle.", "This is the generated Rebound edition.")));
  for (const f of ["src/vite-env.d.ts", "src/brands/types.ts"]) {
    want.set(f, Buffer.from(want.get(f).toString().replace('"travel-rescue" | "rebound"', '"rebound"')));
  }
  const pkg = JSON.parse(want.get("package.json").toString());
  pkg.scripts.dev = "VITE_BRAND=rebound vite";
  pkg.scripts.build = "VITE_BRAND=rebound vite build --outDir dist --emptyOutDir";
  delete pkg.scripts["dev:rebound"]; delete pkg.scripts["build:travel-rescue"]; delete pkg.scripts["build:rebound"];
  want.set("package.json", Buffer.from(JSON.stringify(pkg, null, 2) + "\n"));
}

function swap(text) {
  for (const [a, b] of SWAPS) text = text.replace(a, b);
  return text;
}

let drift = 0;
for (const app of APPS) {
  const src = path.join(ROOT, `travel-rescue-${app}`);
  const dest = path.join(BUNDLE, `rebound-${app}`);
  const files = execFileSync("git", ["ls-files"], { cwd: src, encoding: "utf8" }).split("\n").filter(Boolean).filter((f) => !SKIP.some((r) => r.test(f)));
  const want = new Map();
  for (const f of files) {
    const abs = path.join(src, f);
    if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) continue;
    const buf = fs.readFileSync(abs);
    want.set(swap(f), TEXT.test(f) ? Buffer.from(swap(buf.toString("utf8"))) : buf);
  }
  finish(app, want);
  if (check) {
    for (const [f, b] of want) {
      const p = path.join(dest, f);
      if (!fs.existsSync(p) || !fs.readFileSync(p).equals(b)) { console.log(`out of date: rebound-${app}/${f}`); drift++; break; }
    }
    continue;
  }
  // Keep this edition's own screenshots; replace everything else.
  const keep = path.join(dest, "docs/screenshots");
  const saved = fs.existsSync(keep) ? fs.mkdtempSync(path.join(BUNDLE, ".keep-")) : null;
  if (saved) fs.renameSync(keep, path.join(saved, "screenshots"));
  fs.rmSync(dest, { recursive: true, force: true });
  for (const [f, b] of want) {
    const p = path.join(dest, f);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, b);
  }
  if (saved) { fs.mkdirSync(path.join(dest, "docs"), { recursive: true }); fs.renameSync(path.join(saved, "screenshots"), keep); fs.rmSync(saved, { recursive: true }); }
  console.log(`rebound-${app}: ${want.size} files`);
}
if (check && drift) process.exit(1);
if (check) console.log("Rebound editions are up to date.");
