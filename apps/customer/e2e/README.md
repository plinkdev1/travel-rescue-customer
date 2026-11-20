# Customer app — Playwright e2e

App-level end-to-end tests that drive the **exported web build** (`apps/customer/dist`)
in a headless mobile Chromium, complementing the backend `vitest`/`convex-test`
suite (which covers functions in-memory) and the `smoke` script (core loop via
`convex run`).

## What's here

| File | Purpose |
| --- | --- |
| `playwright.config.ts` | Serves `dist/` (see `serve.mjs`) on `127.0.0.1:4310`, mobile-Chromium profile, `webServer` + `baseURL` wired. |
| `serve.mjs` | Tiny static server with SPA fallback (Expo Router client routing). |
| `smoke.spec.ts` | **No backend required.** Asserts the bundle boots: React mounts into `#root`, the title is set, the splash/onboarding renders, and no uncaught errors. |
| `funnel.spec.ts` | **Requires a seeded backend.** Home (spots + how-it-works), Profile (signed-out prompt), Sign-in screen. Auto-skips when no backend is reachable, so CI stays green without one. |

## Prerequisites

```bash
pnpm install
pnpm exec playwright install chromium       # one-time browser download
pnpm --filter @rebound/customer build        # produce apps/customer/dist (web export)
```

## Run

```bash
# Boot smoke only (no backend) — the funnel specs skip automatically.
pnpm test:e2e

# Full suite, including the funnel, against a seeded local backend:
pnpm --filter @rebound/backend dev      # terminal 1 (CONVEX_AGENT_MODE=anonymous)
pnpm --filter @rebound/backend seed     # terminal 2 (one-off)
pnpm --filter @rebound/customer build   # (re)export against that backend
pnpm test:e2e                           # terminal 3

pnpm test:e2e:report                    # open the last HTML report (CI runs)
```

The export bakes `EXPO_PUBLIC_CONVEX_URL` at build time (default
`http://127.0.0.1:3210`). Point the funnel specs at a different deployment with
`E2E_CONVEX_URL=…` (used only for the reachability probe) and rebuild the export
against the same URL.

## The live journey (`live/journey.cjs`)

One script that walks the traveller's whole journey in a real browser against a real local
backend: a quote while signed out, sign-up through the e-mailed link (with the selection kept),
personal details, security, a booking with a discount code, a delivery to a saved address,
sign-out, password and link sign-in, password reset, and the shared demo account — 34 checks.

It is separate from `pnpm test:e2e` because it needs the backend running with development
settings and the app served on the address e-mailed links point at. **It re-seeds the backend**
and therefore refuses anything but a local deployment. How to run it is at the top of the file.

## Notes

- The mobile-Chromium profile (`devices["Pixel 5"]`) mirrors the screenshot
  scripts' viewport. `--no-sandbox` is set for the CI/dev container.
- This is the harness called out in `ROADMAP.md` → *Platform quality & ops →
  Testing*. Extend `funnel.spec.ts` with the booking funnel (dates → tier →
  review → reserve) once a stable seeded reservation id is wired in.
