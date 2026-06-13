# Changelog

All notable changes to **Rebound — Customer (canonical)**. Format follows
[Keep a Changelog](https://keepachangelog.com/); versioning is [SemVer](https://semver.org/).

## [0.2.0] — 2026-06-13

Live backend online + customer-facing read API. This is the first session with
Convex egress open: the backend now deploys and runs for real.

### Added
- **Live Convex backend** (anonymous local deployment) brought up via `convex dev`; schema
  pushed, all indexes created, `seed:run` executed live → Lisbon + London fully populated.
- **Real codegen**: `convex/_generated/*` is now produced by Convex (the hand-authored shim is
  retired); `convex dev` owns it going forward.
- **Customer read API** (indexed, validated, server-side, no secrets projected):
  - `tenants.getCurrent` / `tenants.getTheme` — white-label branding + config for the runtime ThemeProvider.
  - `regions.list` / `regions.get` — active regions with live spot counts + price-from.
  - `catalogue.listTiers` / `catalogue.getTierContents` — tiers + resolved items, brands, sponsorship.
  - `spots.nearby` / `spots.get` — distance, walk time, per-tier availability, open-now, reviews.
  - `reservations.priceQuote` (live funnel pricing via `lib/pricing`) + `reservations.listForUser`.
  - `content.onboarding` / `content.tours` / `content.validateDiscount` — content-driven E2/E3/E5.
  - `reviews.listForSubject` — star summary + recent reviews.
- **`lib/tenant.ts`** — tenant resolver (id → slug → default) + client-safe projection.

### Changed
- `lib/pricing.computeQuote` accepts an additive `extraDiscountMinor` (discount codes) — combined
  discount is clamped to never exceed rental. Existing behaviour unchanged.

### Verification
- **40 unit tests** green via `convex-test` (7 new for the customer API); `tsc --noEmit` clean.
- New queries also exercised against the **live** deployment (`convex run`).

## [0.1.1] — 2026-06-13

Session-handoff package (no code changes).

### Added
- `HANDOFF.md` — start-here guide for a fresh session with Convex egress: current state,
  exact first commands (live `convex dev` + seed), egress/keys, working agreement, build order,
  Playwright screenshot/E2E recommendation, non-negotiables.
- `docs/NEW-SESSION-PROMPT.md` — copy-paste kickoff + resume prompts for the next session.
- Showcase READMEs across the partner and admin repos (cohesive product-line presentation).

## [0.1.0] — 2026-06-13

Phase 0 — backend foundation & ecosystem architecture (offline-verified).

### Added
- **Workspace**: pnpm + Turborepo, structured to publish `@rebound/api` to the satellite repos.
- **Offline Convex toolchain**: hand-authored `_generated` shim + `convex-test` so the
  backend typechecks and runs with no network (egress to `*.convex.dev` not yet open).
- **Domain schema** (PRD §6 + expanded scope): tenancy & **white-label theming**, catalogue
  (tiers/items/brands), spots & **geofenced regions**, reservations & payments ledger,
  **integrations** key-store, **countries**, **RBAC roles**, **tours**, **onboarding slides**,
  **subscriptions / discount codes / referrals**.
- **Pure, tested engines**: reservation state machine (§6.3), pricing (§12), money, geo,
  **payments provider model** (Lemon Squeezy = Merchant of Record; single-active-provider rule),
  **RBAC** (permission catalogue + role resolution).
- **Shared packages**: `@rebound/ui` (Bounce-parity design tokens), `@rebound/i18n` (EN canonical),
  `@rebound/config`.
- **Demo seed** — Lisbon (EUR) + London (GBP): tenant w/ LS MoR + theme + enabled countries,
  4 tiers, 5 fictional brands, catalogue, ~24 spots, 5 demo users, 4 reservations across the
  lifecycle (incl. live delivery w/ agent + chat), 24 physical kits, reviews, integrations,
  guided tours, onboarding, discount code, referral, region geofences.
- **Docs & tooling**: `CLAUDE.md`, `ROADMAP.md`, `CONTEXT.md`, `.env.example`, release script.

### Verification
- **33 unit tests** green via `convex-test` (in-memory); `tsc --noEmit` clean. Entirely offline.

### Pending (next, on Convex egress)
- Live Convex deploy + `seed:run`; Convex Auth (Google/Apple/Facebook/email) + throwaway sign-in screen.
