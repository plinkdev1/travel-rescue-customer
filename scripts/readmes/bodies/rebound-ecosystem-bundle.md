## What this repository is

**Rebound** is the second brand edition of the same platform: a different name, mark, palette,
type and voice, applied through the operator's theme rather than a fork. This bundle holds the
Rebound brand pack, draft legal texts, the Rebound screenshot tour, and a source snapshot of all
eight apps under [`repos/`](./repos) (dated in [`VERSIONS.md`](./VERSIONS.md)).

The snapshot is a hand-made copy and has fallen behind the live repositories; the plan is to
generate it from them (workstream 4 in the canonical roadmap). Until then the live code is in the
repositories listed under *The platform* below.

## The brand

<img src="./brand/logos/rebound-wordmark.svg" width="220" alt="Rebound wordmark" />

- **Voice:** warm, quick, on the traveller's side — *"Lost your bag? Rebound got you."*
- **Mark:** the dot trail in an indigo badge — a bounce, caught mid-air.
- **Palette:** indigo `#4F46E5`, plum `#5C1A46`, lavender surfaces `#ECEAFE`.
- **Type:** Hanken Grotesk for everything, JetBrains Mono for codes and seal numbers.
- Full rules, logo files and usage: [`brand/BRAND-KIT.md`](./brand/BRAND-KIT.md) and
  [`brand/logos/`](./brand/logos).

## Product tour

### The apps

Captured from the Rebound desktop sandbox — every app on its own Rebound backend.

| Traveller | Rescue point | Courier | Servicer |
|:--:|:--:|:--:|:--:|
| <img src="./repos/rebound-customer/docs/screenshots/sandbox-customer.png" width="185" alt="Traveller app: map of rescue points" /> | <img src="./repos/rebound-partner/docs/screenshots/sandbox-partner.png" width="185" alt="Rescue point: queue" /> | <img src="./repos/rebound-driver/docs/screenshots/sandbox-driver.png" width="185" alt="Courier: available legs" /> | <img src="./repos/rebound-servicer/docs/screenshots/sandbox-servicer.png" width="185" alt="Servicer: service queue" /> |

| Admin and brand console | Operator toolkit |
|:--:|:--:|
| <img src="./repos/rebound-admin/docs/screenshots/sandbox-admin.png" width="400" alt="Admin console overview" /> | <img src="./repos/rebound-operator-toolkit/docs/screenshots/sandbox-toolkit.png" width="400" alt="Operator toolkit" /> |

### The desktop sandbox

<img src="./docs/brand/sandbox-launcher.png" width="640" alt="Rebound Sandbox launcher" />

## In this bundle

- [`brand/`](./brand) — brand kit, logos, catalogue spec, revenue strategy, pitch notes, the
  hub-and-locker flow, and an internal pre-mortem ([hard questions](./brand/HARD-QUESTIONS.md)).
- [`legal/`](./legal) — **drafts only, not legal advice**: terms, privacy, kit protection and the
  rescue guarantee. A lawyer must review them per market; the largest open question is whether
  kit protection counts as insurance.
- [`docs/`](./docs) — architecture, business model, white-label, launch playbook.
- [`marketing/onepager.html`](./marketing/onepager.html) — a one-page summary; open or print to PDF.
