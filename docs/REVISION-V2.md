# Revision v2 — engineering tracker

The logic/ops revision (node + trust model · sealed custody chain · modular rent/keep
pricing · fulfilment modes · protection-as-guarantee · brand-drop/UGC) and the final
open-core split. Brand-clean engineering notes only — business strategy lives in the
internal (private) docs, never here.

**Build rules:** additive + migration-guarded; `lib/reservationStateMachine.ts` stays the
single source of truth for transitions; `test` + `typecheck` green at every phase; one
phase at a time with a manual checkpoint before the next; the open-core split is **last**,
only after the whole ecosystem is done + signed off.

| Phase | Scope | Status |
|---|---|---|
| **R1** | Node & trust model — `nodes` (supersedes `spots`), trust tiers, roles, staff capabilities, `spots→nodes` migration | ✅ done (94 tests) |
| **R2** | Kit SKUs + modular pricing — `kitSkus`, `componentPricing`, tier sizes, modular `computeModularQuote` (kit fee + per-component daily + buyout ceilings + deposit + protection) | ✅ done (100 tests) |
| **R3** | Seal lifecycle + custody chain — `physicalKits` seal fields, `custodyEvents`, reservation state-machine v2, kit seal-state machine + integrity/trust guards | ✅ done (107 tests) |
| **R4** | Fulfilment + modes — assembly jobs, seal→stage→dispense, customer open, return.start/submit (gated) + receive, QC; trust/no-open guards; locker stubs | ✅ done (109 tests) |
| **R5** | Protection (discretionary guarantee) + Brand Drop + UGC | ✅ done (115 tests) |
| **R6** | Feature flags / deployment shapes A/B/C (per-tenant config) | ✅ done (121 tests) |
| **R7** | Seed v2 — hubs, SKUs, component pricing, brand drop, protection plan, sealed stock, feature config | ✅ done (122 tests) — **backend logic-complete** |
| **R8** | Customer app v2 — Build-your-kit (tier→size→mode, per-component rent/keep + buyout, protection), live modular quote, custody/seal timeline on tracking | ✅ done (124 tests) |
| **R9** | Partner app v2 — node-role-aware station (sealed dispense/receive + no-open; trusted assemble/seal/stage/QC), seal scan; backend `nodeContext`/`nodeWork` + seed home-nodes | ✅ done (126 tests) |
| **R10** | Admin v2 — nodes/trust CRUD, catalogue + component pricing, custody audit, protection claims, deployment/feature flags; backend admin API | ✅ done (130 tests) |
| **R11** | Satellites + ecosystem — servicer→QC, driver→courier; seed enablement; ecosystem v2 flow doc + VERSIONS refresh (screenshots deferred) | ✅ done (130 tests) |
| **R12** | **Open-core split (LAST)** — private `travel-rescue-backend` + sandbox/prod, demo public client, editions (Community/Lite/Premium), licences, secret-scan | ⏳ next |

## R1 — what shipped
- `nodes` table: `trustTier` (`trusted` may open contents · `sealed_only` never opens), `roles[]`
  (`assembly_hub`/`qc_hub`/`dispense_point`/`return_point`/`locker`/`concierge`), capacity-by-SKU, locker config,
  region/geo/owner, `legacySpotId` back-ref.
- `users.providerProfile.capabilities` extended with v2 staff caps (`assembler`/`qc_inspector`/`dispenser`/
  `receiver`/`courier`/`concierge`) + optional `homeNodeId`.
- `lib/nodes.ts` — pure trust/role rules (a `sealed_only` node can never open, even with the capability).
- `nodes.ts` — `nearby` / `list` / `get` + idempotent `migrateFromSpots` (legacy spots → `sealed_only`
  dispense/return nodes; lockers keep the locker role).
- Tests: `lib/nodes.test.ts` (5) + `nodes.test.ts` (2). `spots` and all existing flows untouched.

## R2 — what shipped
- `kitSkus` (tier × size × variant → component refs + consumables + sealable) and `componentPricing`
  (bag/clothing/footwear → daily · buyout · deposit · replacement); `tiers.sizes`;
  `kitItems.isReturnable/componentType/sizeVariations` — all additive.
- `lib/pricing.ts` gains **`computeModularQuote`** (pure): one-time **kit fee** + **per-component daily**
  (rented only) + **buyout auto-convert** (accrued daily ≥ buyout ⇒ "kept", deposit dropped) + refundable
  **deposit** (returnables only) + optional **Kit Protection** + wallet credit. The legacy `computeQuote`
  is untouched (current booking path still works).
- Tests: `lib/modularPricing.test.ts` (6) — reproduces the Pricing-v2 worked example exactly.

## R3 — what shipped
- `physicalKits` gains the **seal/custody fields** (`skuId`, `currentNodeId`, `outboundSeal`, `returnSeal`,
  `manifestSnapshot`, `lastQcAt`) and the **v2 seal states** (`in_stock`→`assembling`→`sealed_staged`→
  `dispensed`→`in_use`→`returning`→`received_sealed`→`in_qc`→`servicing`/`retired`) added alongside the legacy
  states.
- New **`custodyEvents`** table — the evidence chain (hop · actor · node · seal# · integrity · photos · ts).
- `lib/reservationStateMachine.ts` extended with the v2 lifecycle (`assigned_kit`/`staged`/`dispensed`/
  `returned_sealed`/`qc`) — **every legacy transition preserved**, so current flows + the 9 SM tests still pass.
- New **`lib/custody.ts`** — pure kit-seal state machine + the integrity rule (any non-`ok` seal auto-flags)
  + the trust guard (opening hops `hub_sealed`/`opened_at_qc` are rejected at `sealed_only` nodes).
- Tests: `lib/custody.test.ts` (7).

## R4 — what shipped
- New **`fulfilment.ts`** module — the live sealed-custody lifecycle: `enqueueAssembly` → `seal` → `stage` →
  `dispense` → `openByCustomer` → `startReturn` → `submitReturn` (GATED on return seal + contents photo +
  sealed-bag photo) → `receiveAtNode` → `qcOpen` → `qcComplete`.
- Every hop writes a `custodyEvent`; guards enforced server-side: opening hops (`seal`, `qcOpen`) require a
  `trusted` node; `dispense`/`receive` require the matching node role; a seal-integrity mismatch blocks the
  hop; customer hops verify reservation ownership; all moves go through the reservation + kit state machines.
- New **`assemblyJobs`** table; reservation v2 fields (`fulfilmentModeV2`, `componentChoices`, custody flags,
  dispense/return nodes, locker code); `serviceJobs` gains the `qc_return` type + `custodyEventIds`. Custody
  photos are string refs for the PoC.
- Tests: `fulfilment.test.ts` (2) — the full order-ahead chain end-to-end + the guard rejections (wrong seal,
  missing return photos, a sealed_only node attempting QC, a customer attempting a hub hop).

## R5 — what shipped
- **`protectionPlans` + `protectionClaims`** + **`protection.ts`** — `fileClaim` (customer, gated on
  `protectionOptIn`), `decideClaim` (staff `payouts:manage` → capped payout to the customer's wallet),
  `myClaims`/`listOpen`. `lib/protection.ts` — pure capped payout + the hard `isInsurance:false` invariant.
- **`brandDropItems`** + **`brandDrop.ts`** (`listForTenant`/`add`); `kitSkus.brandDropItemIds`; `brands.ugcOptIn`.
- **`ugcShares`** + **`ugc.ts`** — `requestShare` (idempotent post-rescue prompt) + `recordShare` (one-time wallet reward).
- Tests: `lib/protection.test.ts` (3) + `protectionUgc.test.ts` (3).

## R6 — what shipped
- `tenants.featureConfig` + **`lib/featureFlags.ts`** — `resolveFeatureConfig` (defaults + tenant overrides +
  invariants: protection-never-insurance, fulfilment modes ∩ the deployment shape's base set, never empty) and
  `modeEnabled`. Deployment shapes A/B/C select the base mode set; flipping the shape reconfigures the app with
  no code change.
- **`config.ts`** — `effective` query (read by every client) + `setFeatureConfig` mutation (`theme:manage`).
- Tests: `lib/featureFlags.test.ts` (5) + `config.test.ts` (1).

## R7 — what shipped
- `seed.ts` now stands up the full v2 model: **spots→nodes migration + a trusted Lisbon hub**, **kit SKUs**
  (S/M/L per tier) + **component pricing** (bag/clothing/footwear per tier), **Brand Drop** items, a **Kit
  Protection plan** (`isInsurance:false`), **pre-sealed stock kits** staged for instant mode, and a resolved
  **feature config** (shape A, all modes). `reset` clears every v2 table.
- Tests: `seedV2.test.ts` (1) + updated `nodes.test.ts`. **Backend revision R1–R7 logic-complete.**

## R8 — what shipped
- Backend read-API for the app: **`pricing.ts`** — `quoteModular` (live modular quote: kit fee +
  per-component daily + buyout auto-convert + deposit + protection) and `skusForTier`; **`fulfilment.ts`** gains
  the **`custodyTimeline`** query (the seal/integrity trail for a reservation).
- Customer app: **`app/kit.tsx`** — Build-your-kit (tier → size → fulfilment mode, day stepper, per-component
  **rent/keep** with live buyout badges, **Kit Protection** toggle, full price + refundable-deposit breakdown).
  Fulfilment modes are gated by `config.effective` (tenant deployment shape).
- **`components/CustodyTimeline.tsx`** — renders the sealed-custody trail on the tracking screen (renders
  nothing for legacy reservations with no custody events); v2 statuses added to the tracking labels; a
  **Build your kit** CTA on the home sheet.
- Tests: `pricingV2.test.ts` (2). Backend **124 tests**, app typecheck + web export clean.

## R9 — what shipped
- Backend (this repo): **`fulfilment.ts`** gains the node-operator read API — **`nodeContext`** (resolves the
  agent's home node + what it's allowed to do: open / dispense / receive / assemble / qc / concierge, using the
  same `lib/nodes` trust rules the mutations enforce) and **`nodeWork`** (role-gated work lists at the node:
  `toAssemble` / `toDispense` / `toReceive` / `toQc` / `inQc`). Seed now homes the demo agent at a sealed
  dispense point (caps dispenser/receiver) and the spot owner at the trusted hub (assembler/qc_inspector), plus
  a **staged** reservation so the station has real handover work. `partnerNode.test.ts` (2). **126 tests**.
- Partner app (satellite `travel-rescue-partner`): new **`app/station.tsx`** — a node-role-aware console that
  shows the node's trust tier + roles, enforces the **never-open** rule visually for `sealed_only` nodes, and
  surfaces only permitted work (hand over / receive with seal scan; assemble→seal→stage; open-at-QC; QC
  pass/fail). New **`components/SealScan.tsx`** (tamper-evident seal capture; the backend re-checks + blocks on
  mismatch). "Station" added to the nav; v2 status labels. Pushed on `claude/funny-pascal-w7i21n`.

## R10 — what shipped
- Backend (this repo): admin v2 API — **`nodes.create`/`update`/`migrate`** (RBAC `spots:manage`, enforcing the
  `nodeConfigValid` trust invariant — a sealed-only node can't hold opening roles); **`pricing.listSkus`** +
  **`pricing.componentPricing`** + **`pricing.setComponentPricing`** (`catalogue:manage`); **`fulfilment.custodyAudit`**
  (tenant-wide seal-evidence trail); **`protection.listAll`** (open + decided claims for the console). `adminV2.test.ts`
  (4) → **130 tests**.
- Admin app (satellite `travel-rescue-admin`): five new pages — **Nodes & trust** (CRUD + spots→nodes migrate +
  promote/demote/pause), **Catalogue & pricing** (SKUs + per-component rent/buyout/deposit editor), **Custody audit**
  (seal trail with integrity flags), **Protection claims** (adjudicate → capped wallet payout), and **Deployment**
  (shape A/B/C + feature flags, with the protection-never-insurance invariant surfaced). Sidebar nav + icons + i18n.
  Typecheck + `next build` clean (22 routes).

## R11 — what shipped
- Backend (this repo): seed enablement so the satellite v2 personas demo with real work — the demo **servicer** is
  homed at the trusted QC hub (`qc_inspector`), and a **`returned_sealed`** reservation lands a `received_sealed`
  kit at the hub with a short seeded **custody trail** (powers the servicer QC queue + the admin custody audit).
  seed.test updated (6 reservations). **130 tests**.
- Satellites (manual-ZIP repos, delivered as versioned ZIPs + push commands):
  - **`travel-rescue-servicer` v0.6.0** — `app/qc.tsx`, the **QC inspector** console (open sealed returns at a
    trusted `qc_hub` → pass/release-deposit or fail/flag), built on `fulfilment.nodeWork` + `qcOpen`/`qcComplete`.
  - **`travel-rescue-driver` v0.6.0** — the leg screen reframed as a **sealed-custody courier**: never-open notice
    + a **seal-intact** confirmation that gates leg completion.
  - **`travel-rescue-ecosystem` v0.6.0** — new **`docs/REVISION-V2.md`** (ecosystem map of the revision) + refreshed
    `VERSIONS.md` and README test badge (130 tests, current versions).
- Deferred to a focused pass: regenerating the **screenshot galleries** + the full `repos/` source re-snapshot in
  the ecosystem bundle (needs a live seeded backend + Playwright across every app).
