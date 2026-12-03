## What this repository is

The app for service partners — the people who make a returned kit ready to go out again:

- **A queue of returned kits**, oldest first, each with its custody trail and seal history.
- **Inspect:** check every item against the packing list, note damage, take what's missing.
- **Decide:** launder and restock, repair, or retire an item — every outcome recorded.
- **Reseal** with a new numbered seal and send the kit back into stock at a rescue point.
- Account, security, settings and inbox come from the provider apps' shared layer, copied from
  [travel-rescue-partner](https://github.com/plinkdev1/travel-rescue-partner).

## Screens

Captured from the live app against a local backend by its browser journey (32 of 32 checks).

| Sign in | Service queue | A service job | Quality control | Earnings |
|:---:|:---:|:---:|:---:|:---:|
| <img src="./docs/screenshots/sign-in.png" width="170" alt="Sign in to work" /> | <img src="./docs/screenshots/queue.png" width="170" alt="Queue of returned kits" /> | <img src="./docs/screenshots/job.png" width="170" alt="A job with its outcome" /> | <img src="./docs/screenshots/quality-control.png" width="170" alt="Quality control at the hub" /> | <img src="./docs/screenshots/earnings.png" width="170" alt="Earnings" /> |

## Run it

```bash
npm install
EXPO_PUBLIC_CONVEX_URL=http://127.0.0.1:3210 npm run web    # against a local backend
npm run typecheck
```

The backend runs from [travel-rescue-customer](https://github.com/plinkdev1/travel-rescue-customer);
its `node e2e/live/servicer.cjs` drives this app through sign-in, an inspection and a reseal in
a real browser.
