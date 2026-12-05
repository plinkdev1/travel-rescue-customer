# Business documents

| Document | Travel Rescue | Rebound |
|---|---|---|
| Pitch deck — problem, answer, how it's easy, brands, airlines, the network fit (13 slides) | [PDF](./decks/out/travel-rescue/pitch-deck.pdf) | [PDF](./decks/out/rebound/pitch-deck.pdf) |
| Investor deck — the pitch plus market, unit economics, scenarios, break-even, item lifecycle, the operator's view and the hard questions (22 slides) | [PDF](./decks/out/travel-rescue/investor-deck.pdf) | [PDF](./decks/out/rebound/investor-deck.pdf) |
| Business plan (A4) | [PDF](./decks/out/travel-rescue/business-plan.pdf) | [PDF](./decks/out/rebound/business-plan.pdf) |
| Questions and answers (A4) | [PDF](./decks/out/travel-rescue/faq.pdf) | [PDF](./decks/out/rebound/faq.pdf) |
| One-pagers: travellers · partners · brands · airlines and insurers | [1](./decks/out/travel-rescue/one-pager-travellers.pdf) · [2](./decks/out/travel-rescue/one-pager-partners.pdf) · [3](./decks/out/travel-rescue/one-pager-brands.pdf) · [4](./decks/out/travel-rescue/one-pager-airlines-insurers.pdf) | [1](./decks/out/rebound/one-pager-travellers.pdf) · [2](./decks/out/rebound/one-pager-partners.pdf) · [3](./decks/out/rebound/one-pager-brands.pdf) · [4](./decks/out/rebound/one-pager-airlines-insurers.pdf) |
| Financial model — 3 scenarios, 5 years, P&L to EBITDA, break-even, unit economics, item lifecycle, market check (Excel, 685 formulas) | [XLSX](./RescueKit-Financial-Model.xlsx) | same |
| The operator's view — pros, concerns and answers, the pilot | [Markdown](./OPERATOR-VIEW.md) | — |

Rebuild everything after changing an assumption:

```bash
python3 docs/business/model/build_model.py                 # the workbook
python3 <xlsx-skill>/scripts/recalc.py docs/business/RescueKit-Financial-Model.xlsx
python3 docs/business/model/export_figures.py              # numbers for the decks
node docs/business/decks/build.cjs                         # every deck and document, both editions
```

Numbers in the decks are read from the workbook, never typed — they cannot disagree.
