# ROADMAP — Rebound

Approved plan. Customer app is built **fully** (Phases 0–3 + customer polish)
before the satellite repos (admin, partner) are touched. Each phase ends in a
working, demoable state; a phase doesn't start until the previous one's
acceptance passes.

**Status legend:** ✅ done · 🔄 in progress · ⏳ pending · 🔒 blocked on Convex egress

---

## Phase 0 — Foundation & backend  *(this repo)*

- ✅ **Workspace scaffold** — pnpm + Turborepo, `apps/*` + `packages/*`, `.npmrc` (hoisted for Expo).
  *Done when:* `pnpm install` resolves and the backend package builds.
- ✅ **Offline Convex toolchain** — hand-authored `_generated` shim + `convex-test` + Vitest.
  *Done when:* `typecheck` and `test` pass with no network. *(17 tests green.)*
- ✅ **Full domain schema (§6)** — all tables, indexes, money-minor/geo/geohash conventions.
  *Done when:* schema typechecks and an in-memory `convex-test` smoke test reads/writes it.
- ✅ **Reservation state machine (§6.3)** — pure module + `assertTransition` + timeline contract.
  *Done when:* unit tests drive every valid transition and reject illegal ones. *(done)*
- ✅ **Pricing engine (§12)** — pure `computeQuote` (rental × days × qty, discount, waiver, credit, deposit).
  *Done when:* unit tests cover discount rounding, credit clamping, multi-qty, same-day. *(done)*
- ⏳ **Shared scaffolding packages** — `@rebound/ui` design tokens (§5), `@rebound/i18n` EN catalogue, `@rebound/config`.
  *Done when:* tokens + EN strings import cleanly into a throwaway screen.
- 🔒 **Convex Auth** (Google/Apple/Facebook/email) + tenant/theming wiring.
  *Done when:* a throwaway screen signs in and reads the current user. *(needs egress + provider keys)*
- 🔒 **Seed script (§13)** — Lisbon (EUR) + London (GBP), ~15–25 spots/region, Tiers 1–4 with fictional brands, demo users, reservations across states, physical kits.
  *Done when:* one command seeds both regions; `convex-test` asserts the seeded counts. *(seed authorable now; live run needs egress)*
- 🔒 **Live deploy** — `convex dev` deploys the schema to a real deployment.
  *Done when:* schema deploys and the dashboard shows the tables. *(needs egress)*

## Phase 1 — Customer: browse & funnel (no payment)

- ⏳ Design tokens → **signature components** (§5.4): top bar, search/date pills, spot card, segmented progress, range calendar, steppers, tier card, sticky CTA, bottom sheets, auth sheet.
  *Done when:* a component gallery renders all primitives at Bounce parity.
- ⏳ Splash, **Home** (map + draggable bottom sheet + dynamic sections), location search, **Spot detail**, How-it-works modal.
  *Done when:* a guest browses Lisbon/London on the map and opens spot detail.
- ⏳ **Booking funnel** → live **price quote** (no charge): when → date/time range → tier → fulfilment → review.
  *Done when:* a guest reaches a priced review screen matching the Bounce feel.

## Phase 2 — Customer: auth, payment, confirmation, notifications

- ⏳ Auth-sheet gate; Stripe test (rental + deposit **hold**) + Kit Protection + wallet credit; confirmation + QR; push opt-in + Expo push + Resend email; one-tap demo login.
  *Done when:* a test booking charges rental, authorises a deposit hold (visible in Stripe test), lands in Bookings with a QR.
- ⏳ **Bookings** (upcoming/active/past + favourites) and **Profile** (languages, refer & earn, legal, version).
  *Done when:* the customer half of the §13.3 demo loop works end-to-end on the demo deployment.

## Phase 3 — Customer: real-time (tracking, chat, return)

- ⏳ Live agent tracking map + ETA; in-app chat (Convex subscriptions); handover/return QR + state transitions; deposit **release**; review flow.
  *Done when:* an active reservation shows a moving agent + working chat, and can be returned + reviewed without refresh.

## Phase C-Polish — Customer "done" milestone *(pause for review before satellites)*

- ⏳ PT locale (+1–2 more), empty/error/offline states, **demo reset** + "Demo mode" banner, **web export** shareable URL, README + demo script.
  *Done when:* a fresh reviewer runs the full customer loop from a shared link.

## Phase 4 — Admin + Merchant web *(admin repo)*

- ⏳ Publish + consume `@rebound/api`; role gating; KPI overview; reservations table + detail (refund / capture-release deposit / override / dispute); CRUD spots/tiers/catalogue/brands/regions; content/flags/theming; reviews; payouts; audit; merchant sponsored-item analytics.
  *Done when:* the admin half of §13.3 works (watch a reservation update live, release a deposit, see merchant analytics).

## Phase 5 — Partner (storage/agent) app *(partner repo)*

- ⏳ Queue; accept/decline; scan QR handover/return + condition inspection; delivery mode + live location broadcast + chat; inventory/servicing; earnings.
  *Done when:* an agent fulfils a delivery the customer app tracks live, and processes a return that releases the deposit.

## Phase 6 — Cross-surface hardening

- ⏳ Full §13.3 loop across all three apps; more locales; white-label theme + a feature flag demonstrably reskinning the customer app; perf/a11y; Sentry wired-but-quiet; final demo script + shareable links.
  *Done when:* all §15 acceptance criteria pass.
