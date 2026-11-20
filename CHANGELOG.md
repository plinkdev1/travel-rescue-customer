# Changelog

All notable changes to **Travel Rescue — Customer (canonical)**. Format follows
[Keep a Changelog](https://keepachangelog.com/); versioning is [SemVer](https://semver.org/).

## [0.63.1] — 2026-11-20

Platform — **Convex 1.41 → 1.51 and `convex-test` 0.0.38 → 0.0.73**, upgraded together (the newer test library fails 99 tests on the older Convex). This is the base the new sign-in library needs: deployment-signed access tokens, per-request metadata for rate limits, and typed environment variables in the generated server module. `@convex-dev/auth` 2.1.0 is installed but not yet wired — that is the next step of workstream 1 (identity and access). Backend suite green (180 tests); typecheck clean in all four packages; the local deployment runs on the new version.

## [0.63.0] — 2026-11-20

Task log — **one status register for both ecosystems**: `docs/tasklog/tasklog.json` (16 workstreams, 181 tasks, each with a test for "done", plus the short list of things only the owner can provide) generates `TASKLOG.md` and a filterable, searchable `docs/tasklog.html` (light and dark, phone and desktop). `pnpm tasklog` writes both; `pnpm tasklog --check` fails when they are stale; `node scripts/tasklog.mjs set <id> <status>` updates a task. The plan now also covers the owner's November brief: framework upgrades everywhere, Stripe Connect in place of Lemon Squeezy, eight complete languages, design system and imagery, admin personalisation, brand partnerships, distribution partners (airlines, insurers, hotels) and a generated Rebound edition.

## [0.62.0] — 2026-11-20

Audit + first fixes. **Full audit of both ecosystems** in [`docs/AUDIT-2026-11.md`](docs/AUDIT-2026-11.md), with the five detailed reports under `docs/audit/` and 110 runnable reproductions under `packages/backend/audit-repros/`. `ROADMAP.md`, `CLAUDE.md` and `HANDOFF.md` now state the real position: demoable, not yet safe for real users, eight workstreams to get there.

Customer app — **booking funnel**: the calendar selects a date range again (it collapsed every tap to one day) and draws it as a continuous band with today marked and past days disabled; "Reserved!" appears only when the booking actually succeeded (it used to show on any failure, including a sold-out kit); a second tap can no longer create a second booking; failures show a message the traveller can act on. **Header** fits every phone width for any brand name (one line → two lines → mark only) with 44pt labelled tabs — the Profile tab was off-screen at 390pt. **Statuses**: one shared, type-checked label map for all 15 reservation states (five showed raw codes such as `returned_sealed`). Details: Kit Protection shows its currency, the referral Redeem button is no longer clipped, sign-in lists only providers that work and drops operator-facing text, the success message drops developer copy.

Dependencies — pnpm overrides tightened to patched releases and Vitest moved 3.2 → 4.1: `pnpm audit` **115 advisories (4 critical, 60 high) → 6 (0 critical, 3 high)**; the rest need the Expo upgrade. `convex-test` stays at 0.0.38 (the current release fails 99 tests on Convex 1.41 — upgrade the two together). Backend suite green (180 tests); typecheck clean; web export verified in a browser (13 checks).

## [0.61.0] — 2026-06-17

Testing — **Playwright app-level e2e harness** (`apps/customer/e2e/`). Mobile-Chromium drives the exported web build via a tiny SPA static server (`serve.mjs` + `webServer`). `smoke.spec.ts` runs **backend-free** (boots, mounts `#root`, splash/onboarding renders, no uncaught errors); `funnel.spec.ts` runs against a **seeded backend** (home spots + how-it-works, profile wallet credit, sign-in one-tap demo) and **auto-skips** when none is reachable, so CI stays green without one. Root scripts `test:e2e` / `test:e2e:report`. Validated both ways: backend-up → 5 passed; backend-down → 2 passed + 3 skipped. `@playwright/test` added; `ROADMAP` Testing item marked ✅.

## [0.60.0] — 2026-06-17

i18n QA — **provider + admin keys filled across all 16 locales**. The optional provider-app keys (`yourQueue`, `availableLegs`, `serviceQueue`, `earnings`, `totalEarned`, `profileSettings`, `providerType`, `accept`, `navigate`, `complete`, `noItems`) and admin keys (`aOverview`, `aReservations`, `aIntegrations`, `aPayments`, `aFees`, `aProviders`, `aWhiteLabel`, `aMarkets`, `aRoles`, `aMonetization`, `aAudit`) were previously only in `en`/`es`; they now exist in every locale (ptBR inherits via `...ptPT`). PoC-grade translations, EN canonical. i18n typecheck clean; backend suite green (159 tests).

## [0.59.0] — 2026-06-17

Backend + customer app — **File uploads** (Convex built-in storage, no external bucket): `storage.generateUploadUrl` + `storage.url` + `users.setAvatar`; `avatarStorageId` surfaced in the user projections; the customer **Profile** gets web avatar upload + display. The same flow (generate URL → POST → attach) serves spot/review/custody photos. +1 test (159 total); app + backend typecheck clean.

## [0.58.0] — 2026-06-17

Docs — **docs standard finished**: `docs/BACKEND-CONTRACT.md` (the function surface clients implement against), `docs/COMPLIANCE.md` (GDPR/safety/payments posture mapped to code), `docs/BACKUP.md` (Convex export/restore/seed + DR runbook), and DRAFT `legal/TERMS.md` + `legal/PRIVACY.md` (clearly marked lawyer-sign-off-required). Docs-only.

## [0.57.0] — 2026-06-17

Backend — **opsSnapshot token-gate + observability**. `metrics.opsSnapshot` now takes an optional `token`, enforced only when the deployment sets `OPS_METRICS_TOKEN` (open otherwise → PoC). New **`errorLogs`** table + `lib/observe.logError` (best-effort) + **`admin.listErrorsWindowed`** (windowed, staff-gated error feed). SETUP.md §9 updated. +2 tests (158 total); typecheck clean.

## [0.56.2] — 2026-06-16

Docs/security — **actionable gating guidance for `metrics.opsSnapshot`** placed in the setup sections: **SETUP.md §7** (deploy table now lists internal-ops + a ⚠️ staff-only/security note) and **§9** (go-live checklist item), plus a concrete recipe in `metrics.ts` (requireActor with ANALYTICS_READ, or a shared `token` secret). It's a public aggregate read in the PoC (no PII); must be gated + privately hosted before any public deploy.

## [0.56.1] — 2026-06-16

Docs — mark internal-ops **live metrics** wired: it now reads `metrics.opsSnapshot` when `VITE_CONVEX_URL` is set (sample snapshot otherwise). SCALING.md + ROADMAP updated.

## [0.56.0] — 2026-06-16

Backend — **internal-ops live metrics**: `metrics.opsSnapshot` returns the ops-console Snapshot shape from live data (per-tenant GMV-30d, take rate, active/30d reservations, SLA proxy, rating, deposit disputes, supply counts, market + provider). Public aggregate read for the PoC — gate behind staff auth before exposing the deployment publicly. +1 test (156 total); typecheck clean.

## [0.55.0] — 2026-06-16

Backend — **Scaling round 2**: cursor **pagination** extended to payouts / reviews / users (`admin.list*Paged`); a **tenant-scoped geohash** index (`spots.by_tenant_geohash`) so `searchByRadius` scopes tenant at the index (no in-memory filter); and **windowed metrics** (`admin.metricsWindowed`, built-in `by_creation_time`) for dashboards. SCALING.md updated. +2 tests (155 total); typecheck clean.

## [0.54.0] — 2026-06-16

Backend + docs — **Scaling & market onboarding**: **`markets.scaffoldMarket`** (enable country + create region + starter trusted-hub / sealed-point topology in one call); cursor **pagination** (`admin.listReservationsPaged` / `listAuditLogsPaged`, new `reservations.by_tenant` index); a **geohash bounding-box** radius search (`spots.searchByRadius` + `lib/geo` neighbours/cover). New runbooks **docs/ADD-A-MARKET.md** + **docs/SCALING.md**. +5 tests (153 total); typecheck clean.

## [0.53.0] — 2026-06-16

Customer app — **UI for the new backend capabilities**: **Cancel booking** (bookings, pre-dispense only — restores stock); **GDPR** *Export my data* + *Delete account* (profile, when signed in); and **chat moderation** on the track screen — per-message **Report** / **Block**, the **state-gated composer** (locked → open → readonly), and withheld rendering of hidden messages. Verified: app typecheck clean + rendered against the live backend.

## [0.52.0] — 2026-06-16

Backend — **Stock allocation**: booking now decrements the spot's tier capacity with a write-time **over-allocation guard** (`lib/inventory`, concurrency-safe), and a new **`reservations.cancel`** (owner or staff, pre-dispense only) restores it. Tiers without a capacity entry stay untracked/unlimited (back-compat). +2 tests (148 total); typecheck clean.

## [0.51.0] — 2026-06-16

Docs — **`docs/TECHNICAL-REFERENCE.md`**: the master technical definition of the ecosystem (Convex runtime model, identity/RBAC/trust boundary, money + modular pricing + settlement, the sealed custody/trust subsystem, the safety/compliance guards, realtime/i18n/white-label, cross-repo synchronisms, a reusable pattern catalog + glossary) — the engineering standard for the platform.

## [0.50.0] — 2026-06-16

Backend — **Smoke test**: a 12-point end-to-end pass over the core loop (seed → theme → regions → spots → catalogue → config → auth → quote → booking → bookings list → notifications → payout ledger), runnable via `pnpm --filter @rebound/backend smoke` as a single "is the spine wired?" gate. +1 test (146 total); typecheck clean.

## [0.49.0] — 2026-06-16

Backend — **Provider earnings preview**: `payouts.ratePreview` maps a provider's capabilities + type (handler/returner/delivery/pickup/storage/servicer) to the tenant `feeConfig` rules with an example amount on a sample rental — single fee source, so previews match settlement. +1 test (145 total); typecheck clean.

## [0.48.0] — 2026-06-16

Backend — **Trust-boundary hardening**: integration secrets are resolved server-side only via an **internalQuery** (`integrations.getSecret`) — client reads (`admin.listIntegrations`) stay masked; plus an **internal-only first-owner bootstrap** (`bootstrap.owner`, idempotent) so admin privilege can't be self-granted from a client. +2 tests (144 total); typecheck clean.

## [0.47.0] — 2026-06-15

Backend — **Settlement automation**: completing a reservation now auto-generates the multi-party payouts through the fee engine (`fulfilment.advanceReservation` → `settleReservationParties` on the `completed` transition), idempotently — the Admin "settle" action stays a safe manual trigger. +1 test (142 total); typecheck clean. (Stock/capacity allocation re-scoped as its own feature — capacity is read-only today.)

## [0.46.0] — 2026-06-15

Backend — **Chat moderation & dispute hardening**: a reservation-chat **state-gate** (locked → open → readonly, `lib/chatState`) enforced in `chat.send`; a **dispute re-opens** a closed chat; a **reports** queue (`reports.report/listOpen/resolve`, staff-gated + audited) with a **hidden** flag on chat messages (withheld from participants, kept for staff). New `reports` table + `chatMessages.hidden`. +6 tests (141 total); typecheck clean.

## [0.45.0] — 2026-06-15

Backend — **Trust, Safety & Compliance hardening** (standards backlog): user-to-user **block-guard** (`safety.ts` + `lib/safety`, enforced in `chat.send`), per-identifier **auth rate-throttle** (`lib/authThrottle`, on email/staff sign-in), and **GDPR** self-service **data export + account erasure** (`privacy.ts` — cascade-delete of personal rows, authored-chat scrub, anonymised tombstone that preserves the financial ledger). New `blocks` + `authAttempts` tables. +5 tests (135 total); typecheck clean.

## [0.44.0] — 2026-06-15

Docs: **ROADMAP.md** realigned against the reference engineering standard — adds a **Standards & hardening backlog** (trust/safety/compliance suite, settlement automation, e2e tests, docs standard) on top of the go-live items, with markers calibrated from a code scan. Now the canonical register every repo README points to.

## [0.43.0] — 2026-06-15

Docs: **ROADMAP.md** rewritten to reflect real status — original plan (Phases 0–11 / E1–E12) **and** the v2 Revision (R1–R12) are shipped; remaining work is **productionization** (real auth, real payment capture, native builds, hardening), not features. **EXPANSION-ROADMAP.md** gets a status banner (superseded; Phase H docs ✅).

## [0.42.0] — 2026-06-15

Licensing & ownership: proprietary **LICENSE** (vendor-retained IP + perpetual client license), **docs/OWNERSHIP.md** handover statement, and a README “Ownership & license” section. Placeholders ([Developer]/[Client]) to fill at handover.

## [0.41.0] — 2026-06-15

Revision v2 — Phase R11: walkthrough video (`docs/videos/customer-walkthrough.webm`) + README section.

## [0.40.0] — 2026-06-15

Revision v2 — Phase R11: satellites + ecosystem (seed enablement).

### Added
- Seed: the demo **servicer** is homed at the trusted QC hub (`qc_inspector`), and a **`returned_sealed`**
  reservation lands a `received_sealed` kit at the hub with a short seeded **custody trail** — so the servicer
  QC queue and the admin custody audit demo with real data. `seed.test` updated (6 reservations). **130 tests**.
- Satellite v2 apps ship in their own repos (manual-ZIP): **servicer** v0.6.0 (QC inspector), **driver** v0.6.0
  (sealed-custody courier), **ecosystem** v0.6.0 (v2 flow doc + VERSIONS/README refresh).

## [0.39.0] — 2026-06-15

Revision v2 — Phase R10: admin v2 (nodes / catalogue / custody / protection / deployment) — backend API.

### Added
- **`nodes.create` / `update` / `migrate`** (RBAC `spots:manage`) — node & trust CRUD enforcing the
  `nodeConfigValid` invariant (a sealed-only node may hold only sealed-safe roles); `migrate` is the
  admin-triggered, idempotent spots→nodes backfill.
- **`pricing.listSkus`** + **`pricing.componentPricing`** + **`pricing.setComponentPricing`** (`catalogue:manage`)
  — tenant catalogue + per-component rent/buyout/deposit/replacement editor (money validated as integer minor units).
- **`fulfilment.custodyAudit`** — tenant-wide seal-evidence trail; **`protection.listAll`** — open + decided claims
  enriched for the console. `adminV2.test.ts` (4). **130 tests**, typecheck clean.
- (Satellite `travel-rescue-admin` ships the five matching console pages in its own repo.)

## [0.38.0] — 2026-06-15

Revision v2 — Phase R9: partner app v2 (node-operator station) — backend enablement.

### Added
- **`fulfilment.nodeContext`** — resolves an agent's home node + the actions it's allowed to perform
  (open / dispense / receive / assemble / qc / concierge), applying the same `lib/nodes` trust rules the
  mutations enforce (a `sealed_only` node can never open).
- **`fulfilment.nodeWork`** — role-gated fulfilment work lists at the agent's node (`toAssemble` / `toDispense`
  / `toReceive` / `toQc` / `inQc`), index-driven via `physicalKits.by_node` + `reservations.by_tenant_status`.
- Seed: homes the demo **agent** at a sealed dispense point (caps `dispenser`/`receiver`) and the demo **spot
  owner** at the trusted hub (caps `assembler`/`qc_inspector`), and adds a **staged** reservation so the
  partner station has a real hand-over item. `partnerNode.test.ts` (2). **126 tests**, typecheck clean.
- (Satellite `travel-rescue-partner` ships the matching node-operator station UI + seal scan in its own repo.)

## [0.37.0] — 2026-06-15

Revision v2 — Phase R8: customer app v2 (Build-your-kit + custody timeline).

### Added
- **`pricing.ts`** — `quoteModular` (live modular quote: kit fee + per-component daily + buyout auto-convert +
  refundable deposit + Kit Protection) and `skusForTier`; **`fulfilment.custodyTimeline`** query (the
  seal/integrity trail for a reservation).
- Customer app **`app/kit.tsx`** — Build-your-kit: tier → size → fulfilment mode (gated by the tenant's
  deployment shape via `config.effective`), day stepper, per-component **rent/keep** with live buyout badges,
  **Kit Protection** toggle, and a full price + deposit breakdown. **`components/CustodyTimeline.tsx`** on the
  tracking screen (no-ops for legacy reservations), v2 status labels, and a **Build your kit** home CTA.
- Tests: `pricingV2.test.ts` (2). **124 tests**, backend + app typecheck clean, web export OK.

## [0.36.0] — 2026-06-14

Revision v2 — Phase R7: seed v2 (backend logic-complete).

### Added
- Seed now populates the full v2 model: **spots→nodes migration + a trusted Lisbon hub**, **kit SKUs**
  (S/M/L per tier) + **component pricing** (bag/clothing/footwear per tier), **Brand Drop** items, a
  **Kit Protection plan** (`isInsurance:false`), **pre-sealed stock kits** staged for instant mode, and a
  resolved **feature config** (shape A, all modes). `reset` clears every v2 table. `seedV2.test.ts` (1) +
  updated `nodes.test.ts`. **122 tests**, typecheck clean. **Backend revision R1–R7 complete.**

## [0.35.0] — 2026-06-14

Revision v2 — Phase R6: feature flags + deployment shapes A/B/C.

### Added
- `tenants.featureConfig` + **`lib/featureFlags.ts`** (`resolveFeatureConfig` — defaults + tenant overrides +
  invariants: protection-never-insurance, modes ∩ deployment-shape) + **`config.ts`** (`effective` query +
  `setFeatureConfig` admin mutation). Flipping the deployment shape reconfigures available fulfilment modes
  with no code change. `lib/featureFlags.test.ts` (5) + `config.test.ts` (1). **121 tests**, typecheck clean.

## [0.34.0] — 2026-06-14

Revision v2 — Phase R5: protection guarantee + Brand Drop + UGC.

### Added
- **`protection.ts`** + `protectionPlans`/`protectionClaims` + `lib/protection.ts` — Kit Protection as a
  **self-funded discretionary guarantee** (never insurance): file (gated on opt-in), adjudicate (staff),
  capped wallet payout. **`brandDrop.ts`** + `brandDropItems` (+ `kitSkus.brandDropItemIds`, `brands.ugcOptIn`).
  **`ugc.ts`** + `ugcShares` — idempotent post-rescue share prompt + one-time wallet reward.
  Tests: `lib/protection.test.ts` (3) + `protectionUgc.test.ts` (3). **115 tests**, typecheck clean.

## [0.33.0] — 2026-06-14

Revision v2 — Phase R4: fulfilment + sealed-custody chain.

### Added
- **`fulfilment.ts`** — enqueueAssembly → seal → stage → dispense → openByCustomer → startReturn →
  submitReturn (gated on seal + 2 photos) → receiveAtNode → qcOpen → qcComplete. Each hop writes a
  `custodyEvent`; guards enforce trusted-only opening, dispense/receive role checks, seal-integrity blocking,
  and reservation/kit state-machine transitions. New `assemblyJobs` table; reservation v2 fields;
  `serviceJobs` gains `qc_return`. `fulfilment.test.ts` (2 — full chain + guards). **109 tests**, typecheck clean.

## [0.32.0] — 2026-06-14

Revision v2 — Phase R3: seal lifecycle + custody chain.

### Added
- `physicalKits` seal/custody fields + v2 seal states; new **`custodyEvents`** evidence-chain table.
- `lib/reservationStateMachine.ts` extended to the v2 lifecycle (`assigned_kit`/`staged`/`dispensed`/
  `returned_sealed`/`qc`) — all legacy transitions preserved.
- **`lib/custody.ts`** — pure kit-seal state machine + integrity rule (non-`ok` seal auto-flags) + trust
  guard (opening hops rejected at `sealed_only` nodes). `lib/custody.test.ts` (7). **107 tests**, typecheck clean.

## [0.31.0] — 2026-06-14

Revision v2 — Phase R2: kit SKUs + modular rent/keep pricing.

### Added
- **`kitSkus`** (tier × size × variant) + **`componentPricing`** (bag/clothing/footwear → daily · buyout ·
  deposit · replacement); `tiers.sizes` + `kitItems.isReturnable/componentType/sizeVariations`.
- **`computeModularQuote`** in `lib/pricing.ts` — pure: kit fee + per-component daily + **buyout auto-convert**
  + deposit (returnables only) + optional Kit Protection + credit. Matches the v2 worked example
  (€45 pay / €60 deposit). New `lib/modularPricing.test.ts` (6). Legacy `computeQuote` untouched.
  **100 tests**, typecheck clean.

## [0.30.0] — 2026-06-14

Revision v2 — Phase R1: node & trust model.

### Added
- **`nodes`** table (supersedes `spots`): trust tiers (`trusted` may open contents · `sealed_only` never opens),
  roles (assembly_hub/qc_hub/dispense_point/return_point/locker/concierge), capacity-by-SKU, locker config,
  `legacySpotId` back-ref. Extended provider capabilities (assembler/qc_inspector/dispenser/receiver/courier/
  concierge) + `homeNodeId`.
- **`lib/nodes.ts`** (pure trust/role rules) + **`nodes.ts`** (`nearby`/`list`/`get` + idempotent
  `migrateFromSpots`). `spots` + all current flows untouched. **94 tests** (87+7), typecheck clean.
- **`docs/REVISION-V2.md`** — engineering phase tracker (R1–R12).

## [0.29.3] — 2026-06-14

Phase H — dependency pass (zeroed).

### Changed
- Added uuid override (>=11.1.1) — **verified** via Expo web export + headless runtime smoke (0 uuid/module errors; only expected no-backend network errors). Customer now **0 advisories**. 87 tests green.

## [0.29.2] — 2026-06-14

Phase H — dependency security pass.

### Changed
- Dependency security pass — vitest→3 + pnpm overrides (@xmldom/xmldom, tar, postcss, esbuild, vite). 19→2 advisories (residual: uuid, an Expo-tree transitive only fixed by a breaking uuid@11 major). 87 tests + typecheck green.

## [0.29.1] — 2026-06-14

Phase H — B2B setup guide.

### Added
- **`docs/SETUP.md`** — a "stand up your own white-label tenant" guide (clone → brand → single payment
  provider → keys in Admin → markets/fees/supply → deploy → go-live checklist), linked from the README.
  Complements `docs/RUN-LOCAL.md` (dev) and the ecosystem's 30/60/90 Launch Playbook.

## [0.29.0] — 2026-06-14

Phase G — driver generalization (dispatch engine) + provider earnings parity verified.

### Added
- **`convex/lib/dispatch.ts`** — a pure, vertical-agnostic dispatch taxonomy. The driver surface is modelled
  as a generic on-demand **dispatch engine** (a worker + vehicle accepts an origin→destination leg, moves
  live, earns a fare via the multi-party payout ledger). It ships rescue-kit **delivery** + return **pickup**
  today and documents the same engine extending to **rideshare / parcel / luggage / food** on demand.
- **Capability-gated leg queue** — `driver.legQueue` now only shows a driver the legs their `capabilities`
  allow (delivery vs return pickup); generic/admin callers (no driver) still see all. Each leg view also
  carries a generic `category` + `categoryLabel`. New `convex/lib/dispatch.test.ts` (3 tests).

### Verified
- Multi-party fee/payout parity end-to-end — handler · returner · delivery · pickup · storage · servicer ·
  host · platform · brand all settle through `lib/fees.ts`; **servicer** and **driver** earnings read the
  `payouts` ledger by payee. **87 tests green** (was 84), typecheck clean.

## [0.28.0] — 2026-06-14

Complete competitor-brand sweep (E.4) — zero third-party brand names.

### Changed
- Removed **every** third-party brand reference from the repo: deleted all competitor reference screenshots
  from `demodocs/`, renamed the spec to `demodocs/PRD.md`, and replaced all competitor/positioning brand
  names (luggage-storage rivals, ride-hailing / delivery brands, short-stay-rental brands) in
  README / CONTEXT / PRD / flow docs with generic descriptors. Legitimate integrations we actually use
  (Stripe, PayPal, Convex, Google Maps, Expo, Resend) are kept. 84 tests green.

## [0.27.0] — 2026-06-14

Renting-spot hosts (Phase F backend) — the "lost phone too" play.

### Added
- New **`host`** role (RBAC) + provider type + spot type, and a **`cash`** settlement source for
  host-collected walk-ins. **`host.createWalkInReservation`** lets a short-stay host partner rent a kit to a
  phone-less walk-in traveller (creates a guest identity + confirmed reservation + pickup code; host
  collects payment). The host is the **handler/returner**, so they earn the existing cut via the fee engine
  — platform still nets commission. **`host.myHostInfo`** for the host's screen. Seed: a host partner +
  their 24h rescue point. 3 tests (84 green).

## [0.26.0] — 2026-06-14

De-brand → **Travel Rescue** (white-label hardening, canonical repo).

### Changed
- Product/brand renamed across all user-facing strings, seed, i18n (16 locales), theme, app titles and docs:
  the codename is gone, the platform is **Travel Rescue**. Third-party competitor references → generic
  "luggage-storage platforms"; short-stay host references → "host partners". Demo discount code → `TRAVEL10`.
- Internal-only identifiers (`@rebound/*` package scope, demo `@rebound.app` emails, tenant slug) are
  intentionally deferred (tracked in `docs/EXPANSION-ROADMAP.md` E.3) — not user-facing.
- Added **`docs/EXPANSION-ROADMAP.md`** — the status-tracked plan for the full platform expansion. 81 tests green.

## [0.25.0] — 2026-06-14

Event-driven notifications.

### Added
- `lib/notify.ts` helper; notifications now fire on real events instead of only the seed:
  **booking** (`createReservation` → "Reservation confirmed"), **status changes**
  (`partner.advanceStatus` → dispatched / handed over / return received / trip complete), and **driver legs**
  (`driver.completeLeg` → kit delivered / return collected). Push + email channels deliver once those keys
  are set in Admin. +1 test. **81 green.**

## [0.24.0] — 2026-06-14

Customer app fully session-aware.

### Changed
- The remaining customer screens (**Bookings, Booking funnel, Track, Rate**) now resolve identity through
  `useMe()` (the `auth.currentUser` session, falling back to the demo traveller pre-sign-in) instead of
  querying the demo customer directly. A signed-in (admin-provisioned) customer now runs the whole app as
  themselves; the one-tap demo keeps the data-rich sandbox.

## [0.23.0] — 2026-06-14

Reviews moderation (Phase 4).

### Added
- Reviews gain a `hidden` flag. **`admin.listReviews` / `admin.moderateReview`** (RBAC `reviews:moderate`)
  let a moderator hide/restore any review; hidden reviews are **excluded from customer-facing reads**
  (`reviews.listForSubject` + `spots.get`). +1 test (hide removes it from customer counts, restore brings it
  back, customer denied). **80 green.**

### Ecosystem
- **`travel-rescue-admin` v0.10.0** — Reviews moderation page.

## [0.22.0] — 2026-06-14

Merchant/brand portal backend + permission-scoped console (Phase 4).

### Added
- **`admin.brandPortal`** (RBAC `brand:portal`) — a merchant's owned brands, their catalogue items, and
  sponsored analytics (placements = reservations featuring their items, gross featured, and the brand's
  revenue share via `feeConfig.brandShareBps`). Admins/owners see all brands.
- **`auth.currentUser` now returns a `permissions` hint** (from the actor's roles) so the console can scope
  its navigation to what the signed-in actor can use — server still enforces every action.
- 2 new tests (brand portal data + RBAC denial; permission hint wildcard vs scoped). **79 green.**

### Ecosystem
- **`travel-rescue-admin` v0.9.0** — Brand portal page + permission-filtered sidebar (a merchant sees only
  their portal).

## [0.21.0] — 2026-06-14

No self-signup — accounts are admin-provisioned only (closed B2B model).

### Changed
- **`auth.signInWithEmail` logs in an EXISTING account only** — no account is ever created at sign-in.
  Unknown emails are rejected (`NO_ACCOUNT`). The customer sign-in screen surfaces "ask your administrator"
  and states there is no self-signup.

### Added
- **`owner` system role** (tenant/client owner — superadmin, full permissions) in the schema + RBAC.
- **`admin.createUser` / `admin.listUsers`** (RBAC `users:manage`) — admins/owners provision accounts one
  by one with chosen roles; duplicate emails rejected; provisioned users then sign in by email.
- 1 new test (provisioning + sign-in + RBAC denial); email test now asserts existing-only. **77 green.**

### Ecosystem
- **`travel-rescue-admin` v0.8.0** — "Users & access" page (account list + create-account form).

## [0.20.0] — 2026-06-14

Provider notifications (seed) — notifications centre extends to the provider surface.

### Added
- Seed now creates **provider notifications** for the agent / driver / servicer inboxes (job assigned, leg
  available, service requested, payout recorded) so the partner/servicer/driver apps' notification centres
  are populated in the sandbox.

### Ecosystem
- **`travel-rescue-partner` v0.4.0** — notifications inbox + header bell with unread badge.

## [0.19.0] — 2026-06-13

In-app notifications centre (Phase 2).

### Added
- `notifications.listForUser` / `unreadCount` / `markRead` / `markAllRead`. Customer app gains a
  **Notifications** inbox (type icons, unread state, time-ago, per-channel indicators) and a **header bell
  with an unread badge**. Push (Expo) + email (Resend) delivery activate when those keys are set in
  Admin → Integrations; the in-app channel always works. +2 tests (**76 green**).

## [0.18.0] — 2026-06-13

Convex Auth groundfloor — real sessions (keyless email + one-tap demo; OAuth when keyed).

### Added
- **`sessions` table** + auth functions: `auth.signInWithEmail` (passwordless — finds or creates a
  customer), `auth.signInDemo` (one-tap, resolves the seeded traveller), `auth.currentUser` (resolves
  identity from a bearer token), `auth.signOut`. Email + demo work **with no keys**; OAuth (Google/Apple/
  Facebook) activates when keys are set in Admin → Integrations (`auth.providers` already reports
  readiness). Real session issuance replaces demo-mode actors at the sign-in boundary.
- Customer app: sign-in screen issues a real session and stores the token; `lib/session.ts` `useMe()`
  resolves the signed-in user via `currentUser` (falls back to the demo customer pre-sign-in); Profile shows
  the session identity and signs out **server-side**.
- 5 new auth tests (email create/reuse, demo, currentUser, signOut, provider readiness). **73 green.**

## [0.17.0] — 2026-06-13

Customer-visible multi-party journey + deposit status on the Track screen.

### Added
- `reservations.tracking` now returns the **journey** (collect-from handler spot → delivery driver →
  return point / home city → servicer, with a `crossCity` flag) and the **deposit** state (held / captured
  / released) from the ledger.
- Track screen gains a **"Your journey"** card showing the kit's full multi-party path (E10/E12) and a
  **deposit pill** (E5) — the traveller sees who handles their kit and that their deposit is refundable.

## [0.16.1] — 2026-06-13

Lean, downloadable release archive.

### Fixed
- `make-release.sh` no longer sweeps the **local Convex dev DB/binary** (`.convex/`, `*.sqlite3`, ~23 MB)
  into the ZIP, and excludes `demodocs/` (luggage-storage platforms reference imagery — also per the no-luggage-storage platforms-IP rule) and
  `docs/screenshots/`. The delivered customer ZIP drops **38 MB → ~0.3 MB** so it downloads reliably; the
  full repo (incl. screenshots) still lives on GitHub. Added `.convex/` + `*.sqlite3` to `.gitignore`.

## [0.16.0] — 2026-06-13

Payment-provider adapter groundfloor (E5) — deposit lifecycle through the active provider.

### Added
- **Adapter (`lib/paymentAdapter.ts`):** one pure interface for charge / deposit hold·capture·release /
  refund behind the tenant's single **active** provider. Test vs live is driven by whether a real secret
  exists for that provider in `integrations` — **no key ⇒ labelled test mode** with deterministic mock
  refs, so the whole flow works keyless (the white-label model). `liveCallRequired` marks where the action
  layer will issue the real call; `nativelySupported` reflects provider capabilities (e.g. LS holds).
- **`payments.ts`:** `providerContext` (resolves active provider + test/live), `payments.lifecycle`
  (deposit state + provider/mode + ledger), `payments.captureDeposit` (RBAC `deposit:manage`).
- `createReservation` now routes the charge + deposit hold through the adapter (provider-tagged refs +
  real mode); `admin.refundReservation` / `admin.releaseDeposit` **no longer hard-code Stripe** — they
  route through the active provider and guard against double-settling the deposit.
- 8 new tests (adapter + deposit lifecycle, RBAC, idempotency). **68 green.**

### Ecosystem
- **`travel-rescue-admin` v0.5.0** — reservation detail shows the deposit lifecycle (provider · test/live ·
  MoR badges, deposit state) with **Capture / Release** actions routed through the active provider.

## [0.15.0] — 2026-06-13

Customer choice & separate ratings (E12) + automatic payout settlement (E11/Phase 7).

### Added
- **Customer choice (E12):** `spots.ranked` (composite proximity + rating + availability score, 1-based
  rank; `purpose: "handover" | "return"`) and `driver.availableForHire` (ranked, ETA-aware, busy-aware).
  `createReservation` now persists the chosen home-city return region + intake point + preferred driver
  and resolves the handler/returner party users. Booking funnel gains a **"Where you'll return it"**
  picker (handler ≠ returner, cross-city) and a **"Choose your driver"** list for delivery.
- **Separate ratings (E12):** `reviews.rateableForReservation` returns each rateable party (pickup spot /
  driver / servicer) with its aggregate + `alreadyRated`; the Rate screen now scores each partner on its
  **own** dimension.
- **Payout settlement (E11 / Phase 7):** `payouts.ts` — idempotent `settleReservationParties` pays
  handler / returner / storage out of the rental via the pure fee engine; `payouts.settle` (RBAC
  `payouts:manage`) and `payouts.listForReservation`. Completion (`partner.advanceStatus → completed`)
  auto-settles the static parties; driver legs + servicer jobs still settle themselves.
- 6 new backend tests (ranking, choice persistence, settlement idempotency, rateable parties). 60 green.
- Screenshots: return-point picker, driver picker, multi-party rating.

## [0.14.0] — 2026-06-13

Admin Monetization + Audit log (backend).

### Added
- `admin.listMonetization` (discount codes + referrals + subscriptions for the tenant) and
  `admin.listAuditLogs` (attributable, RBAC `AUDIT_READ`). Seed: extra discount codes (WELCOME15,
  SUMMER5), a pending referral, and two subscriptions. Admin-nav i18n keys.

### Ecosystem
- **`travel-rescue-admin` v0.4.0** — Monetization + Audit log pages.

## [0.13.0] — 2026-06-13

i18n now spans **all 5 apps** — admin localized too.

### Added
- `@rebound/i18n` catalogue gains admin console nav strings. **`travel-rescue-admin` v0.3.0** vendors
  the 16-language catalogue with a sidebar language picker (RTL-aware) + localized navigation.
- All five apps (customer, partner, servicer, driver, admin) now ship the 16-language switcher.

## [0.12.0] — 2026-06-13

i18n rolled across the whole app ecosystem.

### Added
- `@rebound/i18n` catalogue gains provider-app strings (queue / available legs / service queue /
  earnings / provider type / etc.) across the locales.
- **partner / servicer / driver** apps now vendor the 16-language catalogue + a `useT()` hook +
  a **language switcher** in settings; their queue/earnings/settings titles translate live (locale
  persists per device). `scripts/capture-i18n.mjs` for multilingual screenshots.

### Ecosystem
- partner **v0.3.0**, servicer **v0.2.0**, driver **v0.2.0** — all 16 languages. (Admin next.)

## [0.11.0] — 2026-06-13

Internationalization — **16 languages** live with a runtime switcher.

### Added
- **`@rebound/i18n` rebuilt** — 16 locale catalogues (en, es, pt-PT, pt-BR, fr, de, it, nl, sv, pl,
  tr, ru, **ar** [RTL], ja, ko, zh) + a tiny runtime (`t()`, `locales`, `isRtl`, `getCatalogue`).
- **Customer app** — `useT()` hook; **language switcher in Settings** (all 16, native names);
  home, sign-in, bookings and profile wired to the catalogue. Locale persists and the UI re-renders
  on switch (verified in EN/ES/JA/AR).

### Notes
- The same `@rebound/i18n` package drops into admin / partner / servicer / driver next (shared
  catalogue, identical `t()` pattern) so the whole ecosystem speaks all 16.

### Verification
- `@rebound/i18n` + customer typecheck clean; 54 tests green. 19 customer screenshots.

## [0.10.0] — 2026-06-13

Auth scaffold — white-label & key-driven (E0/E2).

### Added
- **`auth.providers`** query — reports which OAuth providers (Google/Apple/Facebook) are configured
  for the tenant in **Admin → Integrations** (`auth_<provider>` slots, seeded); no secrets returned.
- **Customer sign-in screen** — branded; **one-tap demo + email work with no keys**, OAuth buttons
  activate only when their keys are set (otherwise "Set up in Admin → Integrations"). Session state
  (`signedIn` / email) in the store; Profile shows sign-in / sign-out.

### Notes
- Real session issuance (Convex Auth: Password + OAuth + a one-tap demo provider) drops in once keys
  exist — the backend query + client UX are already shaped for it. Nothing is hard-coded.

### Verification
- **54 unit tests** green; backend + customer typecheck clean. 15 customer screenshots.

## [0.9.0] — 2026-06-13

Partner provider-types backend (E10).

### Added
- **`partner.myProfile` / `partner.updateProfile`** — a provider chooses **fixed spot vs flexible
  agent** and toggles **capabilities** (handover / intake / delivery / pickup / storage); each
  capability gates the fees they can earn. Seed: provider profiles on the demo agent + spot owner.

### Ecosystem
- **`travel-rescue-partner` v0.2.0** — Profile & settings screen for provider type + capabilities.

### Verification
- **54 unit tests** green; typecheck clean.

## [0.8.0] — 2026-06-13

Interactive checkout (white-label, key-agnostic) + a run-the-whole-system guide.

### Added
- **`reservations.createReservation`** — books an order through the tenant's **active** payment
  provider (provider + keys come from `paymentConfig` / `integrations`, never hard-coded; with no
  live key it records a clearly-labelled **test charge**). Writes the rental + deposit-hold ledger,
  redeems discount codes, applies wallet credit, and confirms via the state machine. The customer
  funnel's **Reserve** now creates a real reservation — **book → Bookings → Track → Rate is fully
  interactive** across the apps on one backend.
- **`docs/RUN-LOCAL.md`** — run all 5 apps + backend in separate terminals against one shared
  backend (ports, per-shell env vars, the end-to-end loop to try).

### Verification
- **54 unit tests** green; backend + customer typecheck clean. `createReservation` verified live.

## [0.7.0] — 2026-06-13

Customer live-tracking + ratings — closes the §13.3 demo loop end-to-end (E12).

### Added
- **Backend**: `reservations.tracking` (status + assigned mover's live location + destination +
  timeline) and `reviews.create` (rolls a rating into the spot's or provider's aggregate; spots,
  drivers and servicers rated on separate subjects).
- **Customer app**: **Track** screen (live OSM map with the driver/agent pin + progress timeline +
  real-time chat) and **Rate** screen (stars + comment), wired from **Bookings** (Track for active
  orders, Rate for completed). The loop now runs: book → driver delivers → track live + chat → rate.

### Verification
- **53 unit tests** green; typecheck clean across backend + customer. 14 customer screenshots.

## [0.6.0] — 2026-06-13

Two new provider apps — **Servicer** and **Driver** — live on the canonical backend, completing
the 5-app ecosystem (E10 fulfilment roles).

### Added
- **Backend** (`servicer.ts`, `driver.ts`): servicer queue + inspect/complete (quality outcome →
  kit decision + servicer payout); driver leg queue + accept/complete (state-machine validated) +
  per-leg payout. `chat` participants broadened to all parties; `users.getDemoDriver/getDemoServicer`.
- **Schema** (additive): `appSurface` += servicer/driver; `serviceJobs.reservationId` (fee basis).
- **Seed**: servicer + driver onboarding & tours; an open delivery leg; a pending service job.
- **Tooling**: `scripts/capture-servicer.mjs`, `scripts/capture-driver.mjs`; `docs/NEW-REPOS-SETUP.md`.

### Verification
- **53 unit tests** green (servicer RBAC + completion payout; driver accept/complete leg payout).

### Ecosystem (new repos — delivered as ZIPs + setup template)
- **`travel-rescue-servicer` v0.1.0** — maintenance app (queue → inspect → outcome → payout).
- **`travel-rescue-driver` v0.1.0** — ride-hailing legs (accept → navigate → live map → complete → payout).

## [0.5.0] — 2026-06-13

Multi-party economy — the real-world flows: **handler ≠ returner**, ride-hailing **drivers**,
**servicers** with a quality gate, and a configurable **fee/payout** model (epics E10/E11/E12).

### Added
- **`lib/fees.ts`** — pure, tested payout engine: splits rental across handler / returner /
  delivery / pickup / storage / servicer, with platform commission + brand share; bps or flat
  rules; over-allocation guard. 6 new tests.
- **Schema** (additive): `tenants.feeConfig`; `users.providerProfile` (spot/agent/driver/servicer
  + capabilities) and `driver`/`servicer` roles; reservation parties (`handlerUserId/SpotId`,
  `returnerUserId/SpotId`, `returnRegionId`, `deliveryDriverId`, `returnDriverId`, `serviceJobId`);
  **`payouts`** ledger; `serviceJobs` quality outcome (`laundered_returned`/`recycled`/`disposed`/
  `returned_to_brand`) + `servicerUserId`; `reviews` driver/servicer subjects.
- **RBAC** — `driver` + `servicer` system roles; `fees:config`, `delivery:fulfil`, `servicing:manage`.
- **Admin API** — `getFeeConfig`/`setFeeConfig`, `listPayouts`, `listProviders`.
- **Seed** — fee schedule, demo driver + servicer, a completed Lisbon→London journey (handler ≠
  returner) with a service job + split payouts; driver on the active delivery.
- **`docs/ECOSYSTEM-FLOWS.md`** — critical spec of personas, kit lifecycle, servicing quality gate,
  money flow, ratings, and the 5-app topology. ROADMAP epics E10–E12 + phases 7–11.

### Verification
- **51 unit tests** green; `tsc --noEmit` clean. Re-seeded live; Admin **Fees & payouts** + **Providers** verified against it.

### Ecosystem
- `travel-rescue-admin` **v0.2.0** (Fees & payouts + Providers). Servicer + Driver apps are next (new repos).

## [0.4.0] — 2026-06-13

Canonical backend grows the platform APIs that power the **Admin** and **Partner** satellites —
the full three-app ecosystem is now live end-to-end on one Convex backend.

### Added
- **Admin/Merchant API** (`convex/admin.ts`, RBAC-guarded): overview KPIs; reservations +
  refund / deposit-release / state-machine-checked override; integrations key-store (E6, secrets
  encrypted at rest via `lib/secret.ts`, never returned); single-active payment provider switch
  (E5); white-label theme update (E1); geofenced countries + regions (E8); RBAC roles + catalogue (E4).
  `lib/adminAuth.requireActor` enforces permissions; `users.customRoleKeys` assigns tenant roles.
- **Partner/Agent API** (`convex/partner.ts`): job queue, accept, advance through the reservation
  state machine, live location broadcast, earnings (take-rate). `convex/chat.ts` — resource-scoped
  reservation chat. `users.getDemoAgent`. Seeded partner onboarding + a guided tour.
- Screenshot tooling for the satellites (`scripts/capture-admin.mjs`, `scripts/capture-partner.mjs`).

### Verification
- **45 unit tests** green (admin RBAC denial, secret masking, single-provider switch, custom-role
  grant, money actions) + the customer read-API suite; `tsc --noEmit` clean.

### Ecosystem
- `travel-rescue-admin` **v0.1.0** (Next.js console) and `travel-rescue-partner` **v0.1.0** (Expo
  agent app) are live against this backend, each with committed screenshots.

## [0.3.0] — 2026-06-13

Customer Expo app — Phase 1 browse & funnel at luggage-storage platforms design parity, running live
against the seeded backend, with real UI screenshots committed to the repo.

### Added
- **`apps/customer`** — Expo + Expo Router + React Native Web app (web export for the shareable demo):
  - Runtime **ThemeProvider** (E1) reading `tenants.getTheme` → `@rebound/ui` token resolution
    (colours / type / button shape / logos); brand reskins with zero code edits.
  - **Onboarding** carousel (E2, content-driven) + boot gate.
  - **Map home**: real Leaflet/OSM map with themed kit-bag markers, floating search, draggable
    bottom sheet, traveller's-choice cards, "How Travel Rescue works".
  - **Spot detail** (hero, open status, "booking includes", reviews) → **booking funnel**
    (calendar range, tier select, live `priceQuote` review w/ Kit Protection + discount code).
  - **Bookings** + **Profile** (demo-mode via `users.getDemoCustomer`; wallet, refer & earn).
  - **Guided tours** page with replayable overlay (E3) · **Settings** with Maps/Waze choice (E7).
- **`@rebound/ui`** `resolveTheme()` — flat tenant token overrides → resolved theme + button radius.
- **`users.getDemoCustomer`** query (demo identity until Convex Auth lands).
- **Screenshot workflow** (E9): `scripts/capture-customer.mjs` (Playwright, shoots every screen
  vs the live backend); 12 screenshots committed under `docs/screenshots/` and embedded in the README.

### Notes
- Map/fonts load from CDN; the deployed web app loads them fine. In-sandbox screenshots pass
  `ignoreHTTPSErrors` because the egress proxy MITMs TLS with a CA Chromium doesn't trust.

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
- **Shared packages**: `@rebound/ui` (luggage-storage platforms-parity design tokens), `@rebound/i18n` (EN canonical),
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
