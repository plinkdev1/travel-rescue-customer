# Travel Rescue — Ecosystem flows & money model (critical spec)

This is the source-of-truth narrative for **how the multi-party rescue-kit economy works**
and where every fee is configured. It backs epics **E10 (provider taxonomy & multi-party
fulfilment)**, **E11 (fee/payout engine)** and **E12 (ratings & provider choice)**.

> Money is always integer **minor units** + currency. Splits run through the pure, tested
> `convex/lib/fees.ts`; rates are tenant-editable in **Admin → Fees & payouts**.

## 1. Personas / provider types (signup)

| Type | App | Earns | Capabilities |
|------|-----|-------|--------------|
| **Spot** (fixed) | Partner | handover, intake, storage | dispense sealed kits, take returns, hold inventory |
| **Agent** (flexible) | Partner | handover, intake, delivery, pickup | a person who can also move kits |
| **Driver** (ride-hailing) | **Driver app** | delivery, pickup | ride-hailing-style legs to/from the customer |
| **Servicer** (maintenance) | **Servicer app** | servicing | inspect → launder / repair / recycle / return-to-brand |

A provider chooses its **type + capabilities** at signup; capabilities gate which payouts it can
earn (`users.providerProfile`).

## 2. The kit lifecycle — handler ≠ returner

The defining mechanic: a traveller **collects** a sealed kit where they are (city A) and
**returns** the used kit where they end up (city B, usually home). The two ends are almost never
the same partner, so the model tracks them separately on the reservation:

```
                       ┌─ spot handover ─┐                         ┌─ spot intake ──┐
book → pay → confirm →─┤                 ├→ active (in use) → ─────┤                ├→ returned
                       └─ driver delivery┘   (live tracking)       └─ driver pickup ┘
                                                                          │
                                                              used kit → servicer (quality gate)
                                                                          │
                                            ┌────────────────────────────┼─────────────────────┐
                                       laundered_returned            recycled / disposed   returned_to_brand
                                       (back into circulation)
```

- **Handler** = `handlerSpotId` / `handlerUserId` (dispenses the sealed, tamper-evident bag).
- **Returner** = `returnSpotId` / `returnerUserId` in `returnRegionId` (takes the used bag — different city).
- **Delivery driver** / **return driver** = `deliveryDriverId` / `returnDriverId` (optional legs).
- The reservation **status** state machine is unchanged; servicing is tracked on the **kit**
  (`physicalKits.state`) + a `serviceJobs` record, not as a reservation status.

## 3. Servicing quality gate

When the used kit reaches a **servicer**, a `serviceJobs` record captures the inspection:

- `qualityPassed: boolean` + `outcome`:
  - `laundered_returned` — cleaned, inspected, re-bagged → kit back to `available`.
  - `recycled` / `disposed` — kit retired.
  - `returned_to_brand` — consignment items go back to the supplying brand.
- The servicer earns the **servicer fee** per completed job.

Quality standards (per tenant, future Admin config): max wear/wash cycles, damage thresholds,
hygiene checks. v1 models the decision + payout; the rubric is configurable later.

## 4. Money flow & payouts (E11)

The customer pays `totalMinor` (rental − discount + waiver − credit) up front; the refundable
**deposit** is a separate hold (released on a clean return, captured on loss/damage). The
**rental** is then split across the parties actually involved, the platform keeping the rest:

| Role | Default | Configurable as |
|------|---------|-----------------|
| Handler | 15% of rental | bps or flat |
| Returner | 10% of rental | bps or flat |
| Driver — delivery leg | flat 4.00 | bps or flat |
| Driver — pickup leg | flat 4.00 | bps or flat |
| Storage / day | flat 1.00 | bps or flat |
| Servicer / job | 12% of rental | bps or flat |
| Platform commission | 20% (headline) | bps |
| Brand share | 5% of sponsored value | bps |

`computePayouts()` returns one `payouts` row per involved role (`pending` → `paid`), flags an
**over-allocated** config (fees > rental), and never lets platform net go negative. **Admin →
Fees & payouts** edits every rate with %/flat toggles and shows the live ledger.

## 5. Ratings & customer choice (E12)

- The customer **chooses** where to collect / return / be delivered (like picking a restaurant on
  on-demand marketplaces) — spots/agents are ranked by distance, rating, availability.
- **Separate rating dimensions:** spots/agents, **drivers**, and **servicers** are rated
  independently (`reviews.subjectType` ∈ spot | agent | driver | servicer | experience), and each
  provider carries `providerProfile.ratingAvg/ratingCount`.

## 6. App topology (5 apps, one backend)

1. **Customer** (Expo) — book, choose handover/return/delivery, track, rate.
2. **Partner** (Expo) — spots + agents (handover/intake/storage/flexible delivery).
3. **Admin + Merchant** (Next.js) — ops, **Fees & payouts**, providers, integrations, white-label, RBAC.
4. **Servicer** (Expo) — maintenance queue, inspection + outcome, servicing earnings. *(new repo)*
5. **Driver** (Expo) — ride-hailing-style delivery/pickup legs, navigation, live broadcast, earnings. *(new repo)*

All five are **white-labelled** from `tenants.theme` and talk to the one canonical Convex backend,
so the whole thing ports cleanly into a host app (e.g. a luggage-storage platforms/ride-hailing platforms vertical) as a widget set.
