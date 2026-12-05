<div align="center">

<img src="./docs/brand/readme-banner.jpg" alt="Travel Rescue — The traveller's app + the backend" width="100%" />

# Travel Rescue · Canonical repo

**Find a sealed kit nearby or have it delivered, book it, follow it, hand it back. This repo also owns the one Convex backend every other app talks to.**

![status](https://img.shields.io/badge/status-proof%20of%20concept-FF5A1F)
![role](https://img.shields.io/badge/role-Canonical%20%C2%B7%20Expo%20%2B%20Convex-6B6862)
![backend tests](https://img.shields.io/badge/backend%20tests-279%20tests-1E8A5F)

<a href="#the-idea-in-one-minute">The idea</a> · <a href="#the-storefront">The storefront</a> · <a href="#what-this-repository-is">This repository</a> · <a href="#the-platform">The platform</a> · <a href="#where-it-stands">Where it stands</a> · <a href="#ownership">Ownership</a>

</div>

> [!TIP]
> ### Try it — no setup, no account
>
> | On | Download |
> |---|---|
> | **Windows 10/11** | [Travel Rescue Sandbox for Windows](https://github.com/plinkdev1/travel-rescue-customer/raw/main/downloads/Travel-Rescue-Sandbox-Windows.zip) |
> | **Mac (Apple silicon, M1–M4)** | [Travel Rescue Sandbox for Apple silicon](https://github.com/plinkdev1/travel-rescue-customer/raw/main/downloads/Travel-Rescue-Sandbox-Mac-Apple-silicon.zip) |
> | **Mac (Intel)** | [Travel Rescue Sandbox for Intel Macs](https://github.com/plinkdev1/travel-rescue-customer/raw/main/downloads/Travel-Rescue-Sandbox-Mac-Intel.zip) |
> | **Android phone** | [Traveller app](https://github.com/plinkdev1/travel-rescue-customer/raw/main/downloads/travel-rescue-traveller.apk) |
>
> <details><summary><b>How to try it</b> (two minutes)</summary>
>
> **On a computer**
> 1. Download the sandbox for your computer and unzip it.
> 2. Open **Travel Rescue Sandbox** — on Windows the `.exe` inside the folder (if SmartScreen appears: *More info → Run anyway*); on a Mac, right-click the app → *Open* the first time. These test builds aren't code-signed — signing needs paid Apple and Microsoft certificates, which a proof of concept doesn't carry; the software is the same either way.
> 3. A launcher opens with every prototype — the traveller app, the rescue-point, courier and servicer apps, the admin console, the website, the operations console and the operator toolkit — each running on this computer against its own backend with sample data. Nothing leaves the machine.
> 4. Open any app and press **Try the demo** on its sign-in screen. *Reset sample data* in the launcher starts over.
>
> **On an Android phone**
> 1. Keep the sandbox running on your computer.
> 2. Download the app to the phone and install it (Android asks to allow installs from that source the first time).
> 3. Put the phone on the same Wi-Fi as the computer.
> 4. On the app's sign-in screen tap **Backend: … · Change** and enter the address the launcher shows.
> 5. Press **Try the demo**.
>
> A proof of concept: cities, prices, reviews and brands are samples; payments are simulated.
> </details>

> [!NOTE]
> **This is a proof of concept**, built end to end by one developer to show product and
> engineering range: 8 apps on one real-time backend, white-label from day one, in
> two brand editions. It is not a launched company. Cities, prices, reviews and brands on
> screen are samples; payments are simulated.

## The idea in one minute

**The problem.** Millions of bags go astray every year, and the traveller standing at an
empty carousel has the same problem every time: nothing to wear tonight, nothing to brush
their teeth with, and a day of shopping ahead of them. The cause varies — the airline lost
it, it was stolen while they looked the other way, it went over the side of a boat — the
moment doesn't.

**The answer.** A sealed, ready-packed rescue kit — clothes in their size, new toiletries,
a charger, a bag — waiting at a café, hotel or locker nearby, or delivered, in about twenty
minutes. When the luggage turns up, they reseal the kit and drop it at any point and the
deposit comes back. Or they keep it and pay its full value. Nobody has to decide at the
worst moment of their trip.

**Why it can work.** Brands pay for a place in the kits, tier by tier — a captive,
high-intent customer opening their product at exactly the moment they need it. And the hard
part, a network of lockers and partner shops in every city, already exists: a luggage-storage
network could carry the kits on shelves it already has, for the same travellers.

## The storefront

The Travel Rescue website — how a traveller first meets the product. Four kit tiers, a booking flow
in the commerce style, built for phones first.

| Home | Four kit tiers |
|:---:|:---:|
| <img src="./docs/brand/site-home.png" width="420" alt="Travel Rescue home page" /> | <img src="./docs/brand/site-kits.png" width="420" alt="Travel Rescue kit tiers: Essentials, Comfort, Premium, Luxury" /> |
| **A kit page** | **On a phone** |
| <img src="./docs/brand/site-kit-page.png" width="420" alt="Travel Rescue Luxury Kit page" /> | <img src="./docs/brand/site-phone.png" width="200" alt="Travel Rescue home page on a phone" /> |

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

## The platform

One Convex backend, owned by [travel-rescue-customer](https://github.com/plinkdev1/travel-rescue-customer), and the
apps around it. Each app is its own repository and talks to the backend through one typed
API file generated from the backend (261 public functions).

| Repository | For | Built with | What it does |
|---|---|---|---|
| **travel-rescue-customer** (this repo) | Travellers | Expo (iOS · Android · web) | customer app + backend |
| [travel-rescue-partner](https://github.com/plinkdev1/travel-rescue-partner) | Rescue points: spot owners, agents, hosts | Expo (mobile) | rescue points |
| [travel-rescue-driver](https://github.com/plinkdev1/travel-rescue-driver) | Couriers | Expo (mobile) | delivery and returns |
| [travel-rescue-servicer](https://github.com/plinkdev1/travel-rescue-servicer) | Service partners | Expo (mobile) | inspection and refurbishment |
| [travel-rescue-admin](https://github.com/plinkdev1/travel-rescue-admin) | Operators and brand partners | Next.js (web) | Admin and brand console |
| [travel-rescue-internal-ops](https://github.com/plinkdev1/travel-rescue-internal-ops) | Platform staff | Vite (web) | Internal operations console |
| [travel-rescue-operator-toolkit](https://github.com/plinkdev1/travel-rescue-operator-toolkit) | New operators | Vite (web) | Operator toolkit |
| [travel-rescue-website](https://github.com/plinkdev1/travel-rescue-website) | Visitors | Vite (web) | two editions |

The same apps ship as a second brand, **Rebound**, in
[rebound-ecosystem-bundle](https://github.com/plinkdev1/rebound-ecosystem-bundle); everything visual comes from the
tenant's theme, so a new edition is configuration, not a fork. The whole family, with a
screenshot tour of every surface, is in [travel-rescue-ecosystem](https://github.com/plinkdev1/travel-rescue-ecosystem).

## Where it stands

What is verified:

- The backend's 279 tests in 58 files run in memory with `convex-test`, and the type
  checker passes in every app.
- Real browser journeys drive the customer, partner, driver, servicer and admin apps against a
  local backend: sign in, invitations, hand-overs, deliveries, inspections, money actions.
- Sign-in is real (Convex Auth): every function finds the caller from the session, never from
  an argument; each app has its own sign-in; staff join by invitation only.

What is not done yet, on purpose and in writing ([audit](https://github.com/plinkdev1/travel-rescue-customer/blob/main/docs/AUDIT-2026-11.md)):

- **Payments are simulated.** Stripe Connect is the proposed provider, pending the owner's
  decision; exactly one provider is ever active per operator.
- **Third-party keys are obfuscated, not encrypted**, in the Integrations table. Real
  encryption comes before any real key is stored.
- Tenant separation and money handling are being hardened in the order the audit sets.

## Ownership

© 2026 [plinkdev1](https://github.com/plinkdev1). All rights reserved. Shared for evaluation as a proof of concept;
no licence to use, copy or deploy it is granted without written permission. Brand names inside
the kits are fictional stand-ins. Payment-scheme and other third-party marks belong to their
owners and appear only to show accepted payment methods.
