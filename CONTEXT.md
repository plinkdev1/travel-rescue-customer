# CONTEXT — Travel Rescue

Product vision and the decisions/trade-offs behind it, distilled from the PRD
(`demodocs/Rebound_PRD.md`). The PRD is the source of intent; this is the
working summary.

## Vision

**One line:** *luggage-storage platforms holds your bags. Travel Rescue gets you back on your feet when they're gone.*

Travellers lose access to their belongings mid-trip — theft, mugging, lost or
delayed luggage, being stranded. Travel Rescue is an **on-demand rental of pre-packed
"rescue" kit bags** (clothes, hygiene, footwear, a bag to carry it). A traveller
in trouble opens the app, finds a nearby **spot** (partner café/shop/hotel/locker
or a Travel Rescue-operated point) or requests **delivery**, picks a **tier** sized to
their need and budget, and within minutes has essentials. They use it and
**return it** (keeping consumables).

## Why this shape (the strategic thesis)

luggage-storage platforms runs a **luggage-storage** marketplace on existing local infrastructure
(cafés/shops/hotels/lockers) — customers **drop bags off**. Travel Rescue is the
**mirror image**: the same partner network becomes **dispensing/return points**
and customers **receive** a kit. Same network shape, opposite direction of value.
That makes Travel Rescue a **natural new vertical** for a luggage-storage platforms-style network and a
credible **acquisition/companion** story for luggage-storage platforms, Nannybag, Stasher, Radical Storage.

## Two objectives (both must be served)

1. **A genuinely shippable product** — a self-contained, white-label-ready B2B
   platform that could run as its own brand or be re-skinned per acquiring client.
2. **A portfolio-grade PoC** for a luggage-storage platforms Product Manager application —
   clickable end-to-end, beautiful, and obviously luggage-storage platforms-adjacent. The demo loop
   (PRD §13.3) is the acceptance bar: browse → funnel → pay (test) → confirm + QR
   → live agent tracking + chat → Bookings → Admin releases deposit → Merchant analytics.

## Personas & surfaces (Uber/Uber-Eats model, one backend)

- **Customer** (traveller) — Expo app. *Built first.*
- **Agent / spot staff** — Expo Partner app (on-location, scanner-first, live location).
- **Admin ops + Brand/Merchant** — Next.js web, role-gated (merchant work is back-office, so it's a role in Admin, not a 4th app).
- **Service partners** (laundry/repair/replace) — managed via Admin.

## Monetisation surfaces (model + show in UI)

Tiered **rental fee** + refundable **deposit hold** + optional **Kit Protection**
waiver + **brand partnerships** (paid placement / free supply for marketing /
consignment; higher tiers = premium brands; sponsored items flagged + measured)
+ **provider revenue share** (Connect payout per completed reservation) +
**service-partner take rate** + **referral credit**.

## Multi-tenant from day one

The schema is tenant- and vertical-configurable: a clothing brand, a pure-logistics
client, or a luggage-storage platforms white-label can all be expressed via `tenants.featureFlags`,
`fulfillmentModes`, `verticalConfig`, and theme token overrides — but the
luggage-rescue vertical ships **live and fully seeded**. We model the rescue domain
concretely and gate variability behind config, rather than over-abstracting.

## Key decisions & trade-offs

- **Name: Travel Rescue** — literal inverse of *luggage-storage platforms*, communicates recovery, brandable, deliberately luggage-storage platforms-adjacent. White-label mode supports re-skins ("luggage-storage platforms Rescue", etc.).
- **Multi-repo, customer-owned backend** (chosen over the PRD's original monorepo): three separate GitHub repos; the **customer repo is canonical** — it owns/deploys Convex and **publishes `@rebound/api`**; admin/partner are satellites that consume it. Trade-off: satellites have a deploy-order dependency on the customer repo and bump the package on schema changes — which is the point of letting the user app "rule".
- **2 mobile + 1 web** (not 4 apps): spot/agent work is operational → Partner app; brand/merchant work is back-office → a role inside Admin web.
- **Convex local/anonymous dev** for the PoC — no cloud account needed; wired so a real `CONVEX_DEPLOY_KEY` drops in later. *Constraint:* this environment's egress must allowlist `*.convex.dev`/`*.convex.cloud` to run the live backend (see CLAUDE.md). Offline, we verify with `convex-test`.
- **Money** always integer minor units + currency. **Real-time** via Convex subscriptions (tracking + chat).
- **Payments = Merchant of Record.** **Lemon Squeezy is the principal processor + MoR** (handles tax, fraud, subscriptions, discount codes, affiliates/referrals). **Stripe** and **PayPal** are optional alternatives. Hard rule: **exactly one active payment provider per tenant** (mutual exclusion) to avoid duplicate payouts — selecting one in Admin replaces the other. Adapters sit behind a single interface (`lib/payments.ts`).
- **Fictional brand stand-ins only** in the public PoC (e.g. Núa Basics, Vesta, Lumen Care); no luggage-storage platforms IP — mirror feel, not assets.
- **Postgres stays out** unless a specific client driver requires it (see `demodocs/ENTERPRISE-SQL-OPTIONS.md`); Convex-only is the default.

## Expanded platform capabilities (required across the ecosystem)

- **Complete white-label** — every app is rebrandable via `tenants.theme` (colours, type, button shape, logo/icon/splash/favicon) at runtime; fork + reskin with zero code edits. `@rebound/ui` holds the defaults.
- **Onboarding + guided tours** — content-driven onboarding per app, and a replayable **guided-tours** system (driver.js / RN equivalent) with a dedicated page; tours are authored in Admin and can be added anytime.
- **Full professional RBAC** — permission catalogue + system roles + tenant-defined custom roles; enforced server-side on every privileged action.
- **Admin-managed integrations** — all third-party keys (payments, maps, email, push, AI agents) are entered by B2B clients in an Admin tab (`integrations`, encrypted), never in code.
- **Geofenced markets** — Admin adds countries (on/off toggles) and cities/regions with polygonal geofences on demand.
- **Maps vs Waze** — user-selectable directions provider.
- **Cohesive B2B presentation** — versioned ZIP releases, UI screenshots, and showcase-grade READMEs kept consistent across all three repos (this is a reusable product line, so quality must be uniform).

## Design language (luggage-storage platforms parity)

Vivid indigo chrome (`#4F46E5`), plum accents (`#5C1A46`), lavender surfaces
(`#ECEAFE`); heavy geometric grotesk headings; pill/full-radius buttons, search
and chips; 20px cards; soft low-contrast shadows; sticky full-width indigo bottom
CTA on every flow screen; segmented progress bars; draggable map bottom sheet
with custom kit-bag markers. Tokens live in `@rebound/ui`. See `demodocs/` screens.
