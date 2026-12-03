## What this repository is

A demonstration you can run in your own browser: the traveller's app, the marketing website and
the operator toolkit, on sample data — no account, no keys, no setup. Screenshots of the other
apps are below. The real-time backend that powers the live product is private and is not in
this repository.

## Run it

```bash
npm start            # the traveller's app → http://localhost:8080/
```

```bash
cd website           # or: cd operator-toolkit
npm install
npm run dev          # open the printed address
```

Everything runs on sample data; the only network requests are map tiles.

## The traveller's app

| Nearby rescue points | A rescue point | Choose dates | Booking |
|:-:|:-:|:-:|:-:|
| <img src="docs/screenshots/customer-home.png" width="190" alt="Map of nearby rescue points"> | <img src="docs/screenshots/customer-spot.png" width="190" alt="A rescue point"> | <img src="docs/screenshots/customer-dates.png" width="190" alt="Choose dates"> | <img src="docs/screenshots/customer-booking.png" width="190" alt="Booking"> |
| **Follow the sealed kit** | **Rate it** | **Notifications** | **16 languages** |
| <img src="docs/screenshots/customer-track.png" width="190" alt="Custody and seal trail"> | <img src="docs/screenshots/customer-rate.png" width="190" alt="Rating"> | <img src="docs/screenshots/customer-notifications.png" width="190" alt="Notifications"> | <img src="docs/screenshots/customer-languages.png" width="190" alt="Language picker"> |

Browse rescue points on a live map, build a kit (tier, size, how you get it, renting or keeping
each piece), check out, and follow the sealed kit through every hand-over.

## The other apps

**Rescue points** — hand-overs and returns with a seal check, walk-in rentals for someone who
lost their phone too, earnings.

<img src="docs/screenshots/partner-queue.png" width="190" alt="Rescue point queue"> <img src="docs/screenshots/partner-job.png" width="190" alt="Hand-over"> <img src="docs/screenshots/partner-walkin.png" width="190" alt="Walk-in rental">

**Couriers** — delivery and return legs, navigation, live location, pay per leg.

<img src="docs/screenshots/driver-queue.png" width="190" alt="Available legs"> <img src="docs/screenshots/driver-leg.png" width="190" alt="A leg"> <img src="docs/screenshots/driver-earnings.png" width="190" alt="Earnings">

**Servicers** — inspect returned kits, launder, repair or retire, reseal.

<img src="docs/screenshots/servicer-queue.png" width="190" alt="Returned kits"> <img src="docs/screenshots/servicer-job.png" width="190" alt="Inspection"> <img src="docs/screenshots/servicer-earnings.png" width="190" alt="Earnings">

**Admin and brand console** — reservations, fees and payouts, payments, white-label theme,
brand portal, markets, roles.

| <img src="docs/screenshots/admin-overview.png" width="410" alt="Overview"> | <img src="docs/screenshots/admin-reservations.png" width="410" alt="Reservations"> |
|:-:|:-:|
| <img src="docs/screenshots/admin-fees.png" width="410" alt="Fees and payouts"> | <img src="docs/screenshots/admin-white-label.png" width="410" alt="White-label theme"> |

**Operator toolkit** — revenue planner, data importer, handbook generator, theme studio (runs here).

| <img src="docs/screenshots/toolkit-revenue.png" width="410" alt="Revenue planner"> | <img src="docs/screenshots/toolkit-theme.png" width="410" alt="Theme studio"> |
|:-:|:-:|

Short screen recordings are in [`docs/videos/`](docs/videos/).
