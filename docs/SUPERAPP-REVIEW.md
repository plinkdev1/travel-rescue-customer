# Super-app review — what Plink has, what Travel Rescue should take, and how the two connect

Reviewed 2026-11-20 at the owner's request. Sources: `ride-hailing-customer` (backend, decision
log D1–D83, specs, roadmap), `ride-hailing-admin` (prototype of the back office),
`food-delivery-services`, `ride-hailing-ecosystem`. Nothing under any `docs/internal/` folder was
read or used; that material is private to the Plink project.

Every item below that we adopt is a task in [`TASKLOG.md`](../TASKLOG.md); the task id is given.

## 1. What the super-app is today

Plink is a ride-hailing platform designed as a super-app: rides and parcels first, then food and
groceries, home services, boats, and later vehicles and air. It uses the same shape as Travel
Rescue — one Convex backend owned by the main repo, every other app a client of it.

| Part | State |
|---|---|
| Backend engine (`ride-hailing-customer/packages/backend`) | **Real code.** 98 tables, 106 rule modules with no database imports, 76 test files. |
| Decision log and specs | **Thorough.** 83 locked decisions, 16 specs, a 2,150-line roadmap in 54 epics. |
| Apps (rider, driver, fleet, admin, consoles, website) | **Clickable HTML prototypes.** The admin prototype has 62 pages. There is no app code yet. |

So the two ecosystems are mirror images: Plink has the deeper *rules and admin design*; Travel
Rescue has the *working apps*. What transfers is rules, data models and admin structure — not screens.

## 2. What to adopt

Ordered by how directly each answers something the owner has asked for.

### Asked for explicitly

| What Plink has | Why Travel Rescue needs it | Task |
|---|---|---|
| **Settings by place** (D55, `lib/geoConfig.ts`): one registry of every number that can differ by place, each with a type and safe bounds; resolved zone → city → region → country → platform default; time-boxed overrides; the console shows *where a number came from*. | This is "country-based policies per country". Today our fees, rewards and limits are tenant-wide constants in code. | W17.1–W17.4 |
| **Territories and geography-locked staff** (D69): staff are scoped to countries, regions or cities; lists show only their places; group HQ sees all. Built on ISO 3166-1/-2 codes (239 countries, 4,313 regions). | Needed the day a client runs two countries with two teams, or sells a region to an operator. Our staff are tenant-wide. | W17.5, W17.6 |
| **Verticals with their own legal entity and terms** (D38, `lib/verticals.ts`): each vertical names who provides it; first entry — and every change of terms — asks for acceptance; receipts come from that entity. | The luggage-storage vertical needs exactly this switch and this consent. We also have no record of anyone accepting any terms. | W19.1, W19.2 |
| **Provider onboarding by checklist** (D57): which documents are needed depends on provider type, country and category; each has an expiry and a reviewer. | The place identity verification plugs into: Sumsub answers "is this person who they say", the checklist says what else a host or driver must show. | W16.5, W16.6 |
| **Payment methods per market** behind the single provider (D25): cards and wallets everywhere, local methods per country, cash only where lawful. | "Change payment rails." Our provider model is one switch for everything. | W3.11 |
| **Guidebook house style** (branded HTML with Markdown sources). | The owner's stated preference for long documents; we use it for the handbook. | W18.1 |

### Worth taking because we have the gap

| What Plink has | Our gap | Task |
|---|---|---|
| **Admin structure**: a place switcher; one search for anything; "needs attention"; a 360° page per customer and per provider; a booking page that explains every amount; role preview; a reason on every money action and a second approver on the large ones. | Our console is a set of lists. | W10.17–W10.22 |
| **Review board** (D52): a case holds both statements, the evidence and a suggested outcome; a person decides who pays — customer, provider, or the platform as goodwill; one appeal to a different reviewer. | Our disputes are a status with no process behind it. | W2.24 |
| **Risk engine and abuse shield** (D48, D79): velocity limits, a manual-approval ceiling for high-value orders, a "shield" switch per city under attack, counters that tell ops a flood is in progress. | We have rate limits only. | W2.25, W10.23 |
| **Card holds** (D80): how much is held, when it is released, what happens with methods that cannot hold. | Our deposit is a ledger row, not yet a card hold. | W3.12 |
| **Invoicing behind one interface** (D9, D21, D49): an adapter per invoicing provider; tax lines by rule; each invoice from the right legal entity. | We issue no invoices at all. | W3.13 |
| **Membership life cycle** (D50): trial, renewal, failed-payment retries, grace, lapse, cancel in two taps (EU withdrawal-button rule). | "Travel Rescue+" exists as a seeded row with no behaviour. | W7.17 |
| **Academy** (D77, D81): short digital courses, quizzes drawn from question pools and graded on the server, a certificate that unlocks a capability. | Hosts and agents handle sealed bags with no training gate. Passing "Sealed custody" should be what unlocks handing kits over. | W11.9 |
| **Placements and partner portal** (D32, D37, D39): bookable slots with schedule, audience, budget, frequency cap, brand-safety check and approval; partner companies with verified profiles. | The model for the brand marketplace already planned. | W12.10 |
| **Personal codes** (D47, D64): a provider's QR brings customers; attributed bookings earn them a better rate for a year. | A hotel front desk is our best sales channel and has no way to be credited. | W13.9 |
| **Business accounts** (admin 4.3): companies, cost centres, monthly invoice. | Airlines, insurers and hotels paying for a traveller's kit — vouchers — is a channel we have planned but not modelled. | W13.10 |
| **Broadcasts, audiences, message templates** (admin §9) and a **support desk** (D67). | We send transactional messages only and have no support inbox. | W10.24, W14.9 |
| **Light, dark and system skins** in every app (D19, D46). | Light only. | W9.10 |
| **App version gate** (force or suggest an update), **lost items**, the Portuguese **complaints book**. | Missing; the last is a legal requirement in Portugal. | W6.13, W10.25 |
| **"No database imports in rule modules"** (D7), so the rules can move to another runtime. | We mostly follow it; it is not enforced. | F.10 |

### One idea to adapt rather than copy

**Event Radar** (D51) turns local events into banners automatically. The equivalent for us is a
**disruption radar**: airline strikes, baggage-system failures, airport closures and storms are
exactly when travellers need a kit. Detecting them lets us show the right message and move stock
to the right spots first. Task W12.11.

## 3. What does not transfer

Ride dispatch and fares, tolls and toll consent, driving-hours rules, coastline and water data,
boats and air, micromobility hardware, driver-gender preferences, driver–fleet matching, car wraps,
sponsored map markers. They solve problems our product does not have.

## 4. How the two ecosystems connect

The owner's intent: Travel Rescue (or its Rebound edition) is **listed** in the super-app the way
a ride app lists its food app — a tile that leads to the store or the website — and never runs
inside it. Two separate products, two backends, two sign-ins.

```
Travel Rescue admin                      Plink admin
"List this app in partner apps" ─┐   ┌─ "Show Travel Rescue" (per place)
                                 ▼   ▼
        Travel Rescue backend ──────────► Plink backend
        public listing (name, tagline,     fetches and caches the listing;
        icon, store links, website,        shows the tile only when BOTH
        countries served, on/off)          switches are on and the place matches
                                                   │
                                                   ▼
                                    Plink app: "More from Plink" tile
                                    → App Store / Google Play / website
```

- The listing is a small public document served by our backend. It holds nothing private.
- Either side can switch it off alone; the tile disappears.
- No shared accounts, no shared data, no code from one product inside the other.
- The Plink side is a short, additive change in its own repos, made on a branch there.

Tasks W20.1–W20.6.

## 5. What Plink could take from Travel Rescue

For the owner's other project, in case it is useful: sign-in with real sessions and invitations;
the test that classifies every backend function by who may call it; the 38 attack regression
tests; encrypted key storage bound to tenant and service; the daily sweep for expired sessions
and stored mail.

## 6. Order

1. Finish identity and access across all apps (in progress), then money and state.
2. Settings by place and territories (W17) — the base for country policies, currencies and verticals.
3. Identity verification (W16) and the payments work (W3) — both plug into W17's per-country switches.
4. The storage vertical (W19), then the listing in the super-app (W20).
5. The handbook (W18) is written as each of these lands, not at the end.
