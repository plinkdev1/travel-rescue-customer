# HANDOFF — start here (new session)

You are picking up **Travel Rescue**, a 3-repo product ecosystem already underway. This doc
gets a fresh Claude Code session productive in minutes. Read it, then `CLAUDE.md`,
`ROADMAP.md`, `CONTEXT.md`, and the screens in `demodocs/` (luggage-storage platforms parity is the bar).

## Why a new session (historical)

A container's network policy is fixed at boot, so the *original* build session couldn't
reach Convex. **Egress is now open and the live backend is up** — this note is kept only
for context. The current dev loop is: `CONVEX_AGENT_MODE=anonymous npx convex dev`
(persistent, serves `http://127.0.0.1:3210`, regenerates `_generated`).

## Current state (v0.2.0 — live backend + customer read API)

**Live now:** anonymous Convex deployment up, schema pushed, `seed:run` executed →
Lisbon + London populated. Customer read API shipped (`tenants`, `regions`, `catalogue`,
`spots`, `reservations.priceQuote`, `content`, `reviews`). **40 unit tests** green via
`convex-test`, typecheck clean.

**Foundation (from v0.1.x), verified:**
- pnpm + Turborepo workspace; publishable-package layout for `@rebound/api`.
- Full Convex schema (`packages/backend/convex/schema.ts`) — tenancy & white-label theming,
  catalogue (tiers/items/brands), spots & geofenced regions, reservations & payments ledger,
  integrations key-store, countries, RBAC roles, tours, onboarding, subscriptions/discounts/referrals.
- Pure tested engines in `convex/lib/`: `reservationStateMachine`, `pricing`, `money`, `geo`,
  `payments` (Lemon Squeezy = Merchant of Record; single-active-provider rule), `rbac`.
- Shared packages: `@rebound/ui` (design tokens), `@rebound/i18n` (EN), `@rebound/config`.
- `seed.ts` — Lisbon (EUR) + London (GBP) demo data, fully exercised by `seed.test.ts`.

**Pending (needs this live session):**
- Live Convex deploy + `seed:run`; Convex Auth (Google/Apple/Facebook/email + one-tap demo login).
- Phase 1+ app UI (customer first), real screenshots, end-to-end demo loop.

## First steps (run these in order)

```bash
pnpm install
pnpm --filter @rebound/backend typecheck && pnpm --filter @rebound/backend test   # must stay green

# Confirm egress is live (expect 200, not 403):
curl -s -o /dev/null -w '%{http_code}\n' https://version.convex.dev

# Bring up a LIVE local backend (anonymous — no Convex account needed):
cd packages/backend
CONVEX_AGENT_MODE=anonymous npx convex dev --once     # regenerates convex/_generated (expected)
npx convex run seed:run                               # populates Lisbon + London
```

> Once `convex dev` runs, it **owns** `convex/_generated/*` — stop hand-editing the shim;
> just add new function modules and let codegen update the API.

## Network egress + keys

- For a dev/test session, **Network access → Full** is simplest (also unblocks Playwright
  browser downloads). Otherwise **Custom** + keep defaults + add: `*.convex.dev`,
  `*.convex.cloud`, and later `api.stripe.com`, `js.stripe.com`, `api.lemonsqueezy.com`,
  `api.resend.com`, `*.expo.dev`. Google Maps is covered by the default `*.googleapis.com`.
- Test keys are **never** hard-coded — they go in the `integrations` table (Admin tab).
  `.env.example` documents every variable.

## Working agreement (yolo while building)

- Push to the feature branch (currently `claude/funny-pascal-w7i21n`) **and** fast-forward `main` + push it.
- Don't ask permission for routine steps; only stop for genuinely irreversible/ambiguous calls.
- **Every push:** bump semver in root `package.json`, run `pnpm release` (→ versioned ZIP in
  `releases/`, deliver it), capture UI screenshots (Playwright) once UI exists, keep the
  showcase READMEs current across all three repos, and give a **clear TLDR** that calls out any
  action the human must take.
- Keep `test` + `typecheck` green at all times.

## Non-negotiables (see CLAUDE.md "Must not change")

- Money = integer minor units + currency (never floats); use `lib/money.ts`.
- Reservation status changes only via `lib/reservationStateMachine.ts` (`assertTransition` + timeline).
- Payments: **exactly one** active provider per tenant (LS=MoR default); never two → no dup payouts.
- RBAC enforced server-side (`lib/rbac.ts`, `requirePermission`).
- White-label: apps read brand from `tenants.theme` at runtime; `@rebound/ui` = defaults.
- Fictional brand stand-ins only; mirror luggage-storage platforms feel, never its logo/photography/IP.

## Build order

Follow `ROADMAP.md`. Finish **Phase 0** (Convex Auth) → **Phase 1** customer browse & funnel →
**2** auth & payments → **3** real-time → **C-polish** → **4** Admin/Merchant web → **5** Partner app
→ **6** hardening. Cross-cutting epics E1–E9 (white-label, onboarding, tours, RBAC, MoR payments,
integrations, geofencing, Maps/Waze, release workflow) are folded into each phase.

## Screenshots & E2E (recommended)

Use **Playwright** to render + screenshot the **Expo web export** (customer/partner) and the
**Next.js** admin against the live local backend, and for end-to-end checks of the §13.3 demo
loop. Save screenshots into each repo's `docs/screenshots/` and embed them in the README per release.

## Repo map

| Repo | Role |
|------|------|
| `travel-rescue-customer` | **Canonical** — owns/deploys Convex, publishes `@rebound/api`. Customer Expo app. |
| `travel-rescue-partner` | Satellite — Expo agent/spot app. |
| `travel-rescue-admin` | Satellite — Next.js admin + merchant web. |
