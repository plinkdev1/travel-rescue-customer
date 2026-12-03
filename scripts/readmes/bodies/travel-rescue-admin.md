## What this repository is

The back office for an operator and its brand partners, in one Next.js console. What a person
sees depends on what they are allowed to do: every page and every action is checked against
their permissions, in the browser and again on the server.

- **Reservations and money:** search, timelines, refunds, deposit releases and overrides —
  each money action behind a permission and a confirmation.
- **Network:** rescue points and nodes, stock and custody, couriers and servicers, reviews.
- **Catalogue and brands:** the four kit tiers, their items and variations, sponsored
  placements, and a brand portal where a partner sees only its own products and figures.
- **Business settings:** fees and payouts, markets and geofences, protection plans, the white-label
  theme, and the payment provider — one at a time, switched with a confirmation.
- **People:** invite someone with a role; they create their own account with that address and
  accept. Nobody can give themselves a role, or hand out a permission they don't hold.
- **Integrations:** third-party keys entered here, read only on the server, with deployment checks.

## Screens

![Overview](./docs/screenshots/01-overview.png)

| Reservations | Payments |
|:---:|:---:|
| ![Reservations](./docs/screenshots/02-reservations.png) | ![Payments — one provider at a time](./docs/screenshots/04-payments.png) |
| **Users and invitations** | **Brand portal** |
| ![Users and invitations](./docs/screenshots/12-users.png) | ![Brand portal](./docs/screenshots/13-brand-portal.png) |
| **White-label theme** | **Markets** |
| ![White-label theme](./docs/screenshots/07-white-label.png) | ![Markets and geofences](./docs/screenshots/08-markets.png) |

## Run it

```bash
npm install
NEXT_PUBLIC_CONVEX_URL=http://127.0.0.1:3210 npm run dev     # against a local backend
npm run typecheck
```

The backend runs from [travel-rescue-customer](https://github.com/plinkdev1/travel-rescue-customer).
Create the first owner there with
`npx convex run bootstrap:inviteOwner '{"email":"you@example.com"}'`; its
`node e2e/live/admin.cjs` signs in, invites, and runs the money actions in a real browser.
The typed API in [`lib/api.ts`](./lib/api.ts) wraps a generated file — never edit that by hand.
