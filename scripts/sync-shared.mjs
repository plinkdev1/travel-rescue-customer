#!/usr/bin/env node
/**
 * Keeps the code that the other repositories hold as copies identical to its original.
 *
 *   pnpm shared            copy the originals into every repository checked out beside this one
 *   pnpm shared --check    change nothing; fail if any copy differs (for CI and before a release)
 *
 * Two things are copied until workstream 4 publishes them as packages:
 *
 *  1. The translations. Original: packages/i18n/src here. Copies: `lib/locale/`
 *     in the admin console and the three provider apps.
 *  2. The provider apps' shared layer — sign-in, the session gate, account and
 *     security screens, settings, inbox, header, form pieces. Original: the
 *     partner repository. Copies: driver and servicer. What differs between the
 *     three apps lives in each one's `lib/app.ts`, which is never copied.
 *     The admin console takes one file from the same original: `lib/errors.ts`.
 *
 * The typed backend API is a third copy with its own generator: `pnpm api --sync`.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const beside = (repo) => path.join(ROOT, "..", repo);

const I18N = {
  from: path.join(ROOT, "packages/i18n/src"),
  files: ["catalogues.ts", "index.ts"],
  to: ["travel-rescue-admin", "travel-rescue-partner", "travel-rescue-driver", "travel-rescue-servicer"].map((repo) => ({ repo, dir: "lib/locale" })),
};

const PROVIDER_LAYER = {
  from: "travel-rescue-partner",
  to: ["travel-rescue-driver", "travel-rescue-servicer"],
  files: [
    "metro.config.js",
    "tsconfig.json",
    "lib/api.ts",
    "lib/auth.tsx",
    "lib/convex.ts",
    "lib/errors.ts",
    "lib/i18n.ts",
    "lib/nav.ts",
    "lib/theme.tsx",
    "lib/version.ts",
    "lib/webBootstrap.ts",
    "store/appStore.ts",
    "components/AuthShell.tsx",
    "components/BackendSwitch.tsx",
    "components/Gate.tsx",
    "components/Header.tsx",
    "components/Invitations.tsx",
    "components/PageHeader.tsx",
    "components/RouteError.tsx",
    "components/authPages.tsx",
    "components/forms.tsx",
    "components/ui.tsx",
    "app/_layout.tsx",
    "app/index.tsx",
    "app/onboarding.tsx",
    "app/signin.tsx",
    "app/auth/confirm-email.tsx",
    "app/auth/forgot.tsx",
    "app/auth/link.tsx",
    "app/auth/reset-password.tsx",
    "app/auth/verify.tsx",
    "app/(work)/_layout.tsx",
    "app/(work)/account.tsx",
    "app/(work)/notifications.tsx",
    "app/(work)/security.tsx",
    "app/(work)/settings.tsx",
  ],
  /** Shared by the apps whose people travel to a traveller: partner and driver. */
  onlyIn: {
    "travel-rescue-driver": ["components/Chat.tsx", "components/Map/MapView.tsx", "components/Map/MapView.web.tsx", "lib/location.ts"],
  },
};

/** Pure helpers the admin console shares with the provider apps. */
const CONSOLE_SHARED = { from: "travel-rescue-partner", to: "travel-rescue-admin", files: ["lib/errors.ts"] };

const check = process.argv.includes("--check");
const stale = [];
let copied = 0;
let current = 0;
const skipped = new Set();

function place(source, target, label) {
  const wanted = fs.readFileSync(source, "utf8");
  const have = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : null;
  if (have === wanted) {
    current += 1;
    return;
  }
  if (check) {
    stale.push(label);
    return;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, wanted);
  copied += 1;
  console.log(`  updated ${label}`);
}

for (const { repo, dir } of I18N.to) {
  if (!fs.existsSync(beside(repo))) {
    skipped.add(repo);
    continue;
  }
  for (const file of I18N.files) place(path.join(I18N.from, file), path.join(beside(repo), dir, file), `${repo}/${dir}/${file}`);
}

if (!fs.existsSync(beside(PROVIDER_LAYER.from))) {
  skipped.add(PROVIDER_LAYER.from);
} else {
  for (const repo of PROVIDER_LAYER.to) {
    if (!fs.existsSync(beside(repo))) {
      skipped.add(repo);
      continue;
    }
    for (const file of [...PROVIDER_LAYER.files, ...(PROVIDER_LAYER.onlyIn[repo] ?? [])]) {
      place(path.join(beside(PROVIDER_LAYER.from), file), path.join(beside(repo), file), `${repo}/${file}`);
    }
  }
}

if (fs.existsSync(beside(CONSOLE_SHARED.from)) && fs.existsSync(beside(CONSOLE_SHARED.to))) {
  for (const file of CONSOLE_SHARED.files) {
    place(path.join(beside(CONSOLE_SHARED.from), file), path.join(beside(CONSOLE_SHARED.to), file), `${CONSOLE_SHARED.to}/${file}`);
  }
}

for (const repo of skipped) console.log(`  ${repo}: not checked out next to this repository — skipped`);
if (check) {
  if (stale.length > 0) {
    console.error(`Out of date (${stale.length}):\n  ${stale.join("\n  ")}\nRun \`pnpm shared\` in travel-rescue-customer.`);
    process.exit(1);
  }
  console.log(`Shared code is identical everywhere (${current} files).`);
} else {
  console.log(`Shared code: ${copied} file(s) updated, ${current} already current.`);
}
