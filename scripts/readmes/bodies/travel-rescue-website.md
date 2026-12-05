## What this repository is

The Travel Rescue marketing website. It follows the conventions of a modern commerce theme —
a hero carousel with a spinning offer badge, showroom kit cards, a product shelf, a kit page
with a sticky booking bar, quick view, a booking drawer — adapted to a product that is rented,
sealed and returned rather than bought.

Everything that makes it Travel Rescue — signal orange on warm paper, wide Archivo type, the
lifebuoy mark, the offer code, the copy — sits in one brand file,
[`src/brands/travelRescue.ts`](./src/brands/travelRescue.ts). The Rebound website is generated
from this one with Rebound's brand file, in
[rebound-ecosystem-bundle](https://github.com/plinkdev1/rebound-ecosystem-bundle).

## Screens

| Home | Four kit tiers |
|:---:|:---:|
| <img src="./docs/screenshots/01-home.png" width="420" alt="Home page with hero carousel and spinning offer badge" /> | <img src="./docs/screenshots/02-kit-cards.png" width="420" alt="Four showroom cards: Essentials, Comfort, Premium, Luxury" /> |
| **Every kit, item by item** | **Kit page** |
| <img src="./docs/screenshots/03-kit-shelf.png" width="420" alt="Product shelf with four kits" /> | <img src="./docs/screenshots/04-kit-page.png" width="420" alt="Luxury Kit page with gallery and booking" /> |

| Phone · home | Phone · terms of rental |
|:---:|:---:|
| <img src="./docs/screenshots/07-phone-home.png" width="230" alt="Home page on a phone" /> | <img src="./docs/screenshots/09-phone-legal.png" width="230" alt="Terms of rental on a phone" /> |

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
- **Checked:** no sideways overflow at 320, 360, 375, 390, 414 or 430 px on any page, no console errors, keyboard focus kept inside dialogs, every control labelled.

## Run it

```bash
npm install
npm run dev               # http://localhost:5173
npm run build             # → dist/
npm run typecheck
```

The build is a single `index.html` with its images beside it, so it opens straight from disk
— no server needed to review it.

Where things live: brand files in [`src/brands/`](./src/brands), copy and kit data in
[`src/content.ts`](./src/content.ts), shared UI in [`src/ui/`](./src/ui), page sections in
[`src/sections/`](./src/sections), the design brief in [`docs/DESIGN-BRIEF.md`](./docs/DESIGN-BRIEF.md).
