# ROADMAP / STATUS — Travel Rescue

Status of the whole ecosystem (canonical repo owns the plan). Last updated **2026-06-15**.

**Status:** ✅ done · 🔄 partial · ⏳ not started
**Repos:** 🟣 customer · 🔵 admin · 🟠 partner · 🟢 servicer · 🔴 driver · 🌐 all

> **TL;DR — where we stand.** The original product plan (Phases 0–11 + epics E1–E12) is **built and
> demoable**, and a full **v2 Revision (R1–R12)** was built on top of it — node/trust model, sealed
> custody chain, modular rent/keep pricing, Kit Protection, feature flags, plus walkthrough videos,
> licensing/ownership docs, and a public mocked demo. **130 backend tests pass.** Every surface runs
> on a live local Convex deployment with seed data and a shareable web export.
>
> **What's genuinely left is "go-live" wiring, not new features** — see
> [What remains](#what-remains--productionization). In feature terms the product is complete; to
> launch commercially it needs real auth, real payment capture, native app builds, and hardening.

---

## ✅ Shipped — original platform (Phases 0–11, epics E1–E12)

- **Backend & engines** 🌐 — full Convex schema (tenancy/theming, catalogue, reservations, payments,
  integrations, countries, roles, tours, onboarding, subscriptions, discounts, referrals, geofence);
  pure tested engines: reservation state machine, pricing, money, geo, **payments provider model
  (single active provider, E5)**, **RBAC (E4)**, **fees/payouts (E11)**. Live anonymous deploy + seed.
- **Customer app** 🟣 — onboarding (E2), guided tours (E3), theme from tenant (E1), live Leaflet map +
  spots, spot detail, booking funnel + live quote, bookings, profile, notifications, in-app chat +
  tracking screen, Maps/Waze setting (E7), rate flows (E12). 16-language catalogues (RTL).
- **Admin & Merchant console** 🔵 — overview KPIs, reservations, providers, **fees & payouts**,
  **payments provider selector (E5)**, **integrations/keys tab (E6)**, **white-label editor (E1)**,
  brand portal, **markets/countries (E8)**, **roles (E4)**, users, reviews, monetization, audit.
- **Partner app** 🟠 — queue, accept/fulfil via the reservation state machine, QR handover/return,
  earnings, settings, **walk-in / host "lost-phone-too" flow (Phase F)**.
- **Servicer app** 🟢 & **Driver app** 🔴 — inspection/quality-outcome queue + earnings; delivery/pickup
  legs, navigate, per-leg earnings.
- **Multi-party economy (E10/E11)** 🌐 — handler ≠ returner across regions, driver legs, servicer
  quality gate, `lib/fees.ts` split + `payouts` ledger, provider directory.
- **Expansion (Phases E–I)** 🌐 — de-brand/white-label hardening, P2P renting-spot hosts, B2B setup
  guides + 30/60/90-day playbook + marketing one-pager, and the satellite repos: **website**,
  **operator-toolkit**, **internal-ops**, and the **ecosystem** bundle.

## ✅ Shipped — v2 Revision (R1–R12)

A node + trust model with a sealed custody chain and modular pricing, layered onto the above.

- **R1–R3 · Node & trust + seal lifecycle** — `nodes` (supersede spots): trust tiers (`trusted` may
  open · `sealed_only` never opens), roles, capacity; seal/custody state machine + `custodyEvents`
  evidence chain; reservation lifecycle extended (`assigned_kit`/`staged`/`dispensed`/
  `returned_sealed`/`qc`).
- **R4 · Sealed-custody fulfilment** — assemble → seal → stage → dispense → openByCustomer →
  return → receive → QC, each hop writing a custody event; trusted-only opening enforced.
- **R5 · Protection + Brand Drop + UGC** — Kit Protection as a **self-funded discretionary guarantee
  (never insurance)**; Brand Drop items; post-rescue UGC share + reward.
- **R6 · Feature flags + deployment shapes A/B/C** — flip the supply topology + modes with no code change.
- **R7 · Seed v2** — nodes, kit SKUs, component pricing, protection plan, pre-sealed stock, feature config.
- **R8 · Customer v2** — **Build-your-kit** (tier · size · mode, per-component rent/keep + auto-buyout,
  Kit Protection) + **custody & seal timeline** on tracking.
- **R9 · Partner v2** — node-operator **station** (sealed dispense/receive, the never-open rule).
- **R10 · Admin v2** — **Nodes & trust**, **Catalogue & pricing**, **Custody audit**, **Protection
  claims**, **Deployment & features** consoles.
- **R11 · Satellites v2 + media** — servicer = **QC inspector**, driver = **sealed-custody courier**;
  **walkthrough videos** for all surfaces (`docs/videos/`).
- **R12 · Packaging** — **licensing & ownership** docs across every repo (vendor-retained IP +
  perpetual client license); the **public mocked demo** (`travel-rescue-public-demo`).

---

## What remains — productionization

These are **go-live** items, not feature gaps. The product demos end-to-end today; this is the work to
run it commercially with real money and on real devices.

- ⏳ **Real authentication** 🌐 — wire **Convex Auth** (Google / Apple / Facebook / email) to replace
  the current **demo-mode login** (`auth.signInDemo` / `signInWithEmail`). The actor/session plumbing
  and RBAC already exist; this swaps the identity provider in.
- ⏳ **Real payment capture** 🌐 — connect **Lemon Squeezy** (MoR) / Stripe / PayPal live checkout +
  **deposit hold / capture / release** to replace the demo "reserve". The single-active-provider model,
  adapters, fees, and payout ledger are already built; this is real-key integration + webhooks.
- ⏳ **Native mobile builds** 🟣🟠🟢🔴 — EAS/native packaging with `react-native-maps` and app-store
  delivery. Today the apps ship as **web exports** (the shareable demo surface).
- 🔄 **Settlement automation** 🌐 — auto-generate payouts on reservation completion + settlement
  statuses (the ledger + internal-ops settlements view exist; automation/cron is the gap).
- 🔄 **Provider earnings preview** 🟠🟢🔴 — per-capability rate preview in each app read from tenant
  `feeConfig` (earnings already surface from the ledger).
- ⏳ **Production hardening** 🌐 — perf/a11y pass, Sentry, deeper live i18n switching, and the deferred
  internal-only rename (`@rebound/*` scope · `rebound-*` storage keys · tenant slug).

## Release & presentation (E9) — ✅ ongoing

Semver per repo; `CHANGELOG.md` current; every push bumps the version + produces a delivered ZIP
(`scripts/make-release.sh`); showcase-grade READMEs + screenshots + walkthrough videos across all repos.
