# 🏗️ B2B Setup — stand up your own white-label tenant

This is the **operator setup guide**: how a B2B client takes this repo from clone to a **branded, live
rescue-kit marketplace**. For local dev/demo see [`RUN-LOCAL.md`](RUN-LOCAL.md); for the launch cadence see
the **30/60/90 Launch Playbook** in the `travel-rescue-ecosystem` bundle (`docs/LAUNCH-PLAYBOOK.md`).

> This repo is **canonical** — it owns the Convex backend the other apps consume. Set the backend up here,
> then point every app at it.

## 0. Prerequisites

- **Node ≥ 20** + **pnpm** (`npm i -g pnpm`).
- A **Convex** project for production (free to create); local/anonymous works for evaluation.
- Your own keys when you go live (payments, maps, email/push) — entered in Admin, **never in code**.

## 1. Install + verify (no network)

```bash
pnpm install
pnpm --filter @rebound/backend test       # convex-test, in-memory — should be green (87 tests)
pnpm --filter @rebound/backend typecheck
```

## 2. Bring the backend up

**Evaluation (local, no account):**
```bash
cd packages/backend
CONVEX_AGENT_MODE=anonymous npx convex dev          # http://127.0.0.1:3210
CONVEX_AGENT_MODE=anonymous npx convex run seed:run # demo tenant + data
```
**Production:** create a Convex project and `npx convex deploy` from `packages/backend`. Note your deployment URL.

## 3. Provision your tenant + owner

Accounts are **provisioned** (no self-signup). Seed creates a demo tenant; for production, create your tenant
record + the **`owner`** (superadmin) and add staff with least-privilege **RBAC** roles. All apps read branding
from `tenants.theme`, so this one tenant drives every surface.

## 4. Brand it (white-label)

1. Use the **operator-toolkit → Theme Studio** to pick colours/monogram/button style and **export the
   `tenants.theme` JSON**.
2. Paste it into **Admin → White-label**. Set your locales (16 supported, EN canonical).
3. Every app (customer/partner/servicer/driver + web) restyles **at runtime** — no rebuild.

## 5. Payments — pick exactly ONE provider

- **Admin → Payments**: choose **Lemon Squeezy (MoR)** / Stripe / PayPal (radio — **exactly one active per
  tenant**, structurally enforced; no duplicate payouts).
- **Admin → Integrations**: paste that provider's keys (encrypted, server-side only). Until a live key is in,
  the whole loop runs in clearly-labelled **test mode** — so you can configure everything before going live.

## 6. Markets, fees & supply

- **Admin → Markets** — your launch city + service-area geofence.
- **Admin → Fees & payouts** — handler / returner / delivery / pickup / storage / servicer splits. Model them
  first in operator-toolkit **Revenue estimator** + internal-ops **Settlements**.
- **Catalogue** — kit tiers (Essentials/Comfort/Premium) with item-by-item contents + price + deposit.
- **Supply** — import your first rescue points with operator-toolkit **Data importer** (spreadsheet → `spots` JSON).

## 7. Point the apps at your backend + deploy

Each app reads one env var (no keys in code):

| App | Env var | Deploy |
|---|---|---|
| Customer / Partner / Servicer / Driver (Expo) | `EXPO_PUBLIC_CONVEX_URL` | web export → any CDN; mobile → EAS build |
| Admin & Merchant (Next.js) | `NEXT_PUBLIC_CONVEX_URL` | Vercel / Node host |
| Internal-ops (Vite, **staff-only**) | `VITE_CONVEX_URL` | **private host only** — see the security note |

> **⚠️ Internal-ops is staff-only.** It reads live platform metrics from `metrics.opsSnapshot`, which
> in the PoC is a **public aggregate read** (no auth, so the no-login console can use it). It returns
> business aggregates only (per-tenant GMV, take rate, volumes) — **no PII** — but it is competitively
> sensitive. **Before exposing any real deployment publicly you must gate that query** (see §9) and host
> internal-ops behind your own access control. Locally / on the demo deployment it's fine as-is.

```bash
# customer web export example
cd apps/customer
EXPO_PUBLIC_CONVEX_URL=https://<your-deployment> npx expo export -p web
```

## 8. Keys reference (.env placeholders — never commit real keys)

See [`.env.example`](../.env.example). Third-party credentials live in **Admin → Integrations** (encrypted),
not in `.env`/code. The `.env` only points apps at the backend URL.

## 9. Go-live checklist

- [ ] `test` + `typecheck` green
- [ ] One payment provider active; live key entered in Integrations
- [ ] Theme + locales applied; markets/geofence set; fees configured
- [ ] First spots/hosts imported; kit tiers + deposit set
- [ ] A real end-to-end reservation completes (book → pay → pick up → return → deposit released → rate)
- [ ] Support + reviews moderation staffed; incident on-call set (internal-ops)
- [ ] **Gate `metrics.opsSnapshot`** before any public deployment: set **`OPS_METRICS_TOKEN`** on the
      deployment and **`VITE_OPS_TOKEN`** in internal-ops (the query then requires a matching token);
      host internal-ops privately. (At scale, move to a staff session + `requireActor(…, ANALYTICS_READ)`.)
- [ ] **Diagnostics:** watch **Admin → error feed** (`admin.listErrorsWindowed`) after launch.
- [ ] Follow the **30/60/90 Launch Playbook** to scale

## Guardrails

One active provider per tenant · keys in Admin Integrations (never code) · platform never custodies funds
(Stripe/PayPal/Lemon Squeezy rails) · provisioned accounts + least-privilege RBAC · privacy by design (GDPR).
