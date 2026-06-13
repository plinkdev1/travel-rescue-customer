# Changelog

All notable changes to **Rebound — Customer (canonical)**. Format follows
[Keep a Changelog](https://keepachangelog.com/); versioning is [SemVer](https://semver.org/).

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
