## What this repository is

Four tools for someone deciding whether to open a market, and then opening it:

1. **Revenue planner** — a six-, twelve- or twenty-four-month projection from supply and price
   assumptions, using the platform's real revenue lines: rental commission, delivery fees,
   subscriptions and brand placements. Run-rate, break-even month, chart, CSV export.
2. **Data importer** — paste rescue points from a spreadsheet, map the columns, validate, and
   export the file the admin console imports.
3. **Handbook generator** — a few operating choices in, an operator handbook out: daily, weekly
   and monthly routines, deposits and damage, compliance, incidents.
4. **Theme studio** — choose colours, mark and button style, preview them on a small app
   surface, and export the theme the admin console takes for white-labelling.

## Screens

| Revenue planner | Data importer |
|:---:|:---:|
| <img src="./docs/screenshots/01-revenue.png" width="420" alt="Revenue planner" /> | <img src="./docs/screenshots/02-data.png" width="420" alt="Data importer" /> |
| **Handbook generator** | **Theme studio** |
| <img src="./docs/screenshots/03-handbook.png" width="420" alt="Operator handbook generator" /> | <img src="./docs/screenshots/04-theme.png" width="420" alt="Theme studio" /> |

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static files in dist/ — host anywhere
```

It needs no backend. The toolkit's own name, colours and logo are set in
[`src/branding.config.ts`](./src/branding.config.ts) and `tailwind.config.js`. Projections are
indicative; tune the assumptions to the market.
