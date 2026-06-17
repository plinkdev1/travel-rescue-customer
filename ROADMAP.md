# ROADMAP / STATUS — Travel Rescue

Canonical status register for the whole ecosystem (the customer repo owns the plan; every other
repo's README "Status & roadmap" points here). Last updated **2026-06-15**.

**Marker:** ✅ done/have · 🔄 partial · ⏳ to build
**Repos:** 🟣 customer · 🔵 admin · 🟠 partner · 🟢 servicer · 🔴 driver · 🌐 all

> **TL;DR — where we stand.** The product plan (Phases 0–11 + epics E1–E12) is **built and demoable**,
> and a full **v2 Revision (R1–R12)** was built on top — node/trust model, sealed custody chain,
> modular rent/keep pricing, Kit Protection, feature flags — plus walkthrough videos, licensing/
> ownership docs, and a public mocked demo. **34 backend test files / ~130 assertions pass.** Every
> surface runs on a live local Convex deployment with seed data.
>
> **In feature terms it's complete.** What's left is two things: (1) **go-live wiring** — real auth,
> real payment capture, native app builds; and (2) **raising it to the engineering standard** of our
> sibling ecosystem — a trust/safety/compliance suite (block-guard, CAPTCHA, auth-throttle, GDPR
> cascade+export), settlement automation, e2e tests, and the docs standard. Full list below.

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
- ⏳ **Real payment capture** 🌐 — live Lemon Squeezy (MoR) / Stripe / PayPal checkout + **deposit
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
| 🟣 customer | 0.44.0 | feature-complete PoC (owns backend) | **this file (canonical)** |
| 🔵 admin | 0.14.0 | feature-complete PoC | README → this file |
| 🟠 partner | 0.9.0 | feature-complete PoC | README → this file |
| 🟢 servicer | 0.8.0 | feature-complete PoC | README → this file |
| 🔴 driver | 0.8.0 | feature-complete PoC | README → this file |
| 🌐 website | 0.5.0 | complete (static) | README → this file |
| 🌐 operator-toolkit | 0.4.0 | complete (client-only) | README → this file |
| 🌐 internal-ops | 0.5.0 | complete; live metrics 🔄 | README → this file |
| 🌐 ecosystem | 0.8.0 | aggregate bundle | README → this file |

## Release & presentation (E9) — ✅ ongoing

Semver per repo; `CHANGELOG.md` current; every push bumps the version + produces a delivered ZIP;
showcase READMEs + screenshots + walkthrough videos across all repos.
