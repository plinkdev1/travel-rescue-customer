# Travel Rescue — Product Requirements Document (PRD)

**Working brand:** Travel Rescue
**One-line:** *luggage-storage platforms holds your bags. Travel Rescue gets you back on your feet when they're gone.*
**Document owner:** (you) — Product
**Status:** v1.0 — build-ready brief for the engineering/Claude Code agent
**Last updated:** 2026-06-12

---

## 0. How to read this document (note to the build agent)

This PRD describes a **multi-sided marketplace platform** built as a **monorepo** with one shared backend and several front-end surfaces. Build it **surface by surface in the sequence defined in §14**, starting with the **Customer app**. Do **not** scaffold all apps at once — get the Customer app working end-to-end against the shared Convex backend first, then the Admin/Merchant web, then the Storage/Agent app.

The visual target is **pixel-and-feel parity with the luggage-storage platforms app** (screenshots provided separately). The source/canonical locale is **English**; the provided screenshots are Portuguese only because that was the reviewer's device locale. Treat **EN as canonical** and ship **i18n** with ~15–20 locales layered on top (PT being one of them).

Anywhere this document says "mirror luggage-storage platforms," it means: replicate the **interaction pattern, layout, spacing, and component behaviour**, but with Travel Rescue's content/domain (renting an emergency essentials kit, not storing bags) and Travel Rescue's own assets. Do not copy the reference design's literal logo, photography, or trademarked copy.

---

## 1. Product vision & narrative

### 1.1 The problem
Travellers regularly lose access to their belongings mid-trip: theft, mugging, lost/delayed checked luggage, airline mishandling, or simply being stranded between accommodation. In those moments they need a **fast, local, ready-to-go bundle of essentials** — clothes, hygiene products, basic shoes, a bag to carry it all — so they can stay functional and get themselves home or back on track. Today this is solved by panic-buying across multiple shops in an unfamiliar city, in an unfamiliar language, often without their cards.

### 1.2 The product
Travel Rescue is an **on-demand rental of pre-packed "rescue" kit bags**. A traveller in trouble opens the app, finds a nearby **spot** (a partner café / shop / hotel / locker, or a Travel Rescue-operated point) or requests **delivery**, picks a **tier/bundle** sized to their need and budget, and within minutes has a bag of essentials. They use it for the duration of their crisis and **return it** (or keep consumables) at the end.

### 1.3 Why this is the *inverse* of luggage-storage platforms — and a companion to it
luggage-storage platforms runs a **luggage-storage** marketplace: it uses **existing local infrastructure** (cafés, shops, hotels, lockers) as **storage providers**, exactly like short-stay and ride-hailing marketplaces use existing housing and cars. The customer **drops off** their bags.

Travel Rescue runs the **mirror image**: the same partner infrastructure becomes **dispensing/return points**, and the customer **receives** a kit instead of dropping one off. Same network shape, same operating model, opposite direction of value. This makes Travel Rescue:
- a **natural new vertical** that slots onto a luggage-storage platforms-style network with minimal new infrastructure, and
- a credible **acquisition target / strategic companion** for the wider luggage-storage category

### 1.4 The two objectives (both must be served by this build)
1. **A genuinely shippable product** — a self-contained, end-to-end platform that could be operated as its own brand and in a b2b model where the branding is fully setupeable by any future acquiring b2b client.
2. **A portfolio-grade PoC** for a luggage-storage platforms Product Manager application — demonstrating that the applicant didn't just apply, but designed and shipped a coherent **new vertical** in the reference design's own design language and operating model. The demo must therefore be **clickable end-to-end, beautiful, and obviously luggage-storage platforms-adjacent**.

### 1.5 Monetisation thesis (revenue surfaces to model)
- **Rental fee** per kit per day (tiered).
- **Refundable deposit** (held, released on return).
- **Optional damage/loss waiver** (luggage-storage platforms-style "Proteção de mala" → Travel Rescue "Kit Protection").
- **Brand partnerships:** apparel/hygiene/footwear brands **pay to place** (or supply for free in exchange for marketing) their products in tiers. Higher tiers = premium brands. Sponsored/brand-supplied items carry a flag and analytics.
- **Provider commission / spot revenue share** (the café earns per handover, like luggage-storage platforms points).
- **Service-provider take rate** (laundry/repair/replacement partners that service returned kits).
- **Referral credit** ("Refer & earn", mirrors the reference design's "ganhar 5$").

---

## 2. Naming & brand

**Chosen product name: Travel Rescue.**

Rationale: it is the literal conceptual inverse of *luggage-storage platforms* (you *bounce back* / *rebound* from a setback), it natively communicates recovery, it is short and brandable, and it gives an instant pitch line for the application. The dotted-bubble logo motif and indigo identity stay deliberately **luggage-storage platforms-adjacent** so the strategic-companion story reads at a glance.

**Brand modes (support both in config):**
- **Standalone:** "Travel Rescue" — our own brand for the PoC and for direct go-to-market.
- **White-label / partner-vertical:** the same platform re-skinned per tenant (e.g. "Acme Rescue", "Vesta Rescue", "Lumen Rescue"). Theme + name + locale set are tenant-configurable (see §6 multi-tenant config and §7 theming).

Alternative names kept on record (if "Travel Rescue" is unavailable for trademark): **Spare**, **Tideover**, **Kit**, **Restash**.

---

## 3. The ecosystem (surfaces)

Four surfaces over **one shared Convex backend** (one-backend, many-apps marketplace model):

| # | Surface | Persona | Platform | Build order |
|---|---------|---------|----------|-------------|
| 1 | **Travel Rescue (Customer app)** | Traveller in need | React Native + Expo (iOS, Android, + web export for shareable demo) | **First** |
| 2 | **Travel Rescue Admin + Merchant portal** | Platform ops + brand/merchant partners | Next.js web (desktop) | **Second** |
| 3 | **Travel Rescue Partner (Storage/Agent app)** | Spot staff / agents handing out & receiving kits | React Native + Expo (mobile) | **Third** |
| — | **Shared backend** | — | Convex (DB, functions, real-time, auth, files, scheduling) | Built incrementally alongside #1 |

**Providers decision (resolved):** we split provider personas by **where the work happens**, not by label:
- **Spot/Agent work is on-location and operational** (accept order, scan/hand over the kit, inspect returns, live location, chat) → **mobile Partner app**.
- **Brand/Merchant work is back-office** (manage catalogue, tiers, stock, partnership terms, view analytics) → **web Merchant portal**, delivered as a **role inside the Admin web** with role-based access control. This keeps us at **2 mobile apps + 1 web platform** and avoids a 4th app.

---

## 4. Tech stack & architecture

### 4.1 Stack (confirmed)
- **Monorepo:** Turborepo + pnpm workspaces. Shared packages for backend client, types, design tokens, UI primitives, i18n catalogues.
- **Mobile apps (Customer, Partner):** React Native + **Expo** (SDK current), **Expo Router** for navigation, **expo web** export enabled for a shareable demo URL.
- **Web (Admin + Merchant):** **Next.js** (App Router) + React, **Tailwind CSS** + shadcn/ui, same design tokens.
- **Backend & DB:** **Convex** — schema, queries/mutations/actions, **real-time subscriptions** (power live agent tracking + chat natively), scheduled functions (reminders, deposit release), file storage (kit photos, review images, QR), and Convex Auth.
- **Auth:** **Convex Auth** with OAuth providers **Google, Apple, Facebook** + email (OTP/magic link) + phone verification. (Clerk is the documented fallback if a provider proves painful in Expo.)
- **Payments:** **Stripe** primary, with **Stripe Connect** for marketplace payouts to spot providers/service providers, **PaymentIntents** for rental + **manual-capture/holds** for deposits, plus **PayPal** as an alternative checkout. Test mode for the PoC.
- **Maps & places:** **Google Maps SDK** (native + web) and **Google Places Autocomplete** for address/location search. Custom kit-bag markers + clustering.
- **Notifications:** **Expo Push Notifications** (mobile) + **Resend** (transactional email). In-app notification centre backed by Convex.
- **i18n:** **i18next** + `expo-localization` / `next-intl`-style catalogues. EN canonical, ~15–20 locales.
- **Local state:** Zustand for ephemeral UI state; Convex is the source of truth for server state.
- **Maps of money:** all amounts stored in **minor units (integer cents)** with explicit currency; never floats.

### 4.2 Monorepo layout (target)
```
rebound/
├─ apps/
│  ├─ customer/         # Expo app (build first)
│  ├─ partner/          # Expo app (storage/agent)
│  └─ admin/            # Next.js (admin + merchant roles)
├─ packages/
│  ├─ backend/          # Convex project: schema, functions, auth config
│  ├─ ui/               # shared RN/web primitives + design tokens
│  ├─ config/           # eslint, tsconfig, tailwind preset, theme tokens
│  ├─ i18n/             # locale catalogues, EN canonical
│  └─ types/            # shared domain types generated from Convex
├─ turbo.json
└─ package.json
```

### 4.3 Environments
- `dev` (local + Convex dev deployment), `preview` (per-PR), `demo` (seeded showcase used for the job application), `prod`.
- The **demo** deployment is special: fully seeded (see §13), Stripe/maps in **test mode**, with a "Demo mode" banner suppressible via flag, and a one-tap "reset demo data" admin action.

---

## 5. Design system (extracted from the luggage-storage platforms screenshots)

The goal is parity of feel. These tokens are derived from the provided screens; tune to taste but stay within this language.

### 5.1 Colour tokens
| Token | Value (approx) | Usage |
|-------|----------------|-------|
| `brand/primary` | `#4F46E5` (vivid indigo) | App chrome / header, primary fills |
| `brand/primaryPressed` | `#4338CA` | Pressed/hover, darker chrome |
| `brand/cta` | `#5B52F0` | Primary pill buttons ("Reservar", "Aplicar", "Liga") |
| `brand/onPrimary` | `#FFFFFF` | Text/icons on indigo |
| `accent/plum` | `#5C1A46` | Promo ribbon ("Traveller's choice"), review header, dark icon glyphs |
| `accent/plumOnLav` | plum glyph on `#E9E5FB` tile | "Your booking includes" icon tiles |
| `surface/lavender` | `#ECEAFE` | Soft cards, sheets, info panels, marker halos |
| `surface/page` | `#FFFFFF` | Content surfaces |
| `surface/muted` | `#F4F5F7` | Section dividers, calendar panel bg |
| `text/ink` | `#16161A` | Primary text, heavy headings |
| `text/secondary` | `#6E7079` | Secondary/descriptive text |
| `success/text` | `#1E8A5F` | "Open 24h", open status |
| `success/pillBg` | `#CDEFD8` | Discount pill ("-10%") bg |
| `success/pillText` | `#0E7A43` | Discount pill text |
| `rating/amber` | `#F4A52A` | Stars, rating histogram bars |
| `info/newBadge` | `#D8F5E0` bg / dark green text | "New" / "Nova" badge |

### 5.2 Typography
- **Display/headings:** heavy geometric grotesk, weights **800–900**, tight leading. luggage-storage platforms uses a custom face; ship a near-match free font: **Hanken Grotesk** (or **General Sans / Satoshi** if licensing allows). Headings are *very* bold and large (H1 ≈ 32–40px / 900).
- **Body:** same family, 400–500, 16–17px, secondary 15px / `text/secondary`.
- Provide a tokenised type scale: `display`, `h1`, `h2`, `h3`, `bodyLg`, `body`, `bodySm`, `caption`, `button`.

### 5.3 Shape, elevation, spacing
- **Radii:** pill/full `999px` (buttons, search bar, chips, status pills); card `20px`; image/tile `16–18px`; bottom-sheet/modal top corners `24px`.
- **Elevation:** soft, low-contrast shadows; cards lift gently off lavender/white. No hard borders — rely on radius + subtle shadow + background contrast.
- **Spacing:** 4-pt base grid; generous 20–24px screen gutters; comfortable vertical rhythm.

### 5.4 Signature components (must build as shared primitives)
1. **Top app bar** — brand mark left; right-aligned icon row: **Search**, **Delivery (truck)**, **Bookings (calendar)**, **Profile**. Active item gets a filled circular indigo highlight. (Mirror images 13–20, 21–23.)
2. **Location/search pill** — rounded full input ("Where do you need a kit?" / luggage-storage platforms "Para onde vais?"), with a paired **date pill** ("ter., 16/06"). (Images 13–20.)
3. **Map home** — full-bleed Google Map with **custom kit-bag markers**, clustering, a "recenter" FAB, and a **draggable bottom sheet** listing nearby spots with a heading count ("550 spots in Paris"). (Images 13–16.)
4. **Spot card** — image header with optional **plum promo ribbon** ("Traveller's choice"), **rating pill** (★ 5 (3 000+)), optional **green discount pill**, bold title, status line ("Open 24h"), price line ("from €19.95/day"). Horizontal carousels of these on home. (Images 13–15.)
5. **Segmented progress bar** — top-of-flow stepper for multi-step booking (2–3 segments filling indigo). (Images 5–11.)
6. **Calendar range picker** — month nav arrows, weekday header, **range selection** with rounded indigo band across selected days, plus **delivery-time / return-time dropdowns** and a sticky "Apply" CTA. (Images 6–9.)
7. **Stepper rows** — item/tier rows with image, title, subtitle, and a **− 0 +** counter. (Images 10–11.)
8. **Tier/bundle card** — selectable card (image, tier name, contents summary, price), single-select or counter. (Adapted from images 10–11.)
9. **Sticky bottom CTA bar** — full-width indigo pill fixed to the bottom on every flow screen ("Reserve this spot", "Apply", "Turn on"). Disabled state is muted grey. (Images 5–12, 4–6.)
10. **Auth sheet** — bottom sheet: heavy heading, sub, **"Continue with Google"**, **"Continue with email"**, **Apple/Facebook**, marketing opt-in checkbox, language switcher + "Get help" footer. (Image 22.)
11. **Profile list** — logged-out card ("Sign in or register" + indigo CTA), then grouped rows (Languages, Get help, **Refer & earn**, Terms, Privacy) with chevrons; app-version footer. (Images 3, 23.)
12. **Spot detail page** — image header, **info ("How it works") button**, bold title, status + discount row, "Online booking required" note, collapsible **opening hours**, **reviews module** (big average, ★ histogram, review cards, "see all N reviews"), **"Your booking includes"** trust rows (Free cancellation, Kit Protection €10 000, 24/7 support) with plum icon tiles, sticky reserve CTA. (Images 4–6.)
13. **Push-notification opt-in screen** — lavender screen, bold heading, illustrated notification stack, indigo "Turn on" CTA. (Image 12.)
14. **"How it works" modal** — full indigo sheet, white heading, 3 illustrated steps, white "Got it" CTA. (Images 7–8, 17–19.)
15. **QR handover** — booking QR + certified kit tag concept (luggage-storage platforms shows QR + certified bag tags on handover). (Image 18.)

### 5.5 Motion
- Bottom sheets spring up; range selection animates the band; progress bar fills with a short ease; CTA enable/disable cross-fades. Keep it snappy and physical (luggage-storage platforms feels light and fast).

---

## 6. Domain model & Convex schema

The schema is **multi-tenant and vertical-configurable** from day one (so a clothing-brand client, a pure-logistics client, or a luggage-storage platforms white-label can all be expressed), but ships with the **luggage-rescue vertical live and fully seeded**. Generic-but-not-over-abstract: model the rescue domain concretely, gate variability behind `tenant` + `featureFlags` + `fulfillmentModes`.

> Convex notes: use `v` validators, indexes on every field used in a `withIndex` lookup, store money as integer minor units + `currency`, store geo as `{lat, lng}` plus a coarse `geohash` for nearby queries, timestamps as `number` (ms). Generated types are exported from `packages/types`.

### 6.1 Tables (core)

**`tenants`** — a brand/white-label instance.
- `name`, `slug`, `brandMode` (`standalone` | `whitelabel`), `theme` (token overrides), `defaultLocale`, `supportedLocales[]`, `defaultCurrency`, `featureFlags` (object), `fulfillmentModes[]` (`spot_pickup` | `delivery` | `locker`), `verticalConfig` (object describing catalogue semantics), `status`.

**`users`** — end customers and staff (role drives capabilities).
- `tenantId`, `roles[]` (`customer` | `admin` | `merchant` | `spot_owner` | `agent`), `name`, `email`, `emailVerified`, `phone`, `phoneVerified`, `authProviders[]`, `avatarStorageId?`, `locale`, `marketingOptIn`, `referralCode`, `referredBy?`, `walletCreditMinor`, `pushTokens[]`, `defaultPaymentMethodId?`, `stripeCustomerId?`, `createdAt`. Indexes: by tenant, by email, by referralCode, by role.

**`addresses`** — saved addresses (Google Places backed).
- `userId`, `label`, `formatted`, `placeId`, `geo`, `components`, `isDefault`.

**`spots`** — dispensing/return points (café/shop/hotel/locker/Travel Rescue-operated). The marketplace supply.
- `tenantId`, `ownerUserId?`, `name`, `type` (`cafe` | `shop` | `hotel` | `locker` | `operated`), `description`, `photos[]` (storageIds), `geo`, `placeId`, `addressFormatted`, `hours` (structured weekly + `open24h` bool), `status` (`active` | `paused` | `pending`), `onlineBookingRequired` (bool), `capacity` (kits on hand by tier), `ratingAvg`, `ratingCount`, `badges[]` (`travellers_choice` | `new` | `eco`), `discountPct?`, `priceFromMinor`, `walkMinutesCache?`, `serviceRegionId`, `stripeAccountId?` (Connect). Indexes: by tenant, by geohash, by status, by serviceRegion.

**`serviceRegions`** — operational cities/zones (Lisbon, London…).
- `tenantId`, `name`, `country`, `currency`, `centerGeo`, `bounds`, `locales[]`, `active`.

**`tiers`** — the rescue bundle tiers (1–4). Configurable per tenant.
- `tenantId`, `level` (1–4), `name` (e.g. Essentials/Comfort/Premium/Luxury), `summary`, `heroPhoto`, `dailyPriceMinor`, `depositMinor`, `includedCategories[]`, `brandPositioning` (`basic`→`luxury`), `active`, `sortOrder`.

**`kitItems`** — catalogue of items that compose tiers (clothes, shoes, hygiene, bag…).
- `tenantId`, `category` (`bag` | `clothing` | `footwear` | `hygiene` | `accessory` | `consumable`), `name`, `description`, `photo`, `brandId?`, `isSponsored` (bool), `isConsumable` (bool, kept by customer vs returned), `variations[]` (size/colour: `{type, options[]}`), `replacementCostMinor`, `active`.

**`tierItems`** — join: which items (and default variations) make up a tier.
- `tierId`, `kitItemId`, `quantity`, `requiredVariationTypes[]`.

**`brands`** — partner brands supplying/sponsoring items (Merchant persona).
- `tenantId`, `name`, `logo`, `ownerUserId`, `partnershipType` (`paid_placement` | `free_supply_for_marketing` | `consignment`), `tierLevelsAllowed[]`, `contractTermsRef?`, `payoutAccountId?` (if they receive a cut), `status`, `analyticsOptIn`.

**`physicalKits`** — individual trackable kit-bag inventory units (for handover/return lifecycle).
- `tenantId`, `tierId`, `spotId?`, `qrCode`, `state` (`available` | `reserved` | `out` | `returned_dirty` | `servicing` | `retired`), `conditionNotes`, `lastServicedAt`, `assignedReservationId?`.

**`reservations`** — the core order object.
- `tenantId`, `userId`, `tierId`, `serviceRegionId`, `fulfillmentMode` (`spot_pickup` | `delivery` | `locker`), `spotId?`, `deliveryAddressId?`, `startAt`, `endAt`, `deliveryTime`, `returnTime`, `variationSelections` (per item), `notes`, `quantity`,
  pricing: `rentalMinor`, `depositMinor`, `waiverMinor`, `discountMinor`, `creditAppliedMinor`, `totalMinor`, `currency`,
  status: `status` (`pending_payment` | `confirmed` | `dispatched` | `picked_up` | `active` | `return_initiated` | `returned` | `completed` | `cancelled` | `disputed`),
  `physicalKitId?`, `qrCode`, `paymentIntentId?`, `depositHoldId?`, `agentId?`, `createdAt`, `timeline[]` (status events with ts). Indexes: by user, by spot, by agent, by status, by tenant+region.

**`payments`** — ledger of charges/refunds/holds/payouts.
- `reservationId`, `type` (`rental` | `deposit_hold` | `deposit_capture` | `deposit_release` | `waiver` | `refund` | `payout` | `credit`), `provider` (`stripe` | `paypal` | `wallet`), `amountMinor`, `currency`, `providerRef`, `status`, `createdAt`.

**`reviews`** — ratings for spots/agents/experience.
- `tenantId`, `reservationId`, `userId`, `subjectType` (`spot` | `agent` | `experience`), `subjectId`, `stars` (1–5), `text`, `photos[]`, `createdAt`, `agentResponse?`.

**`favorites`** — user ⭐ of spots/brands/agents.
- `userId`, `subjectType`, `subjectId`.

**`chatThreads` / `chatMessages`** — user↔agent↔admin loop.
- thread: `tenantId`, `reservationId?`, `participantUserIds[]`, `lastMessageAt`, `status`.
- message: `threadId`, `senderUserId`, `body`, `attachments[]`, `readBy[]`, `createdAt`.

**`agentLocations`** — live tracking for delivery mode.
- `agentId`, `reservationId`, `geo`, `heading?`, `updatedAt`. (High-frequency; subscribe per active reservation.)

**`notifications`** — in-app centre + push/email log.
- `userId`, `type`, `title`, `body`, `data`, `channels[]` (`push` | `email` | `inapp`), `readAt?`, `createdAt`.

**`servicePartners`** — laundry/repair/replacement vendors.
- `tenantId`, `name`, `services[]`, `serviceRegionIds[]`, `payoutAccountId?`, `status`.

**`serviceJobs`** — servicing of returned kits.
- `physicalKitId`, `servicePartnerId`, `type` (`laundry` | `repair` | `replace`), `status`, `costMinor`, `createdAt`, `completedAt`.

**`auditLogs`** — admin actions, money events, status overrides.

### 6.2 Key derived/query needs (build as Convex functions)
- `spots.nearby({region, geo, date, tier?})` → ranked spots with distance + availability + price.
- `reservations.priceQuote({tierId, mode, dates, region, waiver, credit})` → full breakdown.
- `reservations.create / confirm / dispatch / pickup / startReturn / complete / cancel` (state machine; each validates allowed transitions and writes `timeline`).
- `tracking.subscribe(reservationId)` → live agent location + ETA.
- `chat.subscribe(threadId)`.
- `availability` checks against `physicalKits` + `spots.capacity`.

### 6.3 Reservation state machine (canonical)
```
pending_payment → confirmed → (delivery) dispatched → picked_up/active
                            → (spot)     active (after QR handover)
active → return_initiated → returned → completed
any → cancelled (rules: free before check-in; deposit released)
returned → disputed (damage/loss → deposit capture flow)
```


---

## 7. Cross-cutting systems (apply to all surfaces)

### 7.1 Authentication & verification
- Providers: **Google, Apple, Facebook** OAuth + **email** (magic link / OTP). **Phone verification** via OTP for reservations involving deposits/delivery.
- Auth presented as a **bottom sheet** (image 22): "Continue with Google", "Continue with email", Apple, Facebook, marketing opt-in checkbox, language switcher + "Get help".
- Gate: browsing + price quotes are **public**; creating/managing a reservation **requires auth** (mirror the reference design's "Sign in to see your booking", images 2–3).
- Role-based access: a single `users` record can hold multiple roles; the surface decides which roles it admits (Customer app = `customer`; Admin web = `admin`/`merchant`; Partner app = `spot_owner`/`agent`).

### 7.2 Payments, deposits & waiver
- **Rental fee** charged on confirm (Stripe PaymentIntent or PayPal order).
- **Deposit** taken as a **manual-capture hold** (authorize on confirm, capture only on damage/loss, otherwise release on `returned`). Display clearly as "refundable".
- **Kit Protection (waiver)** — optional line item that caps/!waives customer liability (luggage-storage platforms "Proteção de mala €10 000" → Travel Rescue "Kit Protection up to €X"). Mutually-exclusive-ish with deposit capture logic.
- **Wallet credit** from referrals ("Refer & earn") applies before card.
- **Stripe Connect**: spot providers and service partners are connected accounts; payouts = revenue share per completed reservation, logged in `payments`.
- **Free cancellation before check-in** → full refund + deposit hold released (mirror image 6 "Cancelamento gratuito").
- PoC: **test mode**, seeded cards, but full flow wired.

### 7.3 i18n & theming
- EN canonical catalogue in `packages/i18n`; ~15–20 locales (incl. PT-PT, PT-BR, ES, FR, IT, DE, NL, JA, etc.). Locale switch in Profile (image 3 "Línguas") and auth sheet.
- All currency/date/number formatting locale-aware. Dates render like luggage-storage platforms ("ter., 16/06") per locale.
- **Theming** = tenant token overrides (colours/font/logo) consumed by `packages/ui`. Standalone = Travel Rescue indigo; white-label tenants override.

### 7.4 Notifications
- **Push** (Expo) + **email** (Resend) + **in-app centre**, for: account creation, email/phone verification, reservation confirmed, dispatched ("Kit dispatched! Pick up any time before 8pm" — mirror image 12), agent en route / arriving ("2 min away"), return reminder, deposit released, review request, marketing (opt-in only).
- Opt-in screen mirrors image 12 (lavender, notification stack, "Turn on").

### 7.5 Maps, places & discovery
- Google Maps with custom kit-bag markers + clustering + recenter FAB + draggable bottom sheet (images 13–16).
- Google Places autocomplete for location search ("Where do you need a kit?") and saved addresses; "Use current location" row (images 4, 21).
- Location-based ranking: nearest open spots with availability for the chosen tier/date, distance + walk time, price.

### 7.6 Ratings & reviews
- Post-completion review request; rate **spot**, **agent**, and **experience**; stars + text + photos.
- Spot detail shows average, **★ histogram**, review cards with avatar/name/age-of-review, "see all N reviews" (images 4–6). Agents can respond.

---

## 8. Customer app (Travel Rescue) — detailed spec  ← BUILD FIRST

Platform: Expo (iOS/Android + web export). This is the priority deliverable and the heart of the demo.

### 8.1 Information architecture / navigation
Top app bar (persistent) mirroring luggage-storage platforms: **brand mark** + icon row **[Search · Delivery · Bookings · Profile]** with active-state filled indigo circle. Primary surfaces:
1. **Home / Discover** (Search tab) — map + nearby spots + dynamic sections.
2. **Delivery** — request a kit delivered to an address (mirror images 19, 21).
3. **Bookings** — upcoming/active/past reservations + favourites.
4. **Profile** — account, languages, refer & earn, help, legal, app version.
Plus modal/stack flows: **Booking flow**, **Spot detail**, **Auth sheet**, **How-it-works modal**, **Chat**, **Live tracking**, **Review**.

### 8.2 Splash / launch
- Full-indigo splash with white circular Travel Rescue bubble mark (mirror image 1). Hydrate session, locale, tenant theme, then route to Home.

### 8.3 Home / Discover
- **Top:** brand bar + **location pill** ("Where do you need a kit?") + **date pill**.
- **Map** full-bleed with kit-bag markers, clustering, recenter FAB; selecting a marker shows a mini spot card (image 13).
- **Draggable bottom sheet:** heading "N spots in {city}", then **dynamic sections** (config-driven, mirror the reference design's home):
  - "Traveller's choice" carousel of spot cards (plum ribbon, rating pill, discount pill, "Open 24h", "from €X/day") — images 14–15.
  - "How Travel Rescue works" carousel (3 cards w/ dot indicators) — images 16–18.
  - **Delivery promo** card ("Travel light — get a rescue kit delivered", "New" badge, CTA) — image 19.
  - Trust/social block ("Trusted by N travellers", social links) — image 20.
- **Dynamic home sections are tenant-configurable** (highlight tiers/brands/spots/services) per the b2b-adaptable requirement.

### 8.4 Location search
- Bottom sheet (image 4): rounded search input + "Use current location" row + "Popular locations" list (seed: Lisbon, London, Paris, Madrid, Barcelona, Amsterdam, Rome…). Google Places backed.

### 8.5 Booking flow (the core funnel) — mirrors luggage-storage platforms step-for-step
Top **segmented progress bar**, back/close circular buttons, sticky bottom CTA throughout.

1. **When do you need it?** — quick chips "Today" / "Other days" (mirror image 5) → opens calendar.
2. **Pick date & time** — calendar with **range selection** (rounded indigo band), month nav, **Delivery time** + **Return time** dropdowns, sticky "Apply" (mirror images 6–9).
3. **Choose your kit / tier** — replaces the reference design's "What will you store?". Show **Tier cards 1–4** (Essentials / Comfort / Premium / Luxury) with hero image, contents summary ("Basic shoes · everyday outfit · hygiene kit · carry bag"), brand positioning, price/day + deposit. Single-select (or quantity stepper for multiple people), mirroring the stepper pattern (images 10–11). Tapping a tier can expand to show **included items + variations** (sizes: clothing S–XXL, shoe size, etc.) and **sponsored-brand** labels.
4. **Fulfilment** — choose **Pick up at a spot** (map/list) **or** **Delivery to address** (Places). For spot: pick the spot → **Spot detail**. For delivery: address + live-tracking promise.
5. **Review & extras** — price breakdown (rental × days, deposit, optional **Kit Protection** toggle, apply **wallet credit**), notes field, variation summary.
6. **Auth gate** (if not signed in) — auth sheet (image 22).
7. **Payment** — Stripe/PayPal; deposit hold; confirm.
8. **Confirmation** — success screen + QR + directions + "Add to bookings"; trigger **push opt-in** screen (image 12) if not yet enabled.

### 8.6 Spot detail page (mirror images 4–6)
- Image header + **"How it works"** info button (opens modal images 7–8).
- Bold title, status row ("Open 24h · Every day"), discount pill, "New on Travel Rescue".
- "Online booking required — pay online to access" note.
- Collapsible **opening hours**.
- **Reviews module:** big average (e.g. "5.0 · 4 reviews"), ★ histogram, "Traveller's choice" plum card, review cards (avatar, name, "1 day ago", stars), **"See all N reviews"**.
- **"Your booking includes":** Free cancellation · Kit Protection up to €10 000 · 24/7 support (plum icon tiles).
- Sticky **"Reserve this spot"** CTA.
- Favourite (♡) toggle.

### 8.7 Delivery surface (mirror images 19, 21)
- Hero ("Use Travel Rescue delivery to get a rescue kit without leaving where you are"), location input "Where should we deliver?", "Use current location", CTA "Book a delivery". Feeds into booking flow with `fulfillmentMode = delivery` and **live agent tracking**.

### 8.8 Bookings
- Tabs: **Upcoming / Active / Past**. Each card: tier, dates, spot/delivery, status chip, QR, primary action (Get directions / Track agent / Start return / Leave review). **Favourites** sub-section (spots/brands/agents).

### 8.9 Live tracking & chat
- For delivery/active reservations: **map with live agent location**, ETA, status timeline, and **in-app chat** (user ↔ agent ↔ admin loop). Real-time via Convex subscriptions.

### 8.10 Handover & return
- **Handover:** show booking **QR**; agent/spot scans to mark `picked_up`/`active` (luggage-storage platforms shows QR + certified tags, image 18).
- **Return:** "Start return" → choose return spot or schedule pickup → QR scan on receipt → `returned` → deposit released → review request.

### 8.11 Profile (mirror images 3, 23)
- Logged-out: "Sign in or register" card + indigo "Sign in" CTA.
- Rows: **Languages**, **Get help**, **Refer & earn (€5)**, **Terms of service**, **Privacy**; **app version** footer.
- Logged-in adds: account details, payment methods, saved addresses, notification settings, wallet/credit, marketing prefs.

### 8.12 Empty / error / offline states
- Friendly lavender empty states, skeleton loaders for map/cards, offline banner, graceful Places/Maps failure fallbacks.


---

## 9. Admin + Merchant web (Next.js) — BUILD SECOND

One web app, **role-gated**. `admin` sees everything; `merchant` sees only their brand; `spot_owner` may get a light web view (primary tooling is the Partner app).

### 9.1 Admin dashboard
- **Overview:** live KPIs — active reservations, GMV, deposit exposure, utilisation by tier, spots online, agents active, NPS/ratings.
- **Reservations:** searchable table + detail (timeline, payments ledger, override status, issue refund, capture/release deposit, open dispute).
- **Spots:** CRUD, approve/pause, hours, capacity, photos, region, commission, Connect onboarding status, map view.
- **Tiers & catalogue:** manage tiers (1–4), `kitItems`, `tierItems`, variations, replacement costs, sponsored flags, pricing/deposit.
- **Brands/Merchants:** approve partners, partnership type, allowed tier levels, payout config, performance.
- **Service partners & jobs:** laundry/repair/replace pipeline for returned kits.
- **Physical inventory:** `physicalKits` lifecycle, condition, servicing.
- **Users & roles:** manage roles, verification, credits, support actions.
- **Regions:** create/seed service regions, locales, currency.
- **Content/config:** dynamic home sections, badges, promos, feature flags, **tenant theming** (white-label).
- **Reviews moderation**, **notifications/broadcasts**, **audit logs**, **finance/payouts**.

### 9.2 Merchant portal (brand role)
- Brand profile & partnership terms (read), **catalogue contribution** (their items, variations, stock, photos), **tier placement** (which tiers carry their items), **analytics** (impressions, kits shipped containing their items, conversions, sponsored-placement ROI), payout statements (if applicable).

### 9.3 Design
- Same tokens/typography as mobile (indigo, heavy grotesk, rounded), Tailwind + shadcn/ui, data-dense but on-brand. Desktop-first, responsive.

---

## 10. Partner app (Storage / Agent) — Expo — BUILD THIRD

For spot staff and delivery/return **agents**. Operational, fast, scanner-first.

### 10.1 Agent/Spot home
- Today's **handovers** and **returns** queue; toggle **online/available**; spot capacity by tier.

### 10.2 Order handling
- **Accept/decline** incoming reservations (spot or delivery); reservation detail with customer, tier, items, variation selections, notes, QR.

### 10.3 Handover & return
- **Scan QR** to hand over a `physicalKit` → `active`; **scan on return** → inspect (condition photos/notes) → `returned`; flag damage/loss → triggers deposit-capture review in Admin.

### 10.4 Delivery mode
- Turn-by-turn / map to delivery address, **broadcast live location** (`agentLocations`), status updates (dispatched → en route → arriving → delivered), **chat** with customer.

### 10.5 Inventory & servicing
- Mark kits dirty/serviced; request servicing job; receive restocked kits.

### 10.6 Earnings
- Per-handover/per-delivery earnings, payout status (Stripe Connect).

---

## 11. Analytics & events
Instrument a single event bus (Convex `events` table or a provider like PostHog) for: funnel (home→tier→fulfilment→pay→confirm), search/region, tier mix, sponsored-item impressions/conversions, delivery vs pickup split, cancellation/return rates, deposit-capture rate, ratings, agent performance. These power both ops and the **PoC narrative** ("here's the funnel I designed and the metrics I'd optimise as PM").

---

## 12. Monetisation model (to implement & surface)
- **Rental:** `tier.dailyPriceMinor × days × quantity`.
- **Deposit:** `tier.depositMinor` (refundable hold).
- **Kit Protection (waiver):** optional `waiverMinor`.
- **Discounts/promos:** spot `discountPct`, "New on Travel Rescue", referral credit.
- **Brand partnerships:** `paid_placement` (brand pays to be in tiers) or `free_supply_for_marketing` (free stock for exposure) or `consignment`; sponsored items flagged + measured.
- **Provider revenue share:** payout per completed reservation (Connect).
- **Service-partner take rate** on servicing jobs.
Show the full **price breakdown** to the customer at review/checkout; show **deposit exposure & payouts** in Admin.

---

## 13. PoC scope & seed data (the demo build)

### 13.1 PoC fidelity (confirmed: hybrid demo)
- **Real Convex backend**, real schema, real reservation state machine and real-time tracking/chat.
- **Stripe + Google Maps in TEST mode** (test keys, test cards) — full flow wired, no real charges.
- **Seeded demo data** so every surface looks alive and the funnel is clickable end-to-end without manual onboarding.
- A **"Demo mode"** flag + **"Reset demo data"** admin action.

### 13.2 Seed (confirmed markets)
- **Regions:** **Lisbon** (EUR, locales EN/PT) and **London** (GBP, locale EN). Plus popular-location list (Paris, Madrid, Barcelona, Amsterdam, Rome, Tokyo) for search realism.
- **Spots:** ~15–25 per region across types (café, shop, hotel, locker, operated), realistic geo on the map, hours, photos (use royalty-free/placeholder assets — never copy the reference design's), ratings + reviews, some with discounts/"new"/"traveller's choice".
- **Tiers 1–4:** Essentials / Comfort / Premium / Luxury, each with `kitItems` (bag, outfit, footwear, hygiene kit) and **brand positioning** ascending; mark several items **sponsored** and attach demo **brands** (use clearly fictional or generic brand names to avoid trademark issues in the public PoC — e.g. "Núa Basics", "Vesta", "Lumen Care"; you may note "stand-ins for partners like Zara/Nivea" in internal copy only).
- **Demo users:** 1 customer (signed-in demo), 1 admin, 1 merchant, 1 spot_owner, 1 agent — with a one-tap login for the demo.
- **Reservations:** a few across states (confirmed, active w/ live agent, returned, completed-with-review) so Bookings, tracking, and Admin all show real content.
- **Physical kits** seeded so handover/return scans work.

### 13.3 Demo script (acceptance for "the application is impressive")
A reviewer can, from the seeded demo: open the app → see the indigo luggage-storage platforms-like home + map → search Lisbon → run the booking funnel → pick Tier 2 → choose delivery → hit auth → one-tap demo login → pay (test) → see confirmation + QR → watch a live agent move on the map + chat → see it in Bookings → open Admin web and watch the same reservation update + release the deposit → open Merchant portal and see the sponsored-item analytics. **This full loop must work.**


---

## 14. Build sequence for the Claude Code agent (do in this order)

> Each phase ends with a working, demoable state. Do not start a phase before the previous one's acceptance criteria pass.

**Phase 0 — Monorepo & backend foundation**
- Scaffold Turborepo (`apps/*`, `packages/*`), Convex project in `packages/backend`, shared `ui`/`config`/`i18n`/`types`.
- Implement the **full schema (§6)**, indexes, money/geo conventions, and the **reservation state machine** with no UI.
- Convex Auth (Google/Apple/Facebook/email) configured; tenant + theming scaffolding; EN i18n catalogue.
- **Done when:** schema deploys, auth works in a throwaway screen, seed script (§13) populates Lisbon+London.

**Phase 1 — Customer app, browse & funnel (no payment)**
- Design tokens + signature components (§5.4). Splash, top bar, Home (map + bottom sheet + dynamic sections), location search, Spot detail, How-it-works modal.
- Booking funnel (date-range, time, tier select, fulfilment) producing a **price quote** (no charge).
- **Done when:** a guest can browse Lisbon/London and reach a priced review screen that matches the luggage-storage platforms feel.

**Phase 2 — Customer auth, payment, confirmation, notifications**
- Auth sheet gate, Stripe (test) + PayPal, deposit hold, Kit Protection, wallet credit, confirmation + QR, push opt-in + Expo push + Resend email.
- Bookings tab (upcoming/active/past + favourites). Profile (languages, refer & earn, legal, version).
- **Done when:** the §13.3 customer half of the loop works end-to-end on the demo deployment.

**Phase 3 — Real-time: tracking, chat, return**
- Live agent tracking map + ETA, in-app chat, handover/return QR + state transitions, deposit release, review flow.
- **Done when:** an active reservation shows a moving agent + working chat, and can be returned + reviewed.

**Phase 4 — Admin + Merchant web**
- Next.js app, role gating, overview KPIs, reservations table+detail (refund/deposit/override), spots/tiers/catalogue/brands CRUD, regions, content/config + theming, reviews, payouts, audit.
- Merchant portal (catalogue contribution + sponsored analytics).
- **Done when:** the Admin half of §13.3 works (watch reservation update, release deposit, see merchant analytics).

**Phase 5 — Partner (Storage/Agent) app**
- Queue, accept/decline, scan handover/return, delivery mode + live location broadcast, chat, inventory/servicing, earnings.
- **Done when:** an agent can fulfil a delivery that the customer app tracks live, and process a return.

**Phase 6 — Polish & demo hardening**
- i18n PT (+ a couple more), empty/error/offline states, demo reset, "Demo mode" banner, web export of customer app for a shareable URL, README + demo script.

---

## 15. Acceptance criteria & definition of done (per surface)
- **Visual parity:** matches the luggage-storage platforms screenshots' layout, colour, radius, typography, sticky-CTA and progress-bar patterns (without copying the reference design's IP/photography/logo).
- **End-to-end:** the §13.3 loop passes on the `demo` deployment.
- **Real-time:** tracking + chat update without refresh (Convex subscriptions).
- **Money correctness:** integer minor units, deposit hold/capture/release verified in Stripe test dashboard, full price breakdown shown.
- **i18n:** switching locale (EN↔PT) re-renders all visible strings, dates, currencies.
- **Config:** at least one feature flag and the white-label theme override demonstrably change the customer app.
- **No secrets in client**, test keys only, `.env.example` documented.

## 16. Non-functional requirements
- Mobile: 60fps lists/maps, optimistic UI on quotes, skeletons, offline-tolerant.
- A11y: dynamic type, sufficient contrast (watch indigo-on-indigo), screen-reader labels, large tap targets (luggage-storage platforms uses big pills — keep it).
- Security/privacy: least-privilege Convex functions, role checks server-side, PII minimisation, GDPR-friendly (PT/UK markets), clear ToS/Privacy.
- Performance budgets and error monitoring (Sentry) wired but quiet in demo.

## 17. Open questions / future (non-blocking)
- Real brand partnerships (replace fictional stand-ins) before any non-demo launch — trademark review required.
- Insurance/underwriting model for Kit Protection at scale.
- Cross-border kit returns (drop in city A, keep travelling to city B).
- Subscription/"travel insurance bundle" tier; B2B/corporate travel accounts.
- Whether to expose a light web view for spot owners vs Partner-app-only.

## 18. Appendix — terminology map (luggage-storage platforms → Travel Rescue)
| luggage-storage platforms | Travel Rescue |
|--------|---------|
| Store your bags | Get a rescue kit |
| Storage point / locker / café (provider) | **Spot** (dispensing & return point) |
| "What will you store?" (sizes) | "Choose your kit" (**Tiers 1–4**) |
| Bag protection €10 000 | **Kit Protection** |
| luggage-storage platforms Delivery (send bags ahead) | **Travel Rescue Delivery** (kit delivered to you) |
| Traveller's choice | Traveller's choice (kept) |
| Reserve this locker | **Reserve this spot** |
| Refer & earn $5 | Refer & earn €5 (kept) |



[[[[Decide upon if the best designed infra is either a monorepo or a multirepo architecture, up to your best reasoning and professional standards industry for this type of ecosystem/product app]]]]

whyd did you designed it has a monorpeo instead of separate , per app repos? i can choose instesd correct?no need to reod the doc just reply to me.

11:05 PM
Yes, you can absolutely choose — it's a reversible call, not a constraint baked into the product.

I defaulted to a monorepo for a few concrete reasons specific to this project:

Shared backend. All four surfaces talk to the same Convex backend and the same domain types. In a monorepo, the Convex schema + generated types live in one packages/backend, and every app imports them directly — change a reservation field once, all apps see it instantly and the build breaks loudly if something's out of sync. In separate repos you'd publish that as a versioned package (or git submodule) and bump it in each app, which is more ceremony for a solo build.

Shared design system. You want pixel parity across customer/partner/admin with the same indigo/grotesk tokens and components. Monorepo lets packages/ui + tokens be one source of truth. Separate repos means republishing the UI lib on every tweak.

One person, one PoC, fast iteration. For a solo dev building a showcase, atomic commits across "schema + customer app + admin" in a single PR is just faster, and turbo only rebuilds what changed.

Where separate repos genuinely win — and might suit you if any of these are true: you'll have different teams/contractors per app, very different release cadences, you want to sell/open-source just one app cleanly, or you want hard access boundaries (e.g. agent app devs can't see admin code). For a shared-backend marketplace setup, though, the industry default is a monorepo precisely because the apps share a backend and design language.

If you'd rather go per-app repos, the main thing to decide is how the shared backend types + UI tokens get distributed (published npm package vs git submodule). Tell me your preference and I'll adjust that one section of the PRD — it's a small, localized change.

id rather go multirepos but where the backend that rules is the user app, if that makes sense and you understand what i mean technically.

11:06 PM

Validated multi-repo architecture with customer app owning backend deployment
Validated multi-repo architecture with customer app owning backend deployment
Yes, I understand exactly — and it makes sense. You want a "backend-owning app + satellite clients" topology: the customer app repo is canonical and owns the Convex project (schema, functions, auth config), it's the one that deploys the backend, and the admin and partner repos are separate repos that are thin clients pointing at that same Convex deployment. The customer repo "rules" — schema changes originate there, and everyone else conforms.

That's a legitimate and common pattern. The one technical wrinkle to solve deliberately is how the other two repos get type-safe access to the backend, because Convex's end-to-end type safety comes from the generated convex/_generated/api types, which live wherever the Convex project lives (the customer repo).

Three ways to bridge that, pick by how much ceremony you want:

Published types/client package (recommended). On each backend deploy, the customer repo builds and publishes a small versioned package — e.g. @rebound/api (the generated _generated API types + a configured client) — to a private registry (GitHub Packages works free). Admin/partner just npm install @rebound/api and keep full type safety. Clean ownership, explicit versioning, the customer repo genuinely "rules."
Git submodule (lowest ceremony). Admin/partner repos include the customer repo's convex/ folder as a read-only submodule. No publishing step, but you manage submodule pointer bumps manually.
Loose coupling (not recommended). Other apps call functions by string against the deployment URL and you give up compile-time type safety. Fast to start, painful later.
For a solo PoC I'd go #1, with #2 as the no-publish fallback.

Two things to keep in mind with this shape: the satellite repos now have a deploy-order dependency (backend deploys from the customer repo first; a schema change there can break admin/partner until they bump the package), and the customer repo's CI is what controls the Convex deployment and migrations. Both are fine — they're actually the point of letting the user app "rule."

Want me to patch the PRD's repo/architecture section (§4.2) and Phase 0 of the build sequence to reflect this — three repos, customer repo owns Convex, @rebound/api as the shared contract? Small, localized edit.