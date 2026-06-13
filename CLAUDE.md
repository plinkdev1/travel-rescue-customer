# CLAUDE.md — Rebound (customer / canonical repo)

Guidance for working in this repo. Keep it tight; this captures only what isn't
obvious from the code.

## What this is

Rebound is the **inverse of Bounce**: on-demand rental of pre-packed emergency
"rescue kit" bags for travellers who lose access to their belongings. This is
the **canonical repo** of a three-repo system — it **owns and deploys the Convex
backend** and **publishes the shared contract** (`@rebound/api`) that the
satellite repos consume.

- `plinkdev1/travel-rescue-customer` — **this repo**: Expo customer app + Convex backend + publishable packages.
- `plinkdev1/travel-rescue-partner` — Expo agent/spot app (satellite).
- `plinkdev1/travel-rescue-admin` — Next.js admin + merchant web (satellite).

Full product context is in `CONTEXT.md`; the plan is in `ROADMAP.md`; the source
of truth for spec + design parity is `demodocs/` (PRD + Bounce reference screens).

## Stack

- **Backend/DB:** Convex (schema, queries/mutations/actions, real-time subs, scheduling, file storage, Convex Auth).
- **Mobile:** React Native + Expo + Expo Router (web export enabled for the shareable demo).
- **Web (admin repo):** Next.js App Router + Tailwind + shadcn/ui.
- **Payments:** Stripe (+Connect) primary, PayPal alt — test mode for the PoC.
- **Maps:** Google Maps + Places. **Notifications:** Expo Push + Resend + in-app centre.
- **i18n:** i18next, EN canonical. **Local UI state:** Zustand (Convex is server-state source of truth).
- Monorepo tooling **inside this repo only**: pnpm workspaces + Turborepo. The three
  GitHub repos stay separate — this is not a single monorepo.

## Layout

```
apps/customer/        Expo app (built Phase 1+)
packages/backend/     Convex project (schema, functions, auth) — canonical, deploys from here
packages/api/         @rebound/api — generated Convex API + typed client (published, Phase 4)
packages/ui/          @rebound/ui — design tokens + cross-platform primitives
packages/i18n/        @rebound/i18n — EN-canonical locale catalogues
packages/config/      shared tsconfig / eslint / theme presets
demodocs/             PRD + Bounce reference screenshots (source of truth)
```

## Run / test / build

```bash
pnpm install
pnpm --filter @rebound/backend test       # vitest + convex-test (in-memory, no network)
pnpm --filter @rebound/backend typecheck   # tsc --noEmit
pnpm --filter @rebound/backend dev         # convex dev  (REQUIRES Convex egress — see below)
pnpm --filter @rebound/backend seed        # convex run seed:run  (requires a running deployment)
```

### Convex egress (important)

This cloud environment's network policy is **Trusted** by default, which does
**not** allow `*.convex.dev` / `*.convex.cloud`, so `convex dev`/`codegen` cannot
run here yet. To unblock a live backend, edit the environment's **Network access**
→ **Custom** (keep defaults) and add `*.convex.dev` and `*.convex.cloud` (later
also `api.stripe.com`, `js.stripe.com`, `api.resend.com`, `*.expo.dev`), or set **Full**.

While egress is blocked we develop offline:
- `convex/_generated/*` is a **hand-authored shim** mirroring Convex's output so the
  code typechecks and runs under `convex-test`. **Do not put logic in `_generated/`.**
  `npx convex dev` overwrites it verbatim once egress is allowed. When you add a new
  Convex function module while the shim is in use, add it to `_generated/api.d.ts`.
- Verification is real via `convex-test` (in-memory backend) — always keep `test` + `typecheck` green.

## Conventions

- **Money:** integer **minor units** in `*Minor` fields + explicit `currency`. Never floats. Use `convex/lib/money.ts`.
- **Geo:** `{ lat, lng }` + a `geohash` string for nearby queries.
- **Time:** epoch ms (`number`).
- **Convex:** add an index for every `withIndex` lookup; validate args with `v`; check roles server-side (least privilege).
- **Reservation status:** `convex/lib/reservationStateMachine.ts` is the *single source of truth* for transitions. Every status change must `assertTransition(from, to)` and append a `timeline` entry.
- **Pricing:** all quotes go through `convex/lib/pricing.ts` (pure, tested).
- **Brands in the public PoC:** fictional stand-ins only (e.g. Núa Basics, Vesta, Lumen Care). No Bounce logo/photography/trademarked copy — mirror interaction/layout/feel only.
- **Secrets:** test keys only, never in client code; document in `.env.example`.

## Git workflow

- Develop on the assigned feature branch (currently `claude/laughing-bell-ll6irr`); task branches use `feature/*` or `fix/*`.
- **Never commit directly to `main`.** Open a PR per phase; **the human reviews the diff and merges.**
- Small, descriptive checkpoint commits.

## Must not change without explicit approval

- The domain schema's money/status semantics and the **reservation state machine transitions**.
- The **multi-repo + customer-owns-Convex** topology and the `@rebound/api` contract boundary.
- No-Bounce-IP rule; test-keys-only / no-secrets-in-client rule.
