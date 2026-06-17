# Backup, restore & disaster recovery

All durable state lives in **one Convex deployment** (owned by this repo). File blobs live in Convex
storage. There is no separate database to back up — back up the Convex deployment.

## What holds state
- **Convex tables** (`schema.ts`) — the entire domain (tenancy, catalogue, reservations, payments,
  payouts, custody, users, audit, errorLogs, …).
- **Convex file storage** — uploaded images (avatars, spot/custody/review photos) by `_storage` id.
- **Nothing app-side** — every client is a pure reader of this deployment.

## Back up (Convex)
```bash
cd packages/backend
# Full snapshot of all tables + file storage (run on a schedule)
npx convex export --path backups/rebound-$(date +%F).zip
```
- Run **daily** (cron / CI) for production; keep ≥30 days, store off-site (S3/GCS), encrypt at rest.
- `convex export` includes file storage; verify the archive size each run.

## Restore
```bash
cd packages/backend
npx convex import --replace backups/rebound-YYYY-MM-DD.zip   # ⚠️ overwrites the target deployment
```
- Restore into a **staging** deployment first and smoke-test (`pnpm --filter @rebound/backend smoke`) before touching production.
- Point apps at the restored URL via `EXPO_PUBLIC_CONVEX_URL` / `NEXT_PUBLIC_CONVEX_URL` / `VITE_CONVEX_URL`.

## Seed / reset (non-prod)
```bash
npx convex run seed:reset   # clears
npx convex run seed:run     # repopulates Lisbon + London demo data
```
Use for demos and tests — **never** against production data.

## Local / evaluation note
`CONVEX_AGENT_MODE=anonymous npx convex dev` runs a **local** deployment whose data persists on disk
across restarts. In an ephemeral build container, that disk is **not durable** — anything worth keeping
must be `convex export`-ed out (or the work committed/pushed). Production uses a real Convex project
(`npx convex deploy`), which Convex manages with its own durability + PITR options.

## DR runbook (summary)
1. **Detect** (Admin → error feed `admin.listErrorsWindowed`, provider/Convex status).
2. **Decide** rollback vs restore; announce via internal-ops Incident Commander.
3. **Restore** latest good export → staging → smoke → cut over apps' env URLs.
4. **Reconcile** payments/payouts against the provider dashboard (the ledger is the source of truth;
   settlement is idempotent, so re-running can't double-pay).
5. **Postmortem** + adjust backup cadence.

## Cadence checklist
- [ ] Daily automated `convex export` to off-site, encrypted storage (≥30-day retention).
- [ ] Monthly **test restore** into staging + smoke test.
- [ ] Provider (Stripe/LS/PayPal) data reconcilable from the `payments`/`payouts` ledger.
