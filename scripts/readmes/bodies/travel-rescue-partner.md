## What this repository is

The app at every rescue point: a café, a hotel desk, a locker host, a host's apartment. Staff
sign in with the account they were invited to, and the station does the rest:

- **Hand a kit over** against the traveller's reservation code; the seal number is typed and
  checked against the record before the kit leaves the shelf.
- **Take a kit back** from any traveller, from any city, and check its seal in.
- **Rent to a walk-in** — someone who lost everything, phone included — with no app on their side.
- **Keep stock honest:** what is on the shelf, what is reserved, what is on its way.
- **Pick the nearest hand-over point** when a courier needs one, and chat with couriers and
  travellers about a live reservation.

This repo is also the **original of the provider apps' shared layer** — sign-in, the session
gate, account, security, settings, inbox, header and form pieces. The driver and servicer apps
receive a copy (`pnpm shared` in the canonical repo); what differs per app is in
[`lib/app.ts`](./lib/app.ts).

## Screens

| Queue | A live reservation | Walk-in rental |
|:---:|:---:|:---:|
| <img src="./docs/screenshots/02-queue.png" width="230" alt="Queue of reservations, nearest first" /> | <img src="./docs/screenshots/03-job.png" width="230" alt="Reservation with route, map and chat" /> | <img src="./docs/screenshots/08-walkin.png" width="230" alt="Renting a kit to a walk-in traveller" /> |
| **Earnings** | **Settings** | **Inbox** |
| <img src="./docs/screenshots/04-earnings.png" width="230" alt="Earnings" /> | <img src="./docs/screenshots/05-settings.png" width="230" alt="Settings: Maps or Waze" /> | <img src="./docs/screenshots/06-notifications.png" width="230" alt="Notifications" /> |

## Run it

```bash
npm install
EXPO_PUBLIC_CONVEX_URL=http://127.0.0.1:3210 npm run web    # against a local backend
npm run typecheck
```

The backend runs from [travel-rescue-customer](https://github.com/plinkdev1/travel-rescue-customer)
(see its *Run it*). A browser journey for this app — sign-in, invitation, hand-over with seal
check, return, walk-in — is `node e2e/live/partner.cjs` there. The typed API in
[`lib/convexApi.ts`](./lib/convexApi.ts) is generated; never edit it by hand.
