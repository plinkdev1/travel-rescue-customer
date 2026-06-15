<div align="center">

# Travel Rescue — Customer App & Platform Backend

### *luggage-storage platforms holds your bags. Travel Rescue gets you back on your feet when they're gone.*

On-demand rental of pre-packed **emergency "rescue kit" bags** for travellers who lose
access to their belongings — the strategic inverse of a luggage-storage network.

![Status](https://img.shields.io/badge/status-Phase%201%20%E2%80%94%20customer%20app%20(live%20demo)-5B52F0)
![Tests](https://img.shields.io/badge/tests-40%20passing-1E8A5F)
![Backend](https://img.shields.io/badge/backend-Convex-4F46E5)
![Mobile](https://img.shields.io/badge/mobile-Expo%20%2B%20React%20Native-000020)
![Payments](https://img.shields.io/badge/payments-Lemon%20Squeezy%20(MoR)-FFC233)
![License](https://img.shields.io/badge/license-Proprietary-16161A)

</div>

> **This is the canonical repo** of a three-app ecosystem. It **owns and deploys the Convex
> backend** and **publishes the shared contract** (`@rebound/api`) the other two apps consume.

---

## Table of contents

- [Overview](#overview)
- [The ecosystem](#the-ecosystem)
- [Features](#features)
- [Screenshots](#screenshots)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Data model highlights](#data-model-highlights)
- [White-label & theming](#white-label--theming)
- [Payments — Merchant of Record](#payments--merchant-of-record)
- [Access control (RBAC)](#access-control-rbac)
- [Getting started](#getting-started)
- [Scripts](#scripts)
- [Testing](#testing)
- [Roadmap](#roadmap)
- [License](#license)

## Overview

Travellers regularly lose access to their belongings mid-trip — theft, mugging, lost or
delayed luggage, being stranded. **Travel Rescue** lets them open the app, find a nearby **spot**
(partner café/shop/hotel/locker, or an operated point) or request **delivery**, pick a
**tier** of essentials (clothes, footwear, hygiene, a bag), and be back on their feet in
minutes. They use the kit, then return it.

luggage-storage platforms uses existing local infrastructure to let you *drop bags off*; Travel Rescue uses the
**same network shape, reversed**, to *hand kits out* — a natural new vertical and a credible
strategic companion for the wider luggage-storage category.

The platform is **multi-tenant and white-label from day one**: the luggage-rescue vertical
ships live and seeded, while a clothing brand, a pure-logistics client, or a re-skinned
partner can all be expressed through tenant config — no code fork required.

## The ecosystem

| App | Persona | Platform | Repo | Role |
|-----|---------|----------|------|------|
| **Customer** | Traveller in need | Expo (iOS/Android/web) | **this repo** | **Canonical** — owns + deploys Convex, publishes `@rebound/api` |
| **Partner** | Spots / agents (handover, intake, storage) | Expo (mobile) | `travel-rescue-partner` | Satellite client |
| **Admin + Merchant** | Platform ops + brand partners | Next.js (web) | `travel-rescue-admin` | Satellite client |
| **Servicer** | Maintenance (launder / repair / recycle) | Expo (mobile) | `travel-rescue-servicer` | Satellite client |
| **Driver** | Ride-hailing delivery / pickup legs | Expo (mobile) | `travel-rescue-driver` | Satellite client |

All five talk to **one Convex backend** (one-backend, many-apps marketplace model). The multi-party economy
(handler ≠ returner, drivers, servicers, configurable fees/payouts) is specced in
[`docs/ECOSYSTEM-FLOWS.md`](./docs/ECOSYSTEM-FLOWS.md).

## Features

**Customer experience**
- 🗺️ Map-first discovery with custom kit-bag markers, clustering, and a draggable bottom sheet
- 🧳 Tiered rescue kits (Essentials → Luxury) with per-item variations & sponsored-brand placement
- 📅 luggage-storage platforms-parity booking funnel: date-range calendar, tier select, pickup **or** live-tracked delivery
- 💳 Price quote → checkout → refundable deposit → confirmation + QR handover
- 📍 Live agent tracking + in-app chat, returns, ratings & reviews
- 🔔 Push + email + in-app notifications · ♻️ favourites · 🎁 refer & earn

**Platform (multi-tenant, white-label)**
- 🎨 **Complete white-label theming** — colours, type, button shape, logo/icon/splash/favicon
- 🧭 **Onboarding** + replayable **guided tours** (content-driven, authored in Admin)
- 🔐 **Full RBAC** — permission catalogue, system + custom roles, server-side enforcement
- 💰 **Merchant-of-Record payments** via Lemon Squeezy (+ optional Stripe / PayPal, mutually exclusive)
- 🔑 **Admin-managed integrations** — clients enter their own API keys (no code edits)
- 🌍 **Geofenced markets** — add countries (toggles) + cities/regions with polygons on demand
- 🌐 **i18n — 16 languages live** with a runtime switcher (en, es, pt-PT, pt-BR, fr, de, it, nl, sv, pl, tr, ru, **ar** RTL, ja, ko, zh) · 🧭 Google Maps **or** Waze directions

## Screenshots

> Captured from the **Expo web export running against the live Convex backend** (real seeded
> Lisbon data) via Playwright — `node scripts/capture-customer.mjs`. Visual target is feel
> parity with the reference screens in [`demodocs/`](./demodocs).

| Onboarding | Map home | Spot detail |
|:---:|:---:|:---:|
| <img src="./docs/screenshots/01-onboarding.png" width="240" /> | <img src="./docs/screenshots/02-home.png" width="240" /> | <img src="./docs/screenshots/03-spot-detail.png" width="240" /> |
| **Booking · dates** | **Booking · tier** | **Booking · review** |
| <img src="./docs/screenshots/04-book-dates.png" width="240" /> | <img src="./docs/screenshots/05-book-tier.png" width="240" /> | <img src="./docs/screenshots/06-book-review.png" width="240" /> |
| **Bookings** | **Profile** | **Delivery** |
| <img src="./docs/screenshots/07-bookings.png" width="240" /> | <img src="./docs/screenshots/08-profile.png" width="240" /> | <img src="./docs/screenshots/09-delivery.png" width="240" /> |
| **Guided tours** | **Tour replay** | **Settings (Maps/Waze)** |
| <img src="./docs/screenshots/10-tours.png" width="240" /> | <img src="./docs/screenshots/11-tour-overlay.png" width="240" /> | <img src="./docs/screenshots/12-settings.png" width="240" /> |
| **Live tracking (§13.3 loop)** | **Rate your trip** | **Sign in (white-label, key-driven)** |
| <img src="./docs/screenshots/13-track.png" width="240" /> | <img src="./docs/screenshots/14-rate.png" width="240" /> | <img src="./docs/screenshots/15-signin.png" width="240" /> |
| **16 languages (switcher)** | **Home · Español** | **Home · 日本語** |
| <img src="./docs/screenshots/16-languages.png" width="240" /> | <img src="./docs/screenshots/17-home-es.png" width="240" /> | <img src="./docs/screenshots/18-home-ja.png" width="240" /> |

Design tokens (the luggage-storage platforms-adjacent indigo system) live in
[`packages/ui/src/tokens.ts`](./packages/ui/src/tokens.ts); a tenant overrides any subset via
`tenants.theme` at runtime.

| Token | Value | Usage |
|-------|-------|-------|
| `brand/primary` | `#4F46E5` | App chrome, primary fills |
| `brand/cta` | `#5B52F0` | Primary pill buttons |
| `accent/plum` | `#5C1A46` | Promo ribbons, review headers |
| `surface/lavender` | `#ECEAFE` | Soft cards, sheets, marker halos |

## Tech stack

- **Backend / DB:** [Convex](https://convex.dev) — schema, queries/mutations/actions, real-time subscriptions, scheduling, file storage, Convex Auth
- **Mobile:** React Native + [Expo](https://expo.dev) + Expo Router (web export for a shareable demo)
- **Web (admin):** Next.js App Router + Tailwind + shadcn/ui
- **Payments:** Lemon Squeezy (Merchant of Record) · Stripe · PayPal — one active per tenant
- **Maps:** Google Maps + Places (Waze deep-link option) · **Notifications:** Expo Push + Resend
- **i18n:** i18next · **State:** Zustand (Convex is the server-state source of truth)
- **Tooling:** pnpm workspaces + Turborepo · Vitest + `convex-test`

## Architecture

```mermaid
flowchart TB
  subgraph C["travel-rescue-customer (canonical)"]
    APP["apps/customer · Expo"]
    BE["packages/backend · Convex<br/>schema · functions · auth"]
    API["packages/api · @rebound/api<br/>(published contract)"]
    UI["packages/ui · tokens"]
    I18N["packages/i18n · EN"]
  end
  ADMIN["travel-rescue-admin · Next.js"]
  PARTNER["travel-rescue-partner · Expo"]

  APP --> BE
  BE --> API
  API -. npm .-> ADMIN
  API -. npm .-> PARTNER
  UI -. npm .-> ADMIN
  UI -. npm .-> PARTNER
  ADMIN --> BE
  PARTNER --> BE
```

The customer repo **rules**: schema changes originate here, are published as a versioned
`@rebound/api`, and the satellites bump the package to stay type-safe.

## Repository layout

```
apps/customer/        Expo app (Phase 1+)
packages/backend/     Convex project — canonical schema, functions, auth, seed
  convex/
    schema.ts         21+ tables (tenancy, catalogue, reservations, payments, RBAC, tours…)
    lib/              pure, tested engines:
      reservationStateMachine.ts  · pricing.ts · money.ts · geo.ts
      payments.ts (Merchant-of-Record model) · rbac.ts (permissions)
    seed.ts           Lisbon + London demo data
packages/ui/          @rebound/ui — design tokens
packages/i18n/        @rebound/i18n — EN canonical catalogue
packages/config/      shared tsconfig base
demodocs/             PRD + luggage-storage platforms reference screenshots (source of truth)
```

## Data model highlights

- **Money** is always integer **minor units** + an explicit `currency` (never floats).
- **Reservations** move through a single source-of-truth [state machine](./packages/backend/convex/lib/reservationStateMachine.ts); every transition is validated and appends a timeline entry.
- **Geo** is `{ lat, lng }` + a `geohash`; regions may carry a polygonal `geofence`.
- **Multi-tenant**: variability is gated behind `tenants.featureFlags` / `fulfillmentModes` / `verticalConfig` rather than over-abstracting the concrete domain.

## White-label & theming

Every app reads its brand from `tenants.theme` at runtime — colour tokens, typography,
**button shape**, and brand assets (wordmark / icon / **splash** / **favicon**).
`@rebound/ui` holds the standalone Travel Rescue defaults; a white-label tenant overrides a subset.
**Fork → set a theme → ship a new brand**, no code changes.

## Payments — Merchant of Record

**Lemon Squeezy** is the principal processor and the **Merchant of Record** (handles tax,
fraud, subscriptions, discount codes, affiliates/referrals). **Stripe** and **PayPal** are
optional alternatives. A hard rule keeps **exactly one active provider per tenant** to avoid
duplicate payouts — see [`lib/payments.ts`](./packages/backend/convex/lib/payments.ts)
(`assertSinglePaymentProvider`). All provider keys are entered by clients in the Admin
**Integrations** tab and stored encrypted — never in code.

## Access control (RBAC)

A permission catalogue + system roles (`admin`, `merchant`, `spot_owner`, `agent`,
`customer`) with tenant-defined custom roles. Every privileged action is guarded
server-side via `requirePermission` — see [`lib/rbac.ts`](./packages/backend/convex/lib/rbac.ts).

## Getting started

> **Standing up your own white-label tenant (B2B)?** Follow [`docs/SETUP.md`](docs/SETUP.md) — clone → brand →
> single payment provider → keys in Admin → markets/fees → deploy. For the rollout cadence, see the
> **30/60/90 Launch Playbook** in the `travel-rescue-ecosystem` bundle. To run the whole 5-app system locally,
> see [`docs/RUN-LOCAL.md`](docs/RUN-LOCAL.md).

```bash
# 1. Install
pnpm install

# 2. Verify the backend offline (no network needed)
pnpm --filter @rebound/backend typecheck
pnpm --filter @rebound/backend test

# 3. Run a live Convex backend (anonymous local deployment — no account needed)
CONVEX_AGENT_MODE=anonymous pnpm --filter @rebound/backend dev   # serves http://127.0.0.1:3210
pnpm --filter @rebound/backend seed                              # populate Lisbon + London

# 4. Run the customer app against it
cd apps/customer
EXPO_PUBLIC_CONVEX_URL=http://127.0.0.1:3210 npx expo start --web
```

> **Network note:** the live backend needs egress to `*.convex.dev` / `*.convex.cloud`
> (Network access → **Custom** + defaults, or **Full**). Until then, development and
> verification run fully offline via `convex-test`.

> **▶️ Run the whole system (all 5 apps + backend, sandbox):** see
> [`docs/RUN-LOCAL.md`](./docs/RUN-LOCAL.md) — one terminal per app, one shared backend, with the
> full **book → deliver → track → service → rate** loop to try.

## Scripts

| Command | Description |
|---------|-------------|
| `pnpm test` | Run all package tests (Vitest + convex-test) |
| `pnpm typecheck` | Type-check all packages |
| `pnpm --filter @rebound/backend dev` | Run Convex (needs egress) |
| `pnpm --filter @rebound/backend seed` | Seed Lisbon + London |
| `cd apps/customer && npx expo export -p web` | Export the customer web build to `dist/` |
| `node scripts/capture-customer.mjs` | Screenshot every screen vs the live backend |
| `pnpm release` | Build a versioned source ZIP into `releases/` |

## Testing

Verification is real even offline: `convex-test` runs Convex functions in an in-memory
backend. The suite covers the reservation state machine, pricing, money/geo, the payments
provider model, RBAC, the customer read API, and an end-to-end seed assertion. **40 tests, all green.**

## Roadmap

See [`ROADMAP.md`](./ROADMAP.md). Sequence: **Phase 0** foundation → **1** browse & funnel →
**2** auth & payments → **3** real-time → **C-polish** → **4** Admin/Merchant → **5** Partner →
**6** cross-surface hardening. Cross-cutting epics (white-label, onboarding, tours, RBAC,
MoR payments, integrations, geofencing, Maps/Waze) are folded into each phase.

## License

Proprietary — © 2026. Brand stand-ins in the public PoC are fictional; no third-party
trademarks or luggage-storage platforms IP are used.

## 🎥 Walkthrough

A screen recording of the main flows is committed at
[`docs/videos/customer-walkthrough.webm`](docs/videos/customer-walkthrough.webm) (648K). GitHub shows a **View raw**
download for `.webm` files — click through to download and play. _(Optional: host it on YouTube/Loom and paste the
link in the table below for an inline player.)_

| Demo | What it shows | Hosted |
|---|---|---|
| **Customer app** | Onboarding → home (live map + spots) → **Build-your-kit** (tier · size · fulfilment mode, per-component rent/keep + buyout, Kit Protection) → **track** (custody & seal trail) → bookings | _(add link)_ |

## 📄 Ownership & license

Proprietary software. Intellectual property is **retained by [Developer]**; **[Client]** holds a
**perpetual license** to run, modify, and deploy it (see [`LICENSE`](LICENSE)). Your deployment, data,
keys, and branding are yours. The builder's involvement ends at handover; ongoing support is a separate,
optional contract. Full statement: [`docs/OWNERSHIP.md`](docs/OWNERSHIP.md).
