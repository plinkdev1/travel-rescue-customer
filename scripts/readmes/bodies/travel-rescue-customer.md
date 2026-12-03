## What this repository is

The canonical repository. It holds three things:

1. **The traveller's app** (`apps/customer`, Expo — iOS, Android and web): find a rescue point
   on the map or ask for delivery, choose a kit tier and size, rent or keep each piece, pay a
   refundable deposit, follow the sealed kit to the hand-over, return it anywhere, rate it.
2. **The backend** (`packages/backend`, Convex): one real-time backend for every app — 50
   tables, reservations, pricing, payments, custody, payouts, roles, sign-in, invitations,
   notifications, markets. It deploys from here and nowhere else.
3. **What the other apps share** — the typed API, translations and design tokens — and the
   scripts that copy them into each app until they are published as packages.

## Screens

| Map home | Rescue point | Choose a kit |
|:---:|:---:|:---:|
| <img src="./docs/screenshots/02-home.png" width="230" alt="Map of nearby rescue points" /> | <img src="./docs/screenshots/03-spot-detail.png" width="230" alt="A rescue point with kits in stock" /> | <img src="./docs/screenshots/05-book-tier.png" width="230" alt="Kit tiers" /> |
| **Sign in** | **Review and pay** | **Where you'll return it** |
| <img src="./docs/screenshots/sign-in.png" width="230" alt="Sign in or create an account" /> | <img src="./docs/screenshots/review.png" width="230" alt="Booking summary with a discount code" /> | <img src="./docs/screenshots/delivery-return.png" width="230" alt="Choose where to return the kit" /> |
| **Your bookings** | **Sign-in and security** | **Follow the sealed kit** |
| <img src="./docs/screenshots/bookings.png" width="230" alt="Bookings" /> | <img src="./docs/screenshots/security.png" width="230" alt="Password and signed-in devices" /> | <img src="./docs/screenshots/13-track.png" width="230" alt="Custody and seal trail" /> |

The second and third rows were captured from the live app against a local backend by its
browser journey (34 of 34 checks).

## Inside the backend

- **One state machine** for every reservation
  ([`reservationStateMachine.ts`](./packages/backend/convex/lib/reservationStateMachine.ts)):
  every status change is checked and leaves a timeline entry.
- **Money in integer minor units** with an explicit currency, never floats; every quote goes
  through one pure, tested pricing module.
- **A sealed custody chain:** the seal number is checked and recorded at every hand-over —
  rescue point, courier, traveller, servicer.
- **Exactly one payment provider per operator**, enforced in code, so nobody is ever paid twice.
- **Roles and permissions** checked on the server for every privileged action; operators can
  add their own roles but can never hand out a permission they do not hold.
- **Real sign-in** (Convex Auth): each app has its own sign-in, the caller always comes from the
  session, staff join only by invitation, demo accounts are fenced off from real data.
- **White-label at runtime:** each operator's theme, markets, fees and keys live in the
  database and are edited in the admin console — no redeploy, no fork.

## Run it

```bash
pnpm install
pnpm --filter @rebound/backend test        # the whole backend, in memory, no network
pnpm --filter @rebound/backend typecheck

# a real local backend (no account needed) and the app against it
CONVEX_AGENT_MODE=anonymous pnpm --filter @rebound/backend dev    # http://127.0.0.1:3210
pnpm --filter @rebound/backend seed
cd apps/customer && EXPO_PUBLIC_CONVEX_URL=http://127.0.0.1:3210 npx expo start --web
```

| Command | What it does |
|---|---|
| `pnpm api --sync` | Regenerate the typed API from the backend and copy it into every app |
| `pnpm shared` | Copy translations and the provider apps' shared layer into the satellites |
| `pnpm api --check && pnpm shared --check` | Fail if any copy has drifted (run before every push) |
| `node e2e/live/<app>.cjs` | Drive an app in a real browser against a local backend |
| `node scripts/readmes/readmes.mjs` | Rebuild every README in both editions from one source |
| `pnpm tasklog --check` | Fail if the task log views are stale |

## Documents

[Setup](./docs/SETUP.md) · [Run everything locally](./docs/RUN-LOCAL.md) ·
[Audit](./docs/AUDIT-2026-11.md) · [Ecosystem flows](./docs/ECOSYSTEM-FLOWS.md) ·
[Backend contract](./docs/BACKEND-CONTRACT.md) · [Technical reference](./docs/TECHNICAL-REFERENCE.md) ·
[Roadmap](./ROADMAP.md) · [Task log](./TASKLOG.md) · [Pitch brief](./docs/PITCH-BRIEF.md) ·
[Product spec](./demodocs/PRD.md)
