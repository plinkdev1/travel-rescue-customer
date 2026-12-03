# CLAUDE.md — Travel Rescue (customer / canonical repo)

Guidance for working in this repo. Keep it tight; this captures only what isn't
obvious from the code.

## What this is

Travel Rescue is the **inverse of luggage-storage platforms**: on-demand rental of pre-packed emergency
"rescue kit" bags for travellers who lose access to their belongings. This is
the **canonical repo** of the ecosystem — it **owns and deploys the Convex
backend**; every other app is a client of it.

- `travel-rescue-customer` — **this repo**: Expo customer app + Convex backend + shared packages.
- `travel-rescue-admin` (Next.js console) · `-partner`, `-driver`, `-servicer` (Expo apps) ·
  `-internal-ops`, `-website`, `-operator-toolkit` (Vite apps) — satellites.
- `travel-rescue-ecosystem` (source bundle + gallery) · `travel-rescue-public-demo` (**public**).
- `rebound-ecosystem-bundle` — the branded edition of all eight apps. Today a hand-made copy
  that has drifted; the plan is to generate it from these repos (ROADMAP workstream 4).

**Read `docs/AUDIT-2026-11.md` before changing the backend.** It lists what is not yet safe
(identity, tenant separation, money handling) and the order in which it gets fixed.

Full product context is in `CONTEXT.md`; the plan is in `ROADMAP.md` and, task by task, in `TASKLOG.md`; the source
of truth for spec + design parity is `demodocs/` (PRD + luggage-storage platforms reference screens).

## Stack

- **Backend/DB:** Convex (schema, queries/mutations/actions, real-time subs, scheduling, file storage, Convex Auth).
- **Mobile:** React Native + Expo + Expo Router (web export for the shareable demo).
- **Web (admin repo):** Next.js App Router + Tailwind + shadcn/ui.
- **Payments:** simulated today. The design names Lemon Squeezy as principal provider, but it closes on 2027-03-31 and prohibits physical goods; **Stripe Connect is the proposed default, pending the owner's decision** (audit, "Payments"). Stripe & PayPal adapters exist behind one interface.
- **Maps:** Google Maps + Places (+ Waze deep-link option). **Notifications:** Expo Push + Resend + in-app centre.
- **i18n:** i18next, EN canonical. **Local UI state:** Zustand (Convex is server-state source of truth).
- Monorepo tooling **inside this repo only**: pnpm + Turborepo. The three GitHub repos stay separate.

## Layout

```
apps/customer/        Expo app (built Phase 1+)
packages/backend/     Convex project (schema, functions, auth) — canonical, deploys from here
packages/api/         @rebound/api — the backend's public API as one generated, typed file (`pnpm api`); the satellites carry a copy
e2e/live/             browser journeys for the satellite apps against a real local backend (see its README)
packages/ui/          @rebound/ui — design tokens + cross-platform primitives
packages/i18n/        @rebound/i18n — EN-canonical locale catalogues
packages/config/      shared tsconfig / eslint / theme presets
demodocs/             PRD + luggage-storage platforms reference screenshots (source of truth)
```

## Run / test / build

```bash
pnpm install
pnpm --filter @rebound/backend test       # vitest + convex-test (in-memory, no network)
pnpm --filter @rebound/backend typecheck   # tsc --noEmit
pnpm --filter @rebound/backend dev         # convex dev  (REQUIRES Convex egress — see below)
pnpm --filter @rebound/backend seed        # convex run seed:run  (requires a running deployment)
pnpm api --sync                            # regenerate the typed API and copy it into the satellite repos
pnpm shared                                # copy translations + the provider apps' shared layer into the satellites
pnpm api --check && pnpm shared --check    # fail if any copy has drifted (run before every push)
pnpm readmes                               # rebuild every README in both editions (scripts/readmes/; --check to verify)
```

### What the other repositories hold as copies

Three things are copied into the satellites until workstream 4 publishes them as packages. Change
the original, then sync — never edit a copy:

- **The typed backend API** — original `packages/backend` → `packages/api/convexApi.ts` → each
  satellite's `lib/convexApi.ts`. Run `pnpm api --sync` after adding, removing or changing what a
  public function takes or returns; then `typecheck` each satellite — the compiler lists every
  screen the change touches.
- **Translations** — original `packages/i18n/src` → `lib/locale/` in admin, partner, driver, servicer.
- **The provider apps' shared layer** (sign-in, session gate, account, settings, header, form
  pieces) — original **`travel-rescue-partner`** → driver and servicer. What differs per app is in
  each one's `lib/app.ts`. The file list is in `scripts/sync-shared.mjs`.

After changing a satellite's screens, run its journey (`e2e/live/README.md`).

### Convex egress (important)

The cloud environment's network policy must allow `*.convex.dev` + `*.convex.cloud`
(Network access → **Custom**, keep defaults; or **Full**). A policy change applies
on the **next session reload**, not the running container. Later phases also need
`api.stripe.com`, `js.stripe.com`, `api.lemonsqueezy.com`, `api.resend.com`, `*.expo.dev`.

Egress is now **open**: bring up the live backend with
`CONVEX_AGENT_MODE=anonymous npx convex dev` (persistent — also watches files and
regenerates `convex/_generated`). The local deployment serves at `http://127.0.0.1:3210`;
point the apps at it via `EXPO_PUBLIC_CONVEX_URL` / `NEXT_PUBLIC_CONVEX_URL`.
- `convex/_generated/*` is now **real codegen owned by `convex dev`** (the old hand-authored
  shim is retired). **Do not edit `_generated/` by hand**; just add function modules and let
  the watcher update the API. If you must work without egress, `convex-test` still runs the
  whole suite in-memory from `schema.ts` + the modules.
- Verification is real via `convex-test`; always keep `test` + `typecheck` green.

## Conventions

- **Money:** integer **minor units** in `*Minor` fields + explicit `currency`. Never floats. Use `convex/lib/money.ts`.
- **Geo:** `{ lat, lng }` + `geohash`; regions may carry a polygonal `geofence`. Use `convex/lib/geo.ts`.
- **Time:** epoch ms (`number`).
- **Convex:** index every `withIndex` lookup; validate args with `v`; check permissions server-side.
- **Reservation status:** `convex/lib/reservationStateMachine.ts` is the *single source of truth* for transitions. Every status change must `assertTransition` + append a `timeline` entry.
- **Pricing:** all quotes go through `convex/lib/pricing.ts` (pure, tested).
- **Payments:** `convex/lib/payments.ts` — **exactly one active provider per tenant** (`assertSinglePaymentProvider`). Provider selection is a radio in Admin, never additive. Adapters sit behind one interface.
- **RBAC:** `convex/lib/rbac.ts` — system roles + `can`/`requirePermission`. Guard every privileged mutation server-side; tenants may add custom roles (`roles` table). **Known gap:** `requireActor` trusts a client-supplied user id — never add a function that takes the caller's identity as an argument; new code must derive it from the session (audit workstream 1).
- **Integrations / keys:** all third-party keys live in the `integrations` table (Admin tab), read server-side only. **Known gap:** `lib/secret.ts` is obfuscation, not encryption (audit, Security 12). **Never hard-code keys**; document placeholders in `.env.example`.
- **White-label:** `tenants.theme` (colours/type/buttonStyle/logos) overrides `@rebound/ui` token defaults at runtime — apps read theme from the backend, never hard-code brand.
- **Maps/Waze:** user setting → directions deep-link target.
- **Brands in the public PoC:** fictional stand-ins only (e.g. Núa Basics, Vesta, Lumen Care). No luggage-storage platforms logo/photography/trademarked copy — mirror feel only.

## Task log (keep it true)

`docs/tasklog/tasklog.json` is the single status register for every repo. `TASKLOG.md` and
`docs/tasklog.html` are generated from it — never edit them by hand.

```bash
node scripts/tasklog.mjs set W1.2 doing                              # starting a task
node scripts/tasklog.mjs set W1.2 done --version "customer 0.64.0"   # finished and verified
pnpm tasklog --check                                                 # fails if the views are stale
```

Mark a task done only when its "done when" test has actually been run. Add tasks to the JSON
when new work is discovered; work top to bottom, one workstream at a time.

## Git workflow (current: yolo while building)

- Develop on the session's assigned feature branch; push there, **and** fast-forward `main` and push it too (the owner authorised direct-to-main during the build).
- Small, descriptive checkpoint commits; **every push bumps the version** (semver) and produces a delivered ZIP (`scripts/make-release.sh`).
- Commit message footer: the session link.
- Tests live beside the code in `convex/`. The audit's reproductions live in `packages/backend/audit-repros/` — move one into `convex/` as a regression test when you fix its finding.

## Release & presentation (E9)

- Version lives in root `package.json`; keep `CHANGELOG.md` current; tag `vX.Y.Z`.
- `pnpm release` → `releases/rebound-customer-vX.Y.Z.zip` (delivered to reviewer, git-ignored).
- Capture UI screenshots once UI exists; keep the showcase README current and cohesive across all three repos.

## Must not change without explicit approval

- The domain schema's money/status semantics and the **reservation state machine transitions**.
- The **multi-repo + customer-owns-Convex** topology and the `@rebound/api` contract boundary.
- The **single-active-payment-provider** rule (no dual providers → no duplicate payouts).
- No-luggage-storage platforms-IP rule; keys-in-`integrations`-not-code / test-keys-only rule.
