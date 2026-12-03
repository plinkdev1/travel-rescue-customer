## What this repository is

The app for service partners — the people who make a returned kit ready to go out again:

- **A queue of returned kits**, oldest first, each with its custody trail and seal history.
- **Inspect:** check every item against the packing list, note damage, take what's missing.
- **Decide:** launder and restock, repair, or retire an item — every outcome recorded.
- **Reseal** with a new numbered seal and send the kit back into stock at a rescue point.
- Account, security, settings and inbox come from the provider apps' shared layer, copied from
  [travel-rescue-partner](https://github.com/plinkdev1/travel-rescue-partner).

## Screens

| Service queue | Inspect and decide | Earnings | Settings |
|:---:|:---:|:---:|:---:|
| <img src="./docs/screenshots/02-queue.png" width="200" alt="Queue of returned kits" /> | <img src="./docs/screenshots/03-job.png" width="200" alt="Inspection with outcome" /> | <img src="./docs/screenshots/04-earnings.png" width="200" alt="Earnings" /> | <img src="./docs/screenshots/05-settings.png" width="200" alt="Settings" /> |

## Run it

```bash
npm install
EXPO_PUBLIC_CONVEX_URL=http://127.0.0.1:3210 npm run web    # against a local backend
npm run typecheck
```

The backend runs from [travel-rescue-customer](https://github.com/plinkdev1/travel-rescue-customer);
its `node e2e/live/servicer.cjs` drives this app through sign-in, an inspection and a reseal in
a real browser.
