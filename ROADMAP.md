# ROADMAP / STATUS — Travel Rescue

Canonical status register for the whole ecosystem (the customer repo owns the plan; every other
repo's README "Status & roadmap" points here). Last updated **2026-11-20**.

**Marker:** ✅ done/have · 🔄 partial · ⏳ to build
**Repos:** 🟣 customer · 🔵 admin · 🟠 partner · 🟢 servicer · 🔴 driver · 🌐 all

> **Where we stand (audit, November 2026).** The feature set below is built and demoable, and the
> engines (pricing, fees, custody, state machine) are sound. **It is not safe for real users yet**:
> the backend trusts a user id sent by the client, tenants are not separated, and money and stock
> handling have 69 reproduced defects. Sign-in, payment, QR scanning, live location and push are
> simulated. The full findings and the reasoning are in
> **[`docs/AUDIT-2026-11.md`](docs/AUDIT-2026-11.md)**; the work is the table below.

---

## 🔴 Production blockers — the plan (from the November 2026 audit)

In order. The first two protect everything after them. **Task-level status lives in [`TASKLOG.md`](TASKLOG.md)** (filterable version: [`docs/tasklog.html`](docs/tasklog.html)) — this table is the summary.

| # | Workstream | Status | Done when |
|---|---|---|---|
| 1 | **Identity and access** 🌐 — Convex Auth; caller derived from the session only; tenant and ownership checks on every record; demo sign-in behind a deployment switch; role-grant limits; real encryption for stored keys | ⏳ | The 38 attack tests in `packages/backend/audit-repros/` no longer succeed; no public function takes an identity argument |
| 2 | **Money and state** 🌐 — safe retries; validated inputs; one transition function owning money + stock effects; capped refunds; deposit release; a currency on every price; wallet ledger; scheduled jobs (expiry, overdue, clean-up) | ⏳ | The 72 money tests pass (after five policy choices) |
| 3 | **Payments** 🌐 — Stripe Connect with signed, de-duplicated webhooks; "awaiting payment" with held stock; deposits as card holds. *Lemon Squeezy closes 2027-03-31 and never allowed physical goods — owner decision pending* | ⏳ | A test-mode booking charges, holds, refunds and pays out |
| 4 | **One source** 🌐 — typed backend contract for the other apps; shared code for the three provider apps; Rebound edition, hub and public demo *generated* from the white-label source | ⏳ | A renamed backend function fails the other apps' build; a rebrand is one command |
| 5 | **Upgrades** 🌐 — Expo 58, Next 16, Tailwind 4, Convex 1.51 (+ convex-test), TypeScript 6 → 7; CI + linter on every repo | 🔄 advisories patched 2026-11-20 | Zero advisories; every repo checks itself on push |
| 6 | **Native readiness** 🟣🟠🟢🔴 — maps, location, push, secure storage, camera scanning, photo evidence, payment sheet, offline, store builds | ⏳ | Installable iOS + Android builds that complete a booking |
| 7 | **Interface completion** 🌐 — booking detail with QR, directions, return flow; sizes; delivery address; error/empty states; accessibility; translations wired incl. RTL; admin on small screens + confirmations | 🔄 first fixes 2026-11-20 | The screen tables in `docs/audit/03`–`05` read "complete" |
| 8 | **Operations** 🔵 — admin can set up providers, hosts, spots, stock; moderation; staff off-boarding; a real gate on internal-ops | ⏳ | A market created in admin is bookable in the customer app |

### Added November 2026 — owner requests

After the blockers above. Task-level detail in [`TASKLOG.md`](TASKLOG.md); the reasoning behind the
adoptions is in [`docs/SUPERAPP-REVIEW.md`](docs/SUPERAPP-REVIEW.md).

| # | Workstream | Status | Done when |
|---|---|---|---|
| 16 | **Identity verification** 🌐 — one interface, Sumsub first and Persona second, exactly one active per tenant; who must be verified is a setting per country and role; documents never stored by us | ⏳ | A host completes a Sumsub check in test mode; switching to Persona needs no code change |
| 17 | **Markets: settings and policies by place** 🌐 — every number and rule that differs by country, region, city or zone is a setting with safe bounds; staff scoped to territories; country policy packs; more currencies; tax by rule | ⏳ | Raising a fee for one country changes the next quote there and nowhere else |
| 18 | **Handbook for clients** 🌐 — architecture, every function, every setting, runbooks, and a guide for each thing a client may swap: sign-in methods, payment provider and methods, identity provider, currencies, countries, branding | ⏳ | A developer new to the code adds a currency and swaps a provider from the handbook alone |
| 19 | **Luggage-storage vertical** 🌐 — the inverse flow on the same network (leave bags at a spot), switchable per tenant and place, packaged as rescue-only, storage-only or both; our own design and words | ⏳ | With only storage on, a traveller books, checks in and checks out two bags; with it off, nothing of it appears |
| 20 | **Listing in the Plink super-app** 🌐 — a tile that leads to the store or the website, never the app inside the app; a switch on each side | ⏳ | With both switches on the tile shows for the right country; with either off it is gone |

Also added to existing workstreams from the super-app review: a review board for disputes and risk
checks (2), payment methods per country, card holds and invoices (3), light/dark skins (9), a place
switcher, one search, 360° pages and two-person approval in the console (10), training that unlocks
work (11), bookable placements and a disruption radar (12), personal codes and business accounts (13).

---

## ✅ Shipped — original platform (Phases 0–11, epics E1–E12)

- **Backend & engines** 🌐 — full Convex schema; pure tested engines: reservation state machine,
  pricing, money, geo, **single-active payments provider model (E5)**, **RBAC (E4)**, **fees/payouts
  (E11)**. Live anonymous deploy + seed (Lisbon EUR + London GBP).
- **Customer app** 🟣 — onboarding, guided tours, theme-from-tenant, live map + spots, booking funnel
  + live quote, bookings, profile, notifications, in-app chat + tracking, Maps/Waze (E7), ratings (E12),
  16-language catalogues (RTL).
- **Admin & merchant console** 🔵 — overview, reservations, providers, fees & payouts, payments
  provider selector (E5), integrations/keys (E6), white-label editor (E1), brand portal, markets (E8),
  roles (E4), users, reviews, monetization, audit.
- **Partner / Servicer / Driver** 🟠🟢🔴 — queue + QR handover/return + earnings + walk-in host flow;
  inspection/quality-outcome queue; delivery/pickup legs + navigate + per-leg earnings.
- **Multi-party economy (E10/E11)** 🌐 — handler ≠ returner across regions, driver legs, servicer
  quality gate, `lib/fees.ts` split + `payouts` ledger, provider directory.
- **Expansion (E–I)** 🌐 — de-brand/white-label hardening, P2P renting-spot hosts, B2B setup guides +
  30/60/90-day playbook + marketing one-pager, and the website / operator-toolkit / internal-ops /
  ecosystem repos.

## ✅ Shipped — v2 Revision (R1–R12)

Node + trust model, sealed custody chain, modular pricing, layered on the above. **R1–R3** nodes
(trust tiers: `trusted` may open · `sealed_only` never opens) + seal/custody state machine +
`custodyEvents`; **R4** sealed fulfilment (assemble→seal→stage→dispense→open→return→receive→QC);
**R5** Kit Protection (self-funded discretionary guarantee, never insurance) + Brand Drop + UGC;
**R6** feature flags + deployment shapes A/B/C; **R7** seed v2; **R8** customer Build-your-kit +
custody timeline; **R9** partner node-operator station; **R10** admin v2 consoles (nodes, catalogue,
custody audit, protection claims, deployment); **R11** servicer QC + driver sealed-courier +
walkthrough videos; **R12** licensing/ownership docs + the public mocked demo.

---

## 🔭 Standards & hardening backlog

Mapped against our reference engineering standard (the sibling-ecosystem technical reference). This is
the real "what's left" — grouped by impact. Markers reflect a 2026-06-15 code scan.

### A. Go-live wiring (highest impact)
- ⏳ **Real authentication** 🌐 — Convex Auth (Password / OAuth / Email-OTP / Anonymous) **+ guest→account
  data migration**, replacing the current demo login (`auth.signInDemo`/`signInWithEmail`). Sessions +
  RBAC already exist.
- ⏳ **Real payment capture** 🌐 — see workstream 3 above (Lemon Squeezy is closing; Stripe Connect proposed). Checkout + **deposit
  hold/capture/release**, replacing the demo reserve. The single-provider model, adapters, fees and
  payout ledger are built; needs real keys + **idempotent, signature-verified webhooks** (dedup-guard).
- ⏳ **Native mobile builds** 🟣🟠🟢🔴 — EAS + `react-native-maps` + app-store delivery (today: web exports).

### B. Trust, safety & compliance (raise to standard)
- ✅ Append-only `auditLogs` + audit at privileged sites; ✅ secret handling (`lib/secret.ts`);
  ✅ internal trust boundary — secrets read via an `internalQuery` (`integrations.getSecret`; client
  reads stay masked) + an **internal-only first-owner bootstrap** (`bootstrap.owner`, idempotent).
- ✅ **Block-guard** 🌐 — a block in either direction stops chat (`safety.ts` + `lib/safety`, enforced in `chat.send`).
- ✅ **Report → moderation** — `reports.report/listOpen/resolve` (staff-gated, audited) + a **hidden**
  flag on chat messages (withheld from participants, kept for staff); reviews already had one.
- ✅ **Dispute handling** — a `disputed` reservation **re-opens** its closed chat so both sides resolve
  on the record (`lib/chatState`).
- 🔄 **Edge guards** 🌐 — ✅ per-identifier **auth rate-throttle** (`lib/authThrottle`, on email/staff sign-in);
  ⏳ **CAPTCHA (Turnstile)** on the auth surface.
- ✅ **GDPR** 🌐 — account-deletion **cascade** + anonymised tombstone (keeps the financial ledger) +
  one-click **data export** (`privacy.ts`, token-authenticated).

### C. Money integrity & concurrency
- ✅ Snapshot-at-event pricing frozen on the reservation; ✅ single fee helper (`lib/fees.ts`) +
  `payouts` ledger.
- ✅ **Stock/capacity allocation + guard** — booking decrements the spot's tier capacity with a
  write-time **over-allocation guard** (`lib/inventory`, concurrency-safe); `reservations.cancel`
  restores it. Tiers with no capacity entry stay untracked/unlimited (back-compat).
- ✅ **Chat state gate** — reservation-chat state machine (locked → open → readonly) enforced in
  `chat.send` (`lib/chatState`), alongside the block-guard.
- ✅ **Settlement automation** 🌐 — completing a reservation auto-generates the multi-party payouts via
  the fee engine (`fulfilment.advanceReservation` → `settleReservationParties`, idempotent); the Admin
  "settle" action remains a safe manual trigger.
- ✅ **Provider earnings preview** 🟠🟢🔴 — `payouts.ratePreview` maps a provider's capabilities to the
  tenant `feeConfig` rates (+ an example amount), from the single fee source.

### D. Platform quality & ops
- ✅ Operator-tunable settings (feature flags + config + `feeConfig`, no deploy); ✅ demo-mode fallback
  for external deps (the public mocked demo proves it); ✅ i18n (16 locales + RTL, **QA pass** — provider
  + admin keys filled across every locale) + white-label + Theme Studio.
- 🔄 **internal-ops** — wire live `metrics.read` end-to-end + a **staff auth gate**; optional **AI
  Insights chat** (answers over a metrics bundle assembled under the caller's RBAC).
- ✅ **Testing** — backend **smoke test** (`pnpm --filter @rebound/backend smoke`, 12-point core loop)
  on top of the 46-file vitest/convex-test suite (159 tests) + typecheck; **Playwright app-level e2e**
  (`pnpm test:e2e`, mobile-Chromium over the web export — the boot smoke runs backend-free; the funnel
  specs run against a seeded backend and auto-skip without one; see `apps/customer/e2e/`).
- ✅ **Market scaffolding** 🌐 — `markets.scaffoldMarket` (country + region + starter node topology in
  one call) + the **[`docs/ADD-A-MARKET.md`](docs/ADD-A-MARKET.md)** runbook.
- ✅ **Scale-ready reads** 🌐 — cursor **pagination** (reservations, audit, payouts, reviews, users),
  a **tenant-scoped geohash** bounding-box radius search (`spots.searchByRadius` + `by_tenant_geohash`),
  and **windowed metrics** (`admin.metricsWindowed`, `by_creation_time`); see
  **[`docs/SCALING.md`](docs/SCALING.md)**. **internal-ops** reads live metrics from
  `metrics.opsSnapshot` when `VITE_CONVEX_URL` is set (sample snapshot otherwise).
- ✅ **Docs standard** — `TECHNICAL-REFERENCE`, `ADD-A-MARKET`, `SCALING`, **`BACKEND-CONTRACT`**,
  **`COMPLIANCE`**, **`BACKUP`** + DRAFT **`legal/TERMS`** & **`legal/PRIVACY`** (lawyer sign-off pending).

---

## Per-repo status

| Repo | Ver | State | Roadmap |
|---|---|---|---|
| 🟣 customer | 0.62.0 | demoable; owns the backend; production blockers above | **this file (canonical)** |
| 🔵 admin | 0.14.4 | demoable | README → this file |
| 🟠 partner | 0.9.4 | demoable | README → this file |
| 🟢 servicer | 0.8.4 | demoable | README → this file |
| 🔴 driver | 0.8.4 | demoable | README → this file |
| 🌐 website | 0.5.2 | static; sample proof must be replaced before launch | README → this file |
| 🌐 operator-toolkit | 0.4.2 | client-only; estimator does not match the fee engine | README → this file |
| 🌐 internal-ops | 0.5.4 | no staff gate yet | README → this file |
| 🌐 ecosystem | 0.8.1 | aggregate bundle — **snapshot is stale** (customer 0.42.0) | README → this file |
| 🌐 public-demo | 1.0.1 | public; prebuilt bundle is stale and not fully scrubbed | — |
| 🟣 rebound-ecosystem-bundle | 1.4.0 | branded copy — **has drifted** from the white-label source | — |

## Release & presentation (E9) — ✅ ongoing

Semver per repo; `CHANGELOG.md` current; every push bumps the version + produces a delivered ZIP;
showcase READMEs + screenshots + walkthrough videos across all repos.
