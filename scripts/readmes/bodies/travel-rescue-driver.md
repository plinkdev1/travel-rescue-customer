## What this repository is

The courier's app. Couriers are invited, sign in, and work legs:

- **Available legs**, nearest first, each with what it pays before it is accepted.
- **A leg:** collect the sealed kit from a rescue point (seal checked), follow the route on the
  map or open Google Maps or Waze, hand it over at the traveller's door (seal checked again),
  or carry a return back.
- **A pay breakdown per leg** — base, distance, waiting — and a running total.
- **A frozen copy of the leg** while it is being finished, so a change elsewhere can't pull it
  out from under the courier.
- Account, security, settings and inbox come from the provider apps' shared layer, copied from
  [travel-rescue-partner](https://github.com/plinkdev1/travel-rescue-partner).

## Screens

Captured from the live app against a local backend by its browser journey (31 of 31 checks).

| Sign in | Available legs | A leg and its pay | Leg complete | Earnings |
|:---:|:---:|:---:|:---:|:---:|
| <img src="./docs/screenshots/sign-in.png" width="170" alt="Sign in to work" /> | <img src="./docs/screenshots/legs.png" width="170" alt="Available legs" /> | <img src="./docs/screenshots/leg.png" width="170" alt="A leg with its pay breakdown" /> | <img src="./docs/screenshots/leg-complete.png" width="170" alt="Leg complete" /> | <img src="./docs/screenshots/earnings.png" width="170" alt="Earnings" /> |

## Run it

```bash
npm install
EXPO_PUBLIC_CONVEX_URL=http://127.0.0.1:3210 npm run web    # against a local backend
npm run typecheck
```

The backend runs from [travel-rescue-customer](https://github.com/plinkdev1/travel-rescue-customer);
its `node e2e/live/driver.cjs` drives this app through sign-in, a delivery and a return in a
real browser. Files marked as shared are copies — change them in the partner repo.
