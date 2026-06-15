# Travel Rescue — Expansion Roadmap (status-tracked)

This is the live work-tracker for the platform expansion requested 2026-06-14.
Status keys: ✅ done · 🔄 in progress (with start time) · ⏳ queued. Each repo's
README links here; per-repo status is mirrored in that repo's README "Roadmap".

> **Naming (de-brand) decisions** — applied platform-wide:
> - Product/platform name **"Travel Rescue"** — the on-demand travel rescue-kit platform (replaces the prior internal codename).
> - Third-party competitor references → generic **"luggage-storage platforms / networks"**.
> - Short-stay rental hosts → **"host partners" / "renting-spot hosts"** (never a third-party brand name).
> - Item brands in the PoC stay fictional stand-ins (Núa Basics, Vesta, Lumen Care) — allowed.

> ### ⚠️ Status update — 2026-06-15
> This 2026-06-14 file tracks the **expansion** phases (E–I) only and is now **superseded** by the
> full status in **[`../ROADMAP.md`](../ROADMAP.md)**, which adds the entire **v2 Revision (R1–R12)**
> (node/trust model, sealed custody chain, modular rent/keep pricing, Kit Protection, feature flags)
> plus walkthrough videos, licensing/ownership docs, and the public mocked demo. Net change since this
> file was written: **Phase H (docs) is ✅ done**, Phase I repos advanced well past the versions noted
> below, and Phase G is 🔄 partial. Genuine remaining work (real auth, real payment capture, native
> builds, hardening) lives in `../ROADMAP.md` → **"What remains"**.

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

## Phase H — Documentation (B2B-grade, per repo) — ✅ done
- ✅ H.1 Showcase READMEs across all repos (overview, ecosystem, features, screenshots + **walkthrough videos**, architecture, getting-started, scripts, roadmap status).
- ✅ H.2 **B2B setup guide** (`docs/SETUP.md` per repo) + **30/60/90-day operator playbook** (`ecosystem/docs/LAUNCH-PLAYBOOK.md`).
- ✅ H.3 **Brandable marketing one-pager** (`ecosystem/marketing/onepager.html`, config-block rebrandable).
- ✅ H.4 **Vertical-adaptability note** in the ecosystem docs (engine-family / business-model) — platform adapts on-demand to other multi-sided marketplaces without leaking the full playbook.

## Phase I — New repos/apps (delivered as ZIPs for manual push)
> **2026-06-14 update:** new-repo READMEs upgraded to the house standard (shields badges + embedded screenshot galleries). Final versions: website v0.2.1 · operator-toolkit v0.1.1 · ecosystem v0.3.1 (complete bundle) · internal-ops v0.1.1.

- ✅ I.1 **`travel-rescue-website`** (2026-06-14) — v0.1.0 then **v0.2.0** upgraded to a full conversion landing (search hero, trust metrics, live reviews, delivery/app/comparison sections, city directory, rich footer) closely matching a best-in-class luggage-marketplace layout; brand-clean, builds clean. ZIP.
- ✅ I.2 **`travel-rescue-operator-toolkit`** (2026-06-14, v0.1.0) — Vite+React+TS+Tailwind SPA, **builds clean**: Revenue Estimator (6/12/24-mo P&L + chart + CSV), Data Importer (CSV/TSV→mapped `spots` JSON), Ops Handbook Generator (→ Markdown). White-label via `branding.config.ts`. Screenshots captured. Delivered as ZIP for a new repo.
- ✅ I.3 **`travel-rescue-ecosystem`** (2026-06-14) — **v0.3.0 complete bundle**: `repos/` holds the FULL SOURCE of all 8 repos (deps/build excluded) + `gallery/` + `VERSIONS.md` + docs. (Superseded the v0.1/v0.2 link-only hub.) ZIP.
- ✅ I.4 **`travel-rescue-internal-ops`** (2026-06-14, v0.1.0) — creators' ops: README + release-process, runbooks, support-SOPs, incident-response, on-call, internal-dashboards, security-access. Delivered as ZIP.

## Reference review (from the dog-ID ecosystem, to fold in here)
- Ecosystem hub README pattern (badges, five-app matrix, ASCII architecture, business-model table, white-label section, docs map, roadmap, FAQ, "distribution snapshot").
- Operator toolkit pattern (client-side SPA: revenue estimator → P&L; CSV→admin/marketplace importer; handbook generator; `branding.config.ts`).
- Internal-ops + ecosystem repos as separate distribution/ops surfaces.

---

_Last updated: 2026-06-15 — superseded by `../ROADMAP.md` (adds v2 Revision R1–R12). See the banner up top._
