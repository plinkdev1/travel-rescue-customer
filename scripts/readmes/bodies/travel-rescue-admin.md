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

Captured from the live console against a local backend by its browser journey (17 of 17 checks).

![Overview](./docs/screenshots/overview-live.png)

| Sign in | Users and invitations |
|:---:|:---:|
| ![Sign in to the console](./docs/screenshots/sign-in.png) | ![Users and invitations](./docs/screenshots/users-invitations.png) |
| **A refund, confirmed first** | **Payments — one provider at a time** |
| ![Refund confirmation](./docs/screenshots/refund-confirm.png) | ![Payments](./docs/screenshots/04-payments.png) |
| **Brand portal** | **White-label theme** |
| ![Brand portal](./docs/screenshots/13-brand-portal.png) | ![White-label theme](./docs/screenshots/07-white-label.png) |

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
