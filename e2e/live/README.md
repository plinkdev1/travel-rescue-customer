# Live journeys — every app, in a real browser, against a real backend

Each script here opens one app in a phone-sized browser window and walks through it the way a
person would, checking what the screen says at every step. They talk to a **real local backend**
— no mocks — so they prove the app and the backend agree.

| Script | App | Repository | Served on |
|---|---|---|---|
| `../../apps/customer/e2e/live/journey.cjs` | Traveller app | this one | http://localhost:8081 |
| `partner.cjs` | Partner (agents, hosts, hub staff) | `travel-rescue-partner` | http://localhost:8082 |
| `servicer.cjs` | Servicer | `travel-rescue-servicer` | http://localhost:8083 |
| `driver.cjs` | Driver | `travel-rescue-driver` | http://localhost:8084 |

The ports are the ones e-mailed links point at on a local backend (`packages/backend/convex/lib/env.ts`),
so "open the link in the e-mail" works in the journey exactly as it does for a person.

They live in this repository, not in each app's, because they need the backend: they re-seed it,
read the e-mails it captured and issue an invitation from the command line.

## Run one

1. **Backend**, with development settings (once per machine for the second line):

   ```bash
   pnpm --filter @rebound/backend dev          # terminal 1 — leave running
   pnpm --filter @rebound/backend dev:env      # demo sign-in on, e-mail captured instead of sent
   ```

2. **The app**, built against that backend and served on its port. For a satellite:

   ```bash
   cd ../travel-rescue-partner
   EXPO_PUBLIC_CONVEX_URL=http://127.0.0.1:3210 npx expo export -p web --output-dir dist
   E2E_PORT=8082 E2E_DIR="$PWD/dist" node ../travel-rescue-customer/apps/customer/e2e/serve.mjs   # terminal 2
   ```

3. **The journey**:

   ```bash
   node e2e/live/partner.cjs
   ```

It prints one line per check and ends with `53/53 checks passed.` (and exit code 0), or lists
what failed together with any error the browser logged. Screenshots are written to
`e2e/live/screenshots/<app>/` (git-ignored).

| Setting | Default | For |
|---|---|---|
| `E2E_PARTNER_URL`, `E2E_DRIVER_URL`, `E2E_SERVICER_URL` | the ports above | an app served elsewhere |
| `E2E_BACKEND_URL` | `http://127.0.0.1:3210` | a local backend on another port |
| `E2E_CHROMIUM_PATH` | Playwright's own download | a Chromium that is already installed |
| `E2E_SHOTS_DIR` | `e2e/live/screenshots/<app>` | where screenshots go |

## What they will not do

**They erase and re-seed the backend they talk to.** Each one refuses to start unless
`packages/backend/.env.local` points at a local deployment (`anonymous:` or `local:`).
Never point one at a deployment with real data.

They are not part of `pnpm test` or `pnpm test:e2e`: those run without a backend. Run the
journeys before a release, and after any change to sign-in, to a screen's data, or to the
shared provider layer (`pnpm shared`).

## What each one covers

- **Partner** — the introduction; sign-in; every screen refusing a signed-out visitor; a new
  account with no work; an invitation turning it into an agent; the agent's queue; an open job
  from offer to hand-over; chat; location sharing; the sealed handover (wrong seal number
  refused, right one accepted, the number never displayed); earnings; inbox; settings; a host
  renting to a walk-in; hub staff sealing a kit and sending it to the nearest hand-over point.
- **Driver** — the same start; an open leg that shows only its area; accepting, the seal check,
  delivering, being paid once; earnings; settings.
- **Servicer** — the same start; a returned kit from inspection to outcome; quality control at
  the trusted hub (open a sealed return, pass it); earnings; settings.
- **Traveller** — see `apps/customer/e2e/README.md`.

`lib.cjs` holds what they share: opening the browser, re-seeding, reading captured e-mail, and the
"newcomer" steps every provider app has in common.
