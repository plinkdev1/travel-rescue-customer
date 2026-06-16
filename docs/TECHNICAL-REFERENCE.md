# Travel Rescue — Technical Reference & Pattern Standard

> The master technical definition of the Travel Rescue ecosystem: every repo, the
> shared-backend runtime model, the money / custody / safety logic, the cross-repo
> synchronisms, and a glossary of every non-obvious term, state and guard. Written to
> double as a **reusable standard** for the next white-label ecosystem — the *patterns*
> are portable; only the domain nouns change. Companion docs: `ROADMAP.md` (status +
> backlog), `CONTEXT.md` (product), `demodocs/PRD.md` (spec).

---

## 0. How to read this

The ecosystem is **one backend with many clients**. Almost every "feature" is a backend
function (the source of truth) plus thin client surfaces that call it. So this doc is
organised by **subsystem** (the logic), then **repo** (the surfaces), then a **pattern
catalog** + **glossary** (the reusable standard). Non-obvious terms are defined in §12.

---

## 1. The shape of the ecosystem

| Repo | Role | Backend? |
|---|---|---|
| **customer** (`travel-rescue-customer`) | Expo customer app **and OWNER of the Convex backend** (`packages/backend/convex/`) + the publishable `@rebound/*` packages | ✅ owns it |
| **admin** | Next.js operator + merchant console: RBAC, catalogue, fees, payments, integrations, white-label, custody audit | client |
| **partner** | Expo node-operator/agent app: queue, sealed dispense/receive station, walk-in host | client |
| **servicer** | Expo QC app: inspect returned sealed kits, quality outcomes, earnings | client |
| **driver** | Expo courier app: delivery/pickup legs, navigation, earnings | client |
| **website** | Vite marketing site (static) | none |
| **operator-toolkit** | Vite B2B tools (revenue estimator, importer, handbook, theme studio) — client-only | none |
| **internal-ops** | Vite creator ops (insights, settlements, release console, incident commander) | reads backend |
| **ecosystem** | Distribution bundle — all repos under `repos/`, refreshed per release | aggregate |

**The defining decision:** exactly **one Convex deployment**, owned by the customer repo.
Every other app is a *pure client* addressing the same functions. No microservices, no
per-app DB, no API gateway. This is the single most important pattern to carry forward (§11.1).

---

## 2. The backend runtime model (Convex)

- **`query`** — reactive read; clients `useQuery(...)` and results re-push when data changes.
  Pure, no side effects.
- **`mutation`** — transactional write; the only place `ctx.db.insert/patch/delete` runs.
- **`action`** — side-effect escape hatch (external APIs); cannot touch the DB directly
  (calls queries/mutations via `ctx.run*`). Reserved for real payments/email when keys land.
- **`internalQuery` / `internalMutation`** — **not client-callable** — the trust boundary:
  secrets, cascades, the first-owner bootstrap and seeding live here (`internal.*` / CLI only).
- **Indexes** — every `withIndex` lookup has a matching index in `schema.ts`; terminators
  `.collect()` / `.take(n)` / `.unique()` / `.order()`. No cheap COUNT — windowed reads use
  the built-in `by_creation_time`.

### How clients connect (the typed-catalog pattern)

- The **customer** app imports the generated `convex/_generated/api` — fully typed, same repo.
- **Satellites** consume the published **`@rebound/api`** contract (generated API + typed
  client) to address the *same* deployment. **Server-side RBAC protects every call** regardless
  of what any client declares — the contract is convenience, not a security boundary.

---

## 3. Identity, sessions & access

- **Auth** (`auth.ts`) — a sign-in (passwordless email, one-tap demo; OAuth once keys exist)
  issues a bearer **session** (`sessions` table, token); apps resolve identity via
  `auth.currentUser(token)`. The upgrade path to full Convex Auth changes only how the actor
  is resolved. Email/staff sign-in is rate-limited (`lib/authThrottle`).
- **RBAC** (`lib/rbac.ts`) — a permission catalog (`PERMISSIONS`) + system roles
  (owner/admin/merchant/spot_owner/agent/driver/servicer/host) → permissions; tenants add
  custom roles (`roles` table). `requireActor(ctx, actorUserId, permission)` (`lib/adminAuth`)
  gates every privileged function **server-side** and returns the actor. The UI also hides
  pages a role can't use, but that's cosmetic.
- **Audit** — privileged actions append to the append-only **`auditLogs`** table.
- **Trust boundary** — integration **secrets** are read only via `integrations.getSecret`
  (an `internalQuery`); the client read (`admin.listIntegrations`) returns a **mask**, never
  the value. First-owner creation is `bootstrap.owner` (internalMutation, idempotent), so
  admin privilege can't be self-granted from a client.
- **Operator-tunable settings** — `tenants.featureConfig` + `featureFlags` + `feeConfig` change
  behaviour live from Admin with no deploy; shipped constants are the defaults.

---

## 4. Data model & money

- **Minor units everywhere** — integer `*Minor` fields + explicit `currency`; never floats
  (`lib/money.ts`).
- **Snapshot-at-event** — a reservation freezes its pricing onto the row at creation
  (`reservations.pricingV2` / `rentalMinor` / `depositMinor`); later catalogue/fee edits never
  rewrite history. Settlement always reflects what was agreed.
- **Modular rent/keep pricing** (`lib/modularPricing.ts`, `pricing.ts`) — each durable
  component (bag / clothing / footwear) is independently **rent or keep**, with a daily rate and
  a **buyout ceiling**: rent long enough and a piece auto-converts to "kept" (never overpay).
  Optional **Kit Protection** is a self-funded **discretionary guarantee — explicitly NOT
  insurance** (`isInsurance: false`).
- **Multi-party fee/payout engine** (`lib/fees.ts`, pure + tested) — the rental splits across
  **handler / returner / delivery / pickup / storage / servicer / platform / brand**; every rate
  is a tenant-editable `FeeRule` (bps or fixed). One helper, used by Admin config, the
  `payouts` ledger, and the provider **rate preview** (`payouts.ratePreview`).
- **Settlement automation** — on the `→ completed` transition the static parties auto-settle
  via `settleReservationParties` (idempotent — re-running never double-pays). Admin "settle"
  remains a safe manual trigger.
- **Payments** (`lib/payments.ts`) — **exactly one active provider per tenant**
  (`assertSinglePaymentProvider`); Lemon Squeezy is Merchant of Record. Adapters sit behind one
  interface (`lib/paymentAdapter.ts`). Bookings are demo-reserve today; real capture +
  idempotent webhooks land with keys (see `ROADMAP.md`).

---

## 5. Sealed custody & trust (the distinctive subsystem)

The product's spine: a tamper-evident chain from assembly to return.

- **Nodes & trust tiers** (`nodes` table, `lib/nodes.ts`) — every location is a node with a
  **trust tier**: `trusted` may OPEN kit contents (assemble / inspect / launder); `sealed_only`
  (3rd-party spots + lockers) handle **sealed units only and never open**. Roles
  (assembly_hub / qc_hub / dispense_point / return_point / locker / concierge) gate what a node
  can do; opening hops are enforced trusted-only.
- **Reservation lifecycle** (`lib/reservationStateMachine.ts`, single source of truth) —
  `pending_payment → confirmed → assigned_kit → staged → dispensed → … → returned_sealed → qc →
  completed` (+ `cancelled` / `disputed`). Every transition `assertTransition` + appends a
  `timeline` entry.
- **Seal lifecycle + custody events** (`lib/custody.ts`, `fulfilment.ts`) — each hop
  (`hub_sealed` → `staged` → `dispensed` → `opened_by_customer` → `customer_resealed` →
  `received_at_node` → `opened_at_qc`) writes a **`custodyEvents`** row with actor, node, seal
  number seen, integrity and photos. A `broken|mismatch|missing` integrity auto-flags. This
  chain is the single source of truth for disputes, deposit decisions and protection claims.

---

## 6. Safety, abuse & compliance guards

| Guard | Where | What it does |
|---|---|---|
| **Block-guard** | `lib/safety.isBlockedBetween`, `safety.ts` | A block in either direction stops new chat; checked in `chat.send`. |
| **Chat state-gate** | `lib/chatState`, `chat.send` | `locked` (pre-confirm) → `open` (live) → `readonly` (ended). A **dispute re-opens** a closed chat. |
| **Report → moderation** | `reports.ts` | Anyone reports a chat message / review / user; staff `resolve` → **hide** (body withheld from participants, kept for staff) or dismiss. Audited. |
| **Auth throttle** | `lib/authThrottle` | Per-identifier sign-in rate limit; self-pruning attempt log. |
| **GDPR** | `privacy.ts` | `exportMyData` (token-auth) + `deleteMyAccount` — cascade-deletes personal rows, scrubs authored chat, leaves an **anonymised tombstone** so the financial ledger stays intact. |
| **Trust boundary** | `integrations.getSecret` (internalQuery), `bootstrap.owner` | Secrets server-only; first-admin not client-grantable. |
| **Append-only audit** | `auditLogs` | Privileged actions permanently recorded. |
| **Single active provider** | `lib/payments.assertSinglePaymentProvider` | No dual providers → no duplicate payouts. |
| **Settlement idempotency** | `payouts.settleReservationParties` | Re-running never double-pays a role. |

---

## 7. Realtime & i18n & white-label

- **Reactivity** — every screen is `useQuery` subscriptions; writes re-push to watchers with no
  refetch. Powers live tracking (`agentLocations`), chat, notifications, settlement views.
- **i18n** — `@rebound/i18n`, EN canonical, **16 locales** incl. RTL; the customer locale drives
  `dir`. Satellites degrade missing keys to English (never blank).
- **White-label** — `tenants.theme` (colour tokens / type / button shape / logos) overrides
  `@rebound/ui` token defaults at runtime; the toolkit Theme Studio emits the token JSON. One
  config rebrands an app; nothing brand is hard-coded.

---

## 8. Per-repo technical map

- **customer** — `packages/backend/convex/` (schema + ~40 function modules + `lib/*` engines +
  40-file test suite + 12-point smoke) + the Expo app (`apps/customer`) + `@rebound/{api,ui,i18n,config}`.
- **admin** — Next.js; pages = operator surfaces (overview, reservations, providers, fees,
  payments, integrations, white-label, brand, markets, roles, users, reviews, monetization,
  audit + v2: nodes, catalogue, custody, protection, deployment). Consumes `@rebound/api`.
- **partner / servicer / driver** — Expo clients; the same backend, flipped to each provider
  persona (station / QC / courier).
- **website / operator-toolkit / internal-ops** — Vite; client-only except internal-ops insights.
- **ecosystem** — generated bundle; never developed in.

---

## 9. Cross-repo synchronisms

1. **One backend, many typed clients.** customer owns `convex/`; satellites consume `@rebound/api`.
   A function added once is consumable everywhere; RBAC decides who.
2. **Same data, different lenses.** A reservation's life touches every app: customer books it →
   partner dispenses/receives the sealed kit → driver moves it → servicer QCs it → admin settles
   it. One `reservations` table, many perspectives, all live.
3. **Money is one engine, many readers.** `lib/fees.computePayouts` is the single source; admin
   config, the payout ledger, settlement and the provider rate preview all call it.
4. **Custody is one chain.** `custodyEvents` is written by partner/servicer/driver hops and read
   by admin audit, deposit/protection decisions and the customer tracking screen.
5. **White-label config mirrors across apps** via `tenants.theme` + each app's `branding` config.
6. **The bundle is generated, never developed in** — `git archive` snapshots per release.
7. **Docs are the contract.** `@rebound/api` is the machine contract; `ROADMAP.md` is the status +
   engineering-debt register; this file is the pattern standard.

---

## 10. The reusable pattern catalog (carry forward)

1. **One backend, many pure clients** + server-side RBAC — scales an ecosystem with no gateway.
2. **Server-authoritative everything** — the client contract is convenience; validators +
   `requireActor` are the real boundary.
3. **Demo-mode fallback for every external dependency** — no key → curated, fully-shaped data with
   a `demo` flag. The product (and the public demo) is testable with zero credentials.
4. **Snapshot financial facts at agreement** — freeze prices/rates onto the row; never recompute
   history from mutable config.
5. **Single source of truth per concern** — one state machine for transitions, one fee engine,
   one pricing module, one custody chain.
6. **Idempotent settlement & webhooks** — re-processing converges, never double-applies.
7. **Append-only audit + internal trust boundary** — privileged actions recorded; secrets /
   cascades / bootstrap are `internal*` only.
8. **Operator-tunable settings with shipped defaults** — behaviour changes with no deploy.
9. **Anonymised tombstone on erasure** — satisfy GDPR delete without breaking the ledger.
10. **Generated distribution snapshot** — don't develop in the bundle; archive per release.

---

## 11. Glossary

- **Sealed-only vs trusted node** — a node that may never open kit contents vs one that may
  (assemble/inspect/launder).
- **Custody event** — one tamper-evident hop record (actor, node, seal, integrity, photo).
- **Snapshot-at-event** — freezing a value (price) onto a row at agreement so later config never
  rewrites history.
- **Rent/keep + buyout** — per-component choice; accrued daily rent ≥ buyout auto-converts to kept.
- **Kit Protection** — a self-funded **discretionary guarantee** capping customer liability — not
  insurance (no licence; `isInsurance:false`).
- **Handler ≠ returner** — collect a sealed kit in city A, return it in city B; each earns a cut.
- **FeeRule** — a tenant-editable rate: `{ kind: "bps" | "fixed", value }`.
- **Settlement** — generating the multi-party `payouts` for a reservation via the fee engine.
- **Chat state-gate** — `locked / open / readonly` controlling whether messages can be sent.
- **Anonymised tombstone** — a deleted user's row, PII scrubbed, kept so financial rows resolve.
- **internalQuery / internalMutation** — backend-only functions (trust boundary); not client-callable.
- **Reactive query / subscription** — a read that re-pushes to clients when its data changes.
- **Trust tier** — `trusted` (may open contents) vs `sealed_only` (sealed units only).

_Last updated: 2026-06-16._
