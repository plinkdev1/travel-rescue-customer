# Backend contract

The canonical function surface the apps consume. The customer app imports the generated
`convex/_generated/api`; satellites address the **same** deployment by string path via `anyApi`
(`@rebound/api`). **Server-side RBAC + validators are the real boundary** — this doc is the human
spec the clients implement against; keep it in sync when functions change.

Conventions: money is integer **minor units** + `currency`; time is epoch ms; every privileged
function takes an `actorUserId` and runs `requireActor(ctx, actorUserId, PERMISSION)` until Convex
Auth lands. `q`=query · `m`=mutation · `iq/im`=internal (not client-callable).

## Identity & access
| Fn | Kind | Args → Returns | Notes |
|---|---|---|---|
| `auth.providers` | q | `{…selector}` → provider flags | OAuth gated by configured keys |
| `auth.signInWithEmail` / `signInStaff` | m | `{ email, …selector }` → `{ token, user }` | rate-limited (`lib/authThrottle`); existing accounts only |
| `auth.signInDemo` | m | `{ role?, …selector }` → `{ token, user }` | one-tap demo |
| `auth.currentUser` | q | `{ token }` → user \| null | resolves the session |
| `auth.signOut` | m | `{ token }` → ok | |
| `bootstrap.owner` | im | `{ tenantId, email }` → ok | CLI only; idempotent first-owner |

## Tenant, supply & catalogue
- `tenants.getTheme` (q) → white-label theme. `regions.list` (q). `config.effective` (q).
- `spots.nearby` (q, `{regionId}`) · `spots.ranked` (q) · `spots.get` (q) · **`spots.searchByRadius`** (q, `{center,radiusMeters,…}` — geohash bbox scan).
- `catalogue.listTiers` (q) · `pricing.skusForTier` (q) · `pricing.quoteModular` (q) · `reservations.priceQuote` (q).

## Reservations & fulfilment
- `reservations.createReservation` (m) → `{ reservationId }` (decrements stock; snapshot pricing).
- `reservations.cancel` (m, owner/staff) — pre-dispense; restores stock.
- `reservations.tracking` / `listForUser` (q). `fulfilment.*` (m) — sealed-custody chain (assemble→seal→stage→dispense→return→receive→qc); state machine + `custodyEvents`. Completing auto-settles payouts.

## Money
- `payments.*` — single active provider; deposit hold/capture/release (demo until keys). `payouts.settle` (m) · `payouts.listForReservation` (q) · **`payouts.ratePreview`** (q) — per-capability rates.

## Realtime, safety & privacy
- `chat.byReservation` (q — returns `{state, messages}`) · `chat.send` (m — block-guard + state-gate). `notifications.*`.
- `safety.block/unblock/myBlocks` · `reports.report/listOpen/resolve`.
- `privacy.exportMyData` (q, `{token}`) · `privacy.deleteMyAccount` (m, `{token}`) — GDPR.

## Admin & ops (RBAC-guarded)
- Overview/lists: `admin.overview`, `admin.metricsWindowed`, and paginated `admin.list{Reservations,AuditLogs,Payouts,Reviews,Users}Paged` (cursor).
- Management: reservations (refund/deposit), fees, payments provider, integrations (secrets write-only; read via `integrations.getSecret` **iq**), white-label, markets, roles, users, reviews moderation, **`markets.scaffoldMarket`** (m).
- Observability: `admin.listErrorsWindowed` (q). Metrics for internal-ops: **`metrics.opsSnapshot`** (q, optional `token` gate).

## Sync rules
1. One backend, many clients; a function added once is consumable everywhere — RBAC decides who.
2. Never trust a client-declared type or hidden route; the server guard is authoritative.
3. New/changed functions: update this doc + the satellites' typed calls together.
