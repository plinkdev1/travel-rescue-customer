## What this repository is

The marketing website, built once and branded twice. It follows the conventions of a modern
commerce theme — a hero carousel with a spinning offer badge, showroom kit cards, a product
shelf, a kit page with a sticky booking bar, quick view, a booking drawer — adapted to a
product that is rented, sealed and returned rather than bought.

`VITE_BRAND` picks the edition: **Travel Rescue** (wide Archivo type, signal orange) or
**Rebound** (Hanken Grotesk, indigo). Colours, type, logo, offer code and copy all come from
one brand file; no component knows which edition it is in.

## Screens

| Home — Travel Rescue | Four kit tiers |
|:---:|:---:|
| <img src="./docs/screenshots/01-home.png" width="420" alt="Home page with hero carousel and spinning offer badge" /> | <img src="./docs/screenshots/02-kit-cards.png" width="420" alt="Four showroom cards: Essentials, Comfort, Premium, Luxury" /> |
| **Every kit, item by item** | **Kit page** |
| <img src="./docs/screenshots/03-kit-shelf.png" width="420" alt="Product shelf with four kits" /> | <img src="./docs/screenshots/04-kit-page.png" width="420" alt="Luxury Kit page with gallery and booking" /> |
| **Home — Rebound** | **How it works — Rebound** |
| <img src="./docs/screenshots/05-rebound-home.png" width="420" alt="Rebound edition home page" /> | <img src="./docs/screenshots/06-rebound-how.png" width="420" alt="Rebound how-it-works page" /> |

| Phone · home | Phone · kit | Phone · terms |
|:---:|:---:|:---:|
| <img src="./docs/screenshots/07-phone-home.png" width="230" alt="Home page on a phone" /> | <img src="./docs/screenshots/08-phone-kit.png" width="230" alt="Kit page on a phone, Rebound" /> | <img src="./docs/screenshots/09-phone-legal.png" width="230" alt="Terms of rental on a phone" /> |

## What is in it

- **Pages:** home, a page per kit (Essentials, Comfort, Premium, Luxury), how it works, partners,
  cities, story, contact, FAQ, account, privacy, terms of rental, cookies, and a 404.
- **Motion:** hero crossfade with a slow zoom, counter-running outlined marquees, a spinning
  offer badge set in a cut-out of the hero photo, a shelf that advances on its own and pauses
  under the pointer, words that fill in as you scroll, drifting photos on a dark band.
  With *reduce motion* on, the big movements stop and the ambient loops slow down.
- **Imagery:** every photo, product shot and 3D icon was generated for this project in Figma —
  no stock, no third-party brand. Payment marks in the footer are the schemes' own (licences in
  [`public/pay/LICENSES.md`](./public/pay/LICENSES.md)).
- **Checked:** no sideways overflow at 320, 360, 375, 390, 414 or 430 px on any page of either
  edition, no console errors, keyboard focus kept inside dialogs, every control labelled.

## Run it

```bash
npm install
npm run dev               # Travel Rescue at http://localhost:5173
npm run dev:rebound       # Rebound
npm run build             # both editions → dist/travel-rescue and dist/rebound
npm run typecheck
```

Each build is a single `index.html` with its images beside it, so it opens straight from disk
— no server needed to review it.

Where things live: brand files in [`src/brands/`](./src/brands), copy and kit data in
[`src/content.ts`](./src/content.ts), shared UI in [`src/ui/`](./src/ui), page sections in
[`src/sections/`](./src/sections), the design brief in [`docs/DESIGN-BRIEF.md`](./docs/DESIGN-BRIEF.md).
