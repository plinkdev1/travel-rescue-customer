# ROADMAP — Travel Rescue

Approved plan for the three-repo ecosystem. Customer app is built **fully**
(Phases 0–3 + customer polish) before the satellites (admin, partner). Each
phase ends in a working, demoable state.

**Status:** ✅ done · 🔄 in progress · ⏳ pending · 🔒 blocked on Convex egress
**Repos:** 🟣 customer · 🟠 partner · 🔵 admin · 🌐 all

---

## Cross-cutting epics (new — fold into every relevant phase)

These are platform-wide capabilities; each lists the repos it touches and its
acceptance.

- **E1 · Complete white-label theming** 🌐 — colours, type, **button shape**, radii, **logo / icon / splash / favicon** all driven by `tenants.theme` (overrides `@rebound/ui` token defaults) at runtime. A client forks and rebrands fast with zero code edits.
  *Done when:* flipping a tenant's theme reskins all three apps (chrome, buttons, splash, favicon) live.
- **E2 · Onboarding** 🌐 — content-driven onboarding carousel per app (`onboardingSlides`), shown on first launch, replayable from settings.
  *Done when:* each app shows branded onboarding seeded from the backend.
- **E3 · Guided tours** 🌐 — driver.js (web) / RN equivalent (mobile) replayable tours from a dedicated **"Guided tours"** page; content authored in Admin (`tours`); users can replay any number of times; we can add tours anytime.
  *Done when:* a user replays ≥2 seeded tours on demand; Admin can create a new tour that appears in-app.
- **E4 · Full RBAC** 🔵 (engine 🌐) — permission catalogue + role resolution (`lib/rbac.ts`, done ✅); Admin UI to manage custom roles; **every** admin mutation guarded by `requirePermission` server-side.
  *Done when:* a scoped role (e.g. merchant) is provably denied admin-only actions, UI + server.
- **E5 · Payments — Merchant of Record** 🌐 — **Lemon Squeezy** is the principal processor + MoR (tax, fraud, subscriptions, discount codes, affiliates/referrals). **Stripe** & **PayPal** are optional. **Exactly one active provider per tenant** (mutual exclusion, `assertSinglePaymentProvider`, done ✅) to avoid duplicate payouts. Provider adapters behind one interface.
  *Done when:* a tenant switches provider in Admin (radio), checkout + deposit + refund route through the active provider only; LS subscriptions/discounts/referrals work.
- **E6 · Integrations / API-keys tab** 🔵 — Admin tab where B2B clients enter **all** third-party keys (payments, maps, email, push, AI agents) into `integrations`; secrets encrypted, read server-side only; no keys in code.
  *Done when:* setting a key in Admin makes the corresponding feature live without a redeploy.
- **E7 · Maps / Waze choice** 🟣🟠 — user setting to pick **Google Maps** or **Waze** for directions; deep-links accordingly.
  *Done when:* toggling the setting changes the directions deep-link target on device.
- **E8 · Geofenced countries & regions** 🔵 — Admin adds countries (toggle on/off, `countries`) and cities/regions with **polygonal geofences** (`serviceRegions.geofence`) on demand.
  *Done when:* Admin enables a new country + draws a region polygon; the customer app surfaces it.
- **E9 · Release & presentation workflow** 🌐 — every push is versioned (semver); a **versioned ZIP** is produced + delivered; **UI screenshots** captured once UI exists; **showcase-grade READMEs** kept current across all three repos.
  *Done when:* each tagged version has a ZIP + screenshots + an updated README.
- **E10 · Provider taxonomy & multi-party fulfilment** 🌐 — provider types (**spot / agent / driver / servicer**) with capabilities chosen at signup; the **handler ≠ returner** model (collect in city A, return in city B); driver delivery/pickup legs; servicer **quality gate** (laundered→circulation / recycle / dispose / return-to-brand). See `docs/ECOSYSTEM-FLOWS.md`.
  *Done when:* a kit is handed over by one party, returned to another in a different region, serviced with an outcome, and every party is recorded. **(backend ✅; provider apps in progress)**
- **E11 · Fee / payout engine + Admin config** 🌐 — pure `lib/fees.ts` splits the rental across handler/returner/delivery/pickup/storage/servicer/platform/brand; every rate is tenant-editable in **Admin → Fees & payouts** (bps or flat); a `payouts` ledger records who earns what.
  *Done when:* changing a rate in Admin changes the computed payouts; the ledger shows per-role payouts. **✅**
- **E12 · Ratings & provider choice** 🟣 — the customer **chooses** collect/return/delivery point (ranked by distance/rating/availability); spots, **drivers** and **servicers** are rated on **separate** dimensions.
  *Done when:* a customer picks a handover spot + a delivery driver, and rates the driver independently of the spot. **(schema ✅; customer UI pending)**

---

## Phase 0 — Foundation & backend 🟣

- ✅ Workspace (pnpm + Turbo, publishable-package layout) + offline Convex toolchain (`convex-test`).
- ✅ Full domain schema (§6 + epics): tenancy/theming, catalogue, reservations, payments, **integrations, countries, roles, tours, onboardingSlides, subscriptions, discountCodes, referrals**, geofence.
- ✅ Pure tested engines: reservation state machine, pricing, money, geo, **payments provider model (E5)**, **RBAC (E4)**.
- ✅ Shared packages `@rebound/ui` (tokens), `@rebound/i18n` (EN), `@rebound/config`.
- ✅ Seed (Lisbon EUR + London GBP): tenant w/ LS MoR + theme + enabled countries, 4 tiers, 5 brands, catalogue, ~24 spots, 5 users, 4 reservations across states, kits, reviews, tours, onboarding, integrations, discount, referral, geofences.
- ✅ Live deploy (anonymous Convex) + `seed:run` run for real → Lisbon + London populated; real codegen owns `_generated`.
- ⏳ Convex Auth (Google/Apple/Facebook/email) + one-tap demo login + tenant theming wiring — **next**.

## Phase 1 — Customer: browse & funnel 🟣 *(no payment)* — ✅ shipped (v0.3.0)

- ✅ `ThemeProvider` from tenant config (E1); onboarding (E2); design-system components (§5.4).
- ✅ Backend read API: `regions.list`, `catalogue.listTiers`+contents, `spots.nearby` (distance/walk/availability/open-now), `reservations.priceQuote`, `content.onboarding/tours`, `reviews.listForSubject`.
- ✅ Home (real Leaflet map + bottom sheet + dynamic sections), location switch, Spot detail, How-it-works.
- ✅ Booking funnel (calendar → tier → live price quote review). **Guided-tours page (E3)** + Maps/Waze setting (E7).
  *Done:* a guest browses Lisbon/London → priced review at luggage-storage platforms parity; onboarding + tours replayable. Screenshots in `docs/screenshots/`.
- ⏳ Native (react-native-maps) map + on-device build (web export is the current demo surface).

## Phase 2 — Customer: auth, payments, confirmation, notifications 🟣

- ⏳ Convex Auth gate (Google/Apple/FB/email) + one-tap demo login.
- ⏳ **Payments via active provider (E5)** — Lemon Squeezy checkout (MoR) by default; deposit hold/release; Kit Protection; wallet credit; **discount codes + referrals (E5)**. Confirmation + QR.
- ⏳ Push opt-in + Expo push + Resend email; Bookings; Profile (languages, refer & earn, **Maps/Waze choice E7**).
  *Done when:* the customer half of the §13.3 loop works on the live demo via the active provider.

## Phase 3 — Customer: real-time 🟣

- ⏳ Live agent tracking + ETA; in-app chat; handover/return QR + state transitions; deposit release; reviews.
  *Done when:* an active reservation shows a moving agent + chat, returnable + reviewable, no refresh.

## Phase C-Polish — Customer "done" milestone 🟣 *(pause for review)*

- ⏳ PT locale (+1–2), empty/error/offline states, demo reset + "Demo mode" banner, **web export shareable URL**, showcase README + screenshots (E9).

## Phase 4 — Admin + Merchant web 🔵

- ⏳ Publish + consume `@rebound/api`; **full RBAC UI + enforcement (E4)**.
- ⏳ Overview KPIs; reservations table+detail (refund / deposit capture-release / override / dispute).
- ⏳ CRUD: spots, tiers, catalogue, brands; **countries + geofenced regions (E8)**.
- ⏳ **Integrations / API-keys tab (E6)**; **payments provider selector + MoR config (E5)**; **theming / white-label editor (E1)**; **tours authoring (E3)**; onboarding content (E2).
- ⏳ Reviews moderation, payouts, audit logs; **merchant portal** (catalogue contribution + sponsored analytics).
  *Done when:* the admin half of §13.3 works; provider switch + a key change + a theme change all take effect live.

## Phase 5 — Partner (storage/agent) app 🟠

- ⏳ Onboarding (E2) + tours (E3) + theme (E1); queue; accept/decline; scan QR handover/return + inspection.
- ⏳ Delivery mode + live location broadcast + chat; **Maps/Waze navigation (E7)**; inventory/servicing; earnings.
  *Done when:* an agent fulfils a delivery the customer app tracks live, and processes a return that releases the deposit.

## Phase 6 — Cross-surface hardening 🌐

- ⏳ Full §13.3 loop across all three apps; more locales; **white-label tenant demo (E1)** + a feature flag reskinning live; perf/a11y; Sentry quiet; final demo script + shareable links + final READMEs/screenshots (E9).
  *Done when:* all §15 acceptance criteria pass for all surfaces.

---

## Phase 7 — Multi-party economy (E10/E11) 🌐 — backend ✅

- ✅ Schema: provider profiles, reservation parties (handler/returner/return-region/drivers), `payouts`, service-job outcomes, driver/servicer roles + reviews.
- ✅ `lib/fees.ts` payout engine (tested) + seed economics (handler Lisbon → returner London → serviced; payouts).
- ✅ Admin **Fees & payouts** (editable rates + ledger) + **Providers** directory.
- ⏳ Auto-generate payouts on reservation completion + settlement statuses; servicer/driver assignment flows.

## Phase 8 — Customer choice & ratings (E12) 🟣

- ⏳ Customer chooses handover spot / return point / delivery driver (ranked lists); separate rating flows for spot vs driver vs servicer; "where to return (home city)" picker in the funnel.

## Phase 9 — Partner provider-types 🟠

- ⏳ Signup chooses **spot vs agent** + capabilities (handover/intake/storage/delivery); per-capability earnings; storage/inventory + intake (returner) flow + QR return → triggers servicing.

## Phase 10 — Servicer app 🟢 *(new repo: `travel-rescue-servicer`)* — ✅ v0.1.0

- ✅ Maintenance queue, inspect returned kits, set outcome (launder/recycle/dispose/return-to-brand) + quality pass, servicing earnings. Onboarding + tours + theme. Delivered as ZIP + `docs/NEW-REPOS-SETUP.md`.

## Phase 11 — Driver app 🔴 *(new repo: `travel-rescue-driver`)* — ✅ v0.1.0

- ✅ Ride-hailing-style: available delivery/pickup legs, accept, navigate (Maps/Waze), live broadcast + map, per-leg earnings, chat. Onboarding + tours + theme. Delivered as ZIP + setup template.

## Carried over (earlier phases, still pending)

- ⏳ Convex **Auth** (Google/Apple/Facebook/email + one-tap demo) replacing demo-mode actors.
- ⏳ Real **Lemon Squeezy checkout** (deposit hold/capture/release) replacing the demo reserve.
- ⏳ Customer **live-tracking screen** (consumes the driver/agent broadcasts + chat) to complete the §13.3 loop visually.
- ⏳ PT i18n switching; partner tours page; native (react-native-maps) builds.

## Release & presentation workflow (E9)

- **Versioning:** semver in each repo's root `package.json`; tag `vX.Y.Z`; `CHANGELOG.md` per repo.
- **On each push to a branch/main:** bump version, run `scripts/make-release.sh` → `releases/<repo>-vX.Y.Z.zip` (delivered to the reviewer), capture UI screenshots once UI exists, refresh the README.
- **READMEs:** showcase-grade and cohesive across all three repos (overview, ecosystem, features, screenshots, architecture, getting-started, scripts) — house style for the B2B product line.
