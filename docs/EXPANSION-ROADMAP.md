# Travel Rescue — Expansion Roadmap (status-tracked)

This is the live work-tracker for the platform expansion requested 2026-06-14.
Status keys: ✅ done · 🔄 in progress (with start time) · ⏳ queued. Each repo's
README links here; per-repo status is mirrored in that repo's README "Roadmap".

> **Naming (de-brand) decisions** — applied platform-wide:
> - Product/platform name **"Travel Rescue"** — the on-demand travel rescue-kit platform (replaces the prior internal codename).
> - Third-party competitor references → generic **"luggage-storage platforms / networks"**.
> - Short-stay rental hosts → **"host partners" / "renting-spot hosts"** (never a third-party brand name).
> - Item brands in the PoC stay fictional stand-ins (Núa Basics, Vesta, Lumen Care) — allowed.

---

## Phase E — De-brand & white-label hardening
- ✅ **E.1 Canonical repo de-brand** (2026-06-14) — user-facing brand → "Travel Rescue", competitor refs → generic "luggage-storage platforms", host refs → "host partners", discount code → TRAVEL10, across seed/i18n/theme/app strings/docs. (Internal `@rebound/*` scope + demo `@rebound.app` emails deferred to E.3.)
- ✅ E.2 Satellite de-brand (2026-06-14) — partner, admin, servicer, driver: brand → Travel Rescue across strings, catalogues, theme, app.json, READMEs; competitor brands swept; demo emails → `@travelrescue.app`.
- ⏳ E.3 Internal-only identifiers (never user-visible): `@rebound/*` package scope, `rebound-*` localStorage keys, tenant slug `rebound`. Deferred (npm-scope rename needs reinstall + lock regen). Demo `@rebound.app` emails ✅ already renamed.
- ✅ E.4 (2026-06-14) — removed all third-party reference screenshots from `demodocs/`, renamed the PRD to `demodocs/PRD.md`, and swept every competitor/brand name (luggage-storage rivals, ride-hailing/delivery brands, short-stay brands) out of README/CONTEXT/PRD/flows → generic descriptors. Kept legitimate integrations (Stripe/PayPal/Convex/Maps/Expo/Resend).

## Phase F — New feature: P2P renting-spot hosts (the "lost phone too" play)
- ✅ F.1 Schema + roles (2026-06-14) — `host` user role (RBAC) + `host` provider type + `host` spot type + `cash` settlement source. Seeded a host partner ("Alfama Stay Host") + their 24h rescue-point spot.
- ✅ F.2 Walk-in / phone-less flow (2026-06-14) — `host.createWalkInReservation` (host-driven; creates a guest identity, confirmed reservation, pickup **code**, host-collected `cash` payment) + `host.myHostInfo`. 3 tests.
- ✅ F.3 Host economics (2026-06-14) — host is recorded as **handler/returner**, so they earn the existing handler/returner cut via the fee engine + payout ledger (no new fee rule; platform still nets commission).
- 🔄 F.4 Surfacing — ✅ host walk-in screen in the provider app (partner v0.6.0: "Rent to a walk-in" + pickup code); ⏳ "rented by a host" label in admin. Customer-app host points already appear via `spots.nearby`.
- ⏳ F.5 README narrative: "every short-stay host can be a rescue point" (white-label, no brand).

## Phase G — Provider apps deepening (payments/fees parity)
- ⏳ G.1 Verify + surface each provider's **earnings from the real payout ledger** (handler/returner/delivery/pickup/storage/servicer/host) consistent with customer pricing + admin fee config (single source: `lib/fees.ts`).
- ⏳ G.2 Per-capability rate preview in each provider app (what they earn per role) read from tenant `feeConfig`.
- ⏳ G.3 Driver app generalisation — vehicle/engine type + service-type config (delivery / pickup / ride / luggage) so the same app serves any ride/delivery vertical; capabilities + pay tiers from config.

## Phase H — Documentation (B2B-grade, per repo)
- ⏳ H.1 Showcase READMEs refreshed across all repos (overview, ecosystem, features, screenshots, architecture, getting-started, scripts, **roadmap status**).
- ⏳ H.2 **B2B setup guide** + **30/60/90-day operator playbook** per the product.
- ⏳ H.3 **Brandable marketing one-pager** (standalone HTML, rebrandable via a config block).
- ⏳ H.4 **Vertical-adaptability note** in each README — explicit that the platform adapts on-demand (under contract) to other multi-sided marketplaces (ride-hailing, sharing, delivery, rentals) without leaking the full playbook.

## Phase I — New repos/apps (delivered as ZIPs for manual push)
- ✅ I.1 **`travel-rescue-website`** (2026-06-14, v0.1.0) — brandable marketing landing site (Vite+React+TS+Tailwind, **builds clean**): hero, how-it-works, kit tiers, host/partner section (phone-less walk-in story), city grid, FAQ. All copy config-driven (`branding.config.ts`); original brand-clean design. Screenshots captured. Delivered as ZIP.
- ✅ I.2 **`travel-rescue-operator-toolkit`** (2026-06-14, v0.1.0) — Vite+React+TS+Tailwind SPA, **builds clean**: Revenue Estimator (6/12/24-mo P&L + chart + CSV), Data Importer (CSV/TSV→mapped `spots` JSON), Ops Handbook Generator (→ Markdown). White-label via `branding.config.ts`. Screenshots captured. Delivered as ZIP for a new repo.
- ✅ I.3 **`travel-rescue-ecosystem`** (2026-06-14, v0.1.0) — showcase hub: README (five-app matrix, architecture, business model, host play, **on-demand engine family** capabilities, trust/compliance, repo + docs map, roadmap, FAQ) + docs/ (architecture, business-model, white-label, engine-family). Brand-clean. Delivered as ZIP for a new repo.
- ⏳ I.4 **`travel-rescue-internal-ops`** — creators'/internal ops repo (runbooks, release process, support SOPs, incident response, internal dashboards spec).

## Reference review (from the dog-ID ecosystem, to fold in here)
- Ecosystem hub README pattern (badges, five-app matrix, ASCII architecture, business-model table, white-label section, docs map, roadmap, FAQ, "distribution snapshot").
- Operator toolkit pattern (client-side SPA: revenue estimator → P&L; CSV→admin/marketplace importer; handbook generator; `branding.config.ts`).
- Internal-ops + ecosystem repos as separate distribution/ops surfaces.

---

_Last updated: 2026-06-14._
