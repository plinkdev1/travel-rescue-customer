# Travel Rescue / Rebound — development task log

> **Generated file — do not edit.** Change `docs/tasklog/tasklog.json` and run `pnpm tasklog`.
> The same content, filterable, is in [`docs/tasklog.html`](docs/tasklog.html).

The single status register for both ecosystems: the white-label Travel Rescue repositories and the branded Rebound edition. Work runs top to bottom, one workstream at a time; each task has a test for "done". This file is the source — TASKLOG.md and docs/tasklog.html are generated from it and always match.

**Updated 2026-11-20** · **6 of 181 tasks done (3%)** · 1 in progress · 168 to do · 6 waiting on the owner

Status: ✅ Done · 🔄 In progress · ⛔ Waiting on the owner · ⏳ To do

## Now

- 🔄 **W1.2** Sign-in with Convex Auth: e-mail and password, e-mail code, Google, Apple
- ⏳ **F.7** Continuous integration on every repository
- ⏳ **F.8** Linter and formatter on every repository
- ⏳ **F.9** Documents state what exists
- ⏳ **W1.3** Demo sign-in behind a deployment switch
- ⏳ **W1.4** Staff and provider accounts: invitation, first sign-in, password reset

## Waiting on the owner

| Needed | Why | Unblocks |
|---|---|---|
| Merge the open pull request on travel-rescue-public-demo | Its main branch only accepts pull requests; the viewer security fix is waiting there. | F.5 |
| Stripe account with Connect enabled — test keys first | To run real test-mode charges, deposit holds, refunds and partner payouts. | W3.9 |
| Apple Developer and Google Play accounts, and the app identifiers to use | Store builds cannot be made or signed without them. | W6.12 |
| Google and Apple sign-in credentials | Social sign-in stays switched off until they exist; e-mail sign-in works without them. | W1.2 |
| An e-mail sending domain (Resend key) | Verification codes, receipts and password resets are logged locally until then. | W1.2, W1.4, W6.5 |
| A maps key, or agreement to use open map data | Decides the native map library and place search. | W6.3 |
| A production Convex project | Everything runs on a local deployment today. | W15.6 |
| Legal review of Terms, Privacy, Kit Protection and Rescue Guarantee | They are drafts. | W15.7 |
| Permission to bypass the pull-request rule once on travel-rescue-public-demo | Removing the personal e-mail address and old brand name means rewriting that repository's history, which the rule forbids. | W15.5 |

## Workstreams

| # | Workstream | Done | Progress |
|---|---|---|---|
| F | [Foundations and hygiene](#f--foundations-and-hygiene) | 5/9 | 56% |
| W1 | [Identity and access](#w1--identity-and-access) | 1/23 | 4% |
| W2 | [Money and state](#w2--money-and-state) | 0/23 | 0% |
| W3 | [Payments on Stripe Connect](#w3--payments-on-stripe-connect) | 0/10 | 0% |
| W4 | [One source of truth](#w4--one-source-of-truth) | 0/6 | 0% |
| W5 | [Platform upgrades](#w5--platform-upgrades) | 0/6 | 0% |
| W6 | [Native readiness](#w6--native-readiness) | 0/12 | 0% |
| W7 | [Customer experience](#w7--customer-experience) | 0/16 | 0% |
| W8 | [Languages](#w8--languages) | 0/10 | 0% |
| W9 | [Design system and imagery](#w9--design-system-and-imagery) | 0/9 | 0% |
| W10 | [Admin console and operations](#w10--admin-console-and-operations) | 0/16 | 0% |
| W11 | [Provider apps](#w11--provider-apps) | 0/8 | 0% |
| W12 | [Brand partnerships](#w12--brand-partnerships) | 0/9 | 0% |
| W13 | [Distribution partners](#w13--distribution-partners) | 0/8 | 0% |
| W14 | [Website, toolkit and internal-ops](#w14--website-toolkit-and-internal-ops) | 0/8 | 0% |
| W15 | [Editions and distribution](#w15--editions-and-distribution) | 0/8 | 0% |

## F — Foundations and hygiene

**Goal.** Know the real state, stop the bleeding, and make progress visible.

**Finished when.** Every repository checks itself on each push and its documents describe what really exists.

**Progress.** 5 of 9 done · 0 in progress · 3 to do · 1 waiting on the owner

| ID | Task | Repositories | Status | Done when |
|---|---|---|---|---|
| F.1 | Audit of both ecosystems | customer | ✅ Done | Summary, five detailed reports and 110 runnable reproductions are in the repo. Done 2026-11-20 — customer 0.62.0 |
| F.2 | Patch dependency advisories | customer, admin, partner, driver, servicer, ops, website, toolkit | ✅ Done | No critical advisory anywhere; what remains needs the Expo upgrade. Done 2026-11-20 — customer 0.62.0 · admin 0.14.4 · partner 0.9.3 · driver 0.8.3 · servicer 0.8.3 · ops 0.5.4 · website 0.5.2 · toolkit 0.4.2 |
| F.3 | Booking funnel: date range, false success, double booking, error messages | customer | ✅ Done | A browser run selects a range, books once on a double tap, and shows an error when a kit is sold out. Done 2026-11-20 — customer 0.62.0 |
| F.4 | Headers fit every phone width; readable status labels | customer, partner, driver, servicer | ✅ Done | Every tab is on screen at 390, 360 and 320pt; no raw status codes. Done 2026-11-20 — customer 0.62.0 · partner 0.9.4 · driver 0.8.4 · servicer 0.8.4 |
| F.5 | Public demo viewer: stay inside its folder, listen on loopback | demo | ⛔ Waiting on the owner | The fix is on main. _Fixed and pushed to the branch claude/laughing-bell-ll6irr (v1.0.1). main only accepts pull requests — waiting for the owner to merge._ |
| F.6 | Task log: one data file, generated Markdown and HTML | customer | ✅ Done | pnpm tasklog writes both files; pnpm tasklog --check fails when they are stale. Done 2026-11-20 — customer 0.63.0 |
| F.7 | Continuous integration on every repository | customer, admin, partner, driver, servicer, ops, website, toolkit | ⏳ To do | Each push runs typecheck, tests, build and a dependency audit, and shows the result on GitHub. |
| F.8 | Linter and formatter on every repository | customer, admin, partner, driver, servicer, ops, website, toolkit | ⏳ To do | One shared rule set; a lint error fails the build. |
| F.9 | Documents state what exists | customer, admin, partner, driver, servicer, ops, website, toolkit | ⏳ To do | No README lists a simulated feature as shipped; versions in README, changelog and package agree. _Canonical repo corrected 2026-11-20; the satellites' READMEs still overstate._ |

## W1 — Identity and access

**Goal.** The backend decides who is calling from the sign-in session and nothing else, and every record is checked against that caller.

**Finished when.** The 38 attack tests no longer succeed, and no public function accepts an identity as an argument.

**Progress.** 1 of 23 done · 1 in progress · 21 to do · 0 waiting on the owner

| ID | Task | Repositories | Status | Done when |
|---|---|---|---|---|
| W1.1 | Upgrade Convex and its test library | customer | ✅ Done | Convex 1.51 and the current convex-test; 180 tests green. Done 2026-11-20 — customer 0.63.1 |
| W1.2 | Sign-in with Convex Auth: e-mail and password, e-mail code, Google, Apple | customer | 🔄 In progress | A new traveller can register, verify, sign in and out; providers without credentials stay hidden. |
| W1.3 | Demo sign-in behind a deployment switch | customer | ⏳ To do | With the switch off the demo functions refuse; with it on they only ever return accounts marked as demo. |
| W1.4 | Staff and provider accounts: invitation, first sign-in, password reset | customer | ⏳ To do | An admin invites a driver by e-mail; the driver sets a password and signs in. No self-signup for staff. |
| W1.5 | Caller derived from the session in every function | customer | ⏳ To do | No public function has an actor, user, agent, driver, host or servicer id argument that names the caller. |
| W1.6 | Tenant separation | customer | ⏳ To do | A caller from one tenant gets "not found" for every record of another; the tenant is never taken from client input for private data. |
| W1.7 | Ownership and assignment checks | customer | ⏳ To do | A customer reaches only their own bookings, chat, inbox, addresses and files; a provider only work assigned to them. |
| W1.8 | Close the 49 unauthenticated functions | customer | ⏳ To do | Only catalogue, spots, theme, content and price quotes answer without a session, and they return no personal data. |
| W1.9 | Role governance | customer | ⏳ To do | Nobody can grant a role above their own; a custom role cannot reuse a system role's name; custom roles can be assigned and are honoured. |
| W1.10 | User and session lifecycle | customer | ⏳ To do | An admin can disable a user, change roles and end all their sessions; an erased account holds no authority. |
| W1.11 | Real encryption for stored keys | customer | ⏳ To do | Keys are encrypted with a secret from the deployment; saving fails if the secret is missing; old values are migrated. |
| W1.12 | Rate limits | customer | ⏳ To do | Failed sign-ins, discount-code guesses and message floods are slowed per caller. |
| W1.13 | Input bounds | customer | ⏳ To do | Shared validators reject non-finite numbers, out-of-range values and over-long text everywhere. |
| W1.14 | File uploads | customer | ⏳ To do | Only a signed-in caller can upload; type and size are checked; files have an owner and are deleted on replace and on erasure. |
| W1.15 | Reviews that cannot be forged | customer | ⏳ To do | A review needs a completed booking involving the subject, one per booking and subject; averages come from stored sums. |
| W1.16 | Audit trail written in one place | customer | ⏳ To do | Every privileged write records the real caller under the target's tenant, including catalogue, nodes, fulfilment and claims. |
| W1.17 | Privacy requests | customer | ⏳ To do | Export is complete; deletion needs a fresh sign-in, is refused mid-rental and leaves no personal data behind. |
| W1.18 | Platform metrics behind a staff session | customer, ops | ⏳ To do | The metrics query refuses without a staff session holding the analytics permission. |
| W1.19 | Customer app: sign-in, sign-up, guarded routes, safe session storage | customer | ⏳ To do | Signed-out visitors can browse and quote; booking asks them to sign in; an expired session returns them to sign-in. |
| W1.20 | Provider apps on the new sign-in | partner, driver, servicer | ⏳ To do | Each app requires a session for every screen and sends no identity arguments. |
| W1.21 | Admin console on the new sign-in | admin | ⏳ To do | Access follows permissions, not role names; an owner can enter; a merchant sees only what the backend allows; every route is guarded. |
| W1.22 | Internal-ops console behind staff sign-in | ops | ⏳ To do | The console shows nothing until a platform staff member signs in. |
| W1.23 | Attack tests adopted as regression tests | customer | ⏳ To do | All 38 run in the normal suite and assert that the attack is refused. |

## W2 — Money and state

**Goal.** Every booking, refund, deposit, payout and stock movement is correct, happens once, and can be reconciled.

**Finished when.** The 72 money tests pass in the normal suite.

**Progress.** 0 of 23 done · 0 in progress · 23 to do · 0 waiting on the owner

| ID | Task | Repositories | Status | Done when |
|---|---|---|---|---|
| W2.1 | Write down the business rules | customer | ⏳ To do | docs/POLICIES.md states how days are counted, what cancelling and not showing up cost, who pays for discounts, which currency partners are paid in, and who earns a referral credit. _Defaults chosen by the builder; the owner can change any of them in one place._ |
| W2.2 | Validate every booking input | customer | ⏳ To do | Bad dates, absurd ranges and quantities, inactive tiers, paused spots and unknown users are refused. |
| W2.3 | Booking is safe to retry | customer | ⏳ To do | The same request sent twice makes one booking and one charge. |
| W2.4 | One function owns every status change | customer | ⏳ To do | Cancelling or completing by any route has the same money, stock, kit and payout effects. |
| W2.5 | Stock that goes back up | customer | ⏳ To do | Each booking holds stock for its dates and frees it on return or cancellation, for pickup, delivery and walk-ins alike. |
| W2.6 | Refunds with a ceiling | customer | ⏳ To do | A refund is tied to its charge, never exceeds what is left of it, and goes to the provider that took the money. |
| W2.7 | Deposit life cycle | customer | ⏳ To do | The hold is released when a rental completes; a partial capture releases the rest; negative amounts are refused. |
| W2.8 | Fair cancellation | customer | ⏳ To do | Priced from the amounts frozen at booking; free until the kit is handed over; time counts from the handover. |
| W2.9 | A currency on every price | customer | ⏳ To do | Tiers, add-ons, discount codes and wallet credit carry a currency and are never applied to another; reports total per currency. |
| W2.10 | Wallet ledger | customer | ⏳ To do | Every credit and debit is a row; the balance is their sum and can never go below zero. |
| W2.11 | Rewards the server decides | customer | ⏳ To do | Share and referral rewards come from tenant settings, are granted on completion and are taken back on a full refund. |
| W2.12 | Payouts that match what was collected | customer | ⏳ To do | One payout per role and booking, never more than was collected, rates frozen at booking, "paid" only when the provider confirms. |
| W2.13 | Jobs belong to one provider | customer | ⏳ To do | Accepting an already-accepted job is refused; only the assignee can advance or complete it; delivery and return legs are explicit. |
| W2.14 | Kit Protection that works | customer | ⏳ To do | Buying it is recorded; a claim is accepted; approved claims on one booking never exceed the plan's limit. |
| W2.15 | Tamper evidence that counts | customer | ⏳ To do | A wrong seal is recorded and blocks the handover or return; the expected seal is never sent to an app. |
| W2.16 | Kits and bookings stay in step | customer | ⏳ To do | One kit per unit booked, of the tier paid for; cancelling releases it; the older fulfilment path cannot corrupt a sealed kit. |
| W2.17 | Disputes are a real state | customer | ⏳ To do | Nothing is paid out while a booking is disputed; a failed inspection opens a repair job and a deposit decision. |
| W2.18 | Scheduled jobs | customer | ⏳ To do | Unpaid bookings expire, no-shows are closed, overdue rentals accrue late days, deposits release on time, old sessions are purged. |
| W2.19 | Days counted by the calendar of the place | customer | ⏳ To do | A weekend across a clock change bills the same as any other weekend. |
| W2.20 | Reports that add up | customer | ⏳ To do | Revenue is net of refunds, deposits held excludes cancelled bookings, nothing sums two currencies. |
| W2.21 | No dead ends in the booking states | customer | ⏳ To do | Every state has a way out, including a kit lost before inspection and a walk-in without a phone. |
| W2.22 | Reads that scale | customer | ⏳ To do | No query loads a whole table; queues, lists and dashboards use indexes, pages and stored totals. |
| W2.23 | Money tests adopted as regression tests | customer | ⏳ To do | All 72 run in the normal suite and pass. |

## W3 — Payments on Stripe Connect

**Goal.** Real money through one provider that allows physical rentals and partner payouts. Lemon Squeezy closes on 2027-03-31 and never allowed this kind of business.

**Finished when.** A test-mode booking charges, holds a deposit, refunds and pays partners, visible in the Stripe dashboard.

**Progress.** 0 of 10 done · 0 in progress · 9 to do · 1 waiting on the owner

| ID | Task | Repositories | Status | Done when |
|---|---|---|---|---|
| W3.1 | Provider model: Stripe default, PayPal optional, Lemon Squeezy removed | customer, admin | ⏳ To do | Still exactly one active provider per tenant; existing tenants are migrated; documents and screens no longer mention Lemon Squeezy. |
| W3.2 | Stripe adapter: customer, charge, saved card, deposit hold, refund | customer | ⏳ To do | Each operation is an action with an idempotency key and is covered by tests against recorded Stripe responses. |
| W3.3 | Partner accounts and payouts through Connect | customer | ⏳ To do | A partner completes Stripe onboarding from their app; a completed booking transfers their share. |
| W3.4 | Webhooks: signature check, no double handling | customer | ⏳ To do | A replayed or forged event changes nothing; every handled event is recorded. |
| W3.5 | Booking waits for payment | customer | ⏳ To do | A booking is "awaiting payment" with stock held until Stripe confirms, and expires if it never does. |
| W3.6 | Deposits as card holds near pickup | customer | ⏳ To do | The card is saved at booking; the hold is placed within its validity window and renewed or released on schedule. |
| W3.7 | Checkout in the customer app | customer | ⏳ To do | Web uses Stripe's hosted fields; phones use the native payment sheet; a failed payment explains why. |
| W3.8 | Admin: refunds, disputes, payout status, onboarding state | admin | ⏳ To do | Money actions show the provider's real state and need a confirmation with amount and reason. |
| W3.9 | End-to-end run in Stripe test mode | customer | ⛔ Waiting on the owner | The full loop is seen in a Stripe test dashboard. _Needs the owner's Stripe test keys._ |
| W3.10 | PayPal adapter to the same interface | customer | ⏳ To do | A tenant can switch to PayPal and take a test payment. |

## W4 — One source of truth

**Goal.** Each piece of code exists once. The other apps cannot call the backend wrongly, and the Rebound edition can never drift again.

**Finished when.** A renamed backend function fails the other apps' build, and a rebrand is one command.

**Progress.** 0 of 6 done · 0 in progress · 6 to do · 0 waiting on the owner

| ID | Task | Repositories | Status | Done when |
|---|---|---|---|---|
| W4.1 | Typed backend contract for the other apps | customer, admin, partner, driver, servicer, ops | ⏳ To do | Every app compiles against the backend's real function names, arguments and results. |
| W4.2 | Shared kit for the provider apps | customer, partner, driver, servicer | ⏳ To do | Sign-in, session, navigation, primitives, onboarding, inbox, earnings and settings exist once and are synced into each app by a script that fails on drift. |
| W4.3 | Shared design tokens and translations for every app | customer, admin, partner, driver, servicer, ops, website, toolkit | ⏳ To do | No app carries its own copy of the colours, type scale or translation files. |
| W4.4 | Bring Rebound-only work into the source | customer, admin, driver | ⏳ To do | The driver earnings breakdown, translated add-on and referral text, app icons and native settings from the Rebound copy are in the white-label source. |
| W4.5 | Brand packs and an edition generator | customer, rebound | ⏳ To do | One command builds the Rebound edition from the source plus a brand pack: name, colours, logos, app identity, catalogue, legal text. |
| W4.6 | De-brand the white-label source | customer, admin, partner, driver, servicer | ⏳ To do | No package name, storage key, seed value, script or screenshot in the white-label repos says Rebound. |

## W5 — Platform upgrades

**Goal.** Everything on current releases, so the remaining advisories clear and new platform features are available.

**Finished when.** Zero dependency advisories in every repository.

**Progress.** 0 of 6 done · 0 in progress · 6 to do · 0 waiting on the owner

| ID | Task | Repositories | Status | Done when |
|---|---|---|---|---|
| W5.1 | Expo 58, React Native 0.88, React 19 — customer app | customer | ⏳ To do | The web export passes the browser checks and the app type-checks on the new SDK. |
| W5.2 | Expo 58, React Native 0.88, React 19 — provider apps | partner, driver, servicer | ⏳ To do | Same checks for all three. |
| W5.3 | Next 16 and React 19 — admin | admin | ⏳ To do | Builds, every page loads, no console errors. |
| W5.4 | Tailwind 4 — admin and the three Vite apps | admin, ops, website, toolkit | ⏳ To do | Screens match the before-screenshots. |
| W5.5 | TypeScript 6, then 7 | customer, admin, partner, driver, servicer, ops, website, toolkit | ⏳ To do | Every repository type-checks on TypeScript 7. |
| W5.6 | Test and build tools current | customer, admin, partner, driver, servicer, ops, website, toolkit | ⏳ To do | Vitest, Playwright, Vite, pnpm and Turborepo on current releases. |

## W6 — Native readiness

**Goal.** The four mobile apps can be installed from the stores and use the phone properly.

**Finished when.** Installable iOS and Android builds complete a booking end to end.

**Progress.** 0 of 12 done · 0 in progress · 11 to do · 1 waiting on the owner

| ID | Task | Repositories | Status | Done when |
|---|---|---|---|---|
| W6.1 | App identity: identifiers, icons, splash, permissions, link scheme, build profiles | customer, partner, driver, servicer | ⏳ To do | expo prebuild succeeds for iOS and Android in each app. |
| W6.2 | Session in secure storage; preferences persisted; start-up waits for both | customer, partner, driver, servicer | ⏳ To do | A cold start on a phone stays signed in and skips onboarding. |
| W6.3 | Real maps with clustering and place search | customer, partner, driver | ⏳ To do | The native map shows spots, clusters them and searches addresses. |
| W6.4 | Location: permission flow and true "nearby" | customer, driver | ⏳ To do | Distances and walking times are from where the traveller is; drivers share live position in the background. |
| W6.5 | Push notifications end to end | customer, partner, driver, servicer | ⏳ To do | A status change on one phone raises a notification on another, and tapping it opens the right screen. |
| W6.6 | QR codes: shown to the traveller, scanned by staff, checked by the server | customer, partner, driver, servicer | ⏳ To do | A handover only happens after the camera reads the right code. |
| W6.7 | Photos as evidence | customer, partner, servicer | ⏳ To do | Seal, return and inspection photos are taken in the app and attached to the custody record. |
| W6.8 | Works with a bad connection | customer, partner, driver, servicer | ⏳ To do | An offline banner, retries, and no duplicate actions after reconnecting. |
| W6.9 | Crash reporting and product analytics | customer, partner, driver, servicer, admin | ⏳ To do | A crash and the booking funnel are visible in their dashboards once keys are set. |
| W6.10 | Phone polish: fonts bundled, keyboard, safe areas, status bar, Android back | customer, partner, driver, servicer | ⏳ To do | No overlapping keyboard, clipped footer or dead back button. |
| W6.11 | Device-level end-to-end tests | customer | ⏳ To do | A scripted booking runs on an emulator in continuous integration. |
| W6.12 | Store builds | customer, partner, driver, servicer | ⛔ Waiting on the owner | Signed builds are in TestFlight and Play internal testing. _Needs the owner's Apple and Google developer accounts._ |

## W7 — Customer experience

**Goal.** Every screen the traveller sees is complete, clear at a stressful moment, and pleasant to use.

**Finished when.** The screen table in docs/audit/03-customer-app.md reads "complete" for every route.

**Progress.** 0 of 16 done · 0 in progress · 16 to do · 0 waiting on the owner

| ID | Task | Repositories | Status | Done when |
|---|---|---|---|---|
| W7.1 | Tab navigation with working back everywhere | customer | ⏳ To do | Tabs keep their state; back never dead-ends or leaves the app. |
| W7.2 | Home: draggable sheet, real search, locate me, map and list linked | customer | ⏳ To do | Searching a place moves the map; tapping a marker highlights its card. |
| W7.3 | Spot page: address, hours, gallery, rating breakdown, favourite | customer | ⏳ To do | Everything a traveller needs to choose a spot is on one page. |
| W7.4 | Booking: sizes, what-where-when summary, wallet credit, real times | customer | ⏳ To do | The review step shows the full order and the price never surprises. |
| W7.5 | Delivery: address step with place search and the right region | customer | ⏳ To do | A delivery cannot be booked without an address inside a served area. |
| W7.6 | Build-your-kit connected to booking | customer | ⏳ To do | Choosing rent or keep per piece ends in a real booking at the quoted price. |
| W7.7 | Booking detail: code, directions, the next step for each state | customer | ⏳ To do | Each of the 15 states shows what is happening and what the traveller should do. |
| W7.8 | Return flow in the app | customer | ⏳ To do | The traveller can start a return, seal it with photos, choose a drop point and see the deposit released. |
| W7.9 | Bookings: upcoming, active, past; favourites | customer | ⏳ To do | The active booking is always first. |
| W7.10 | Tracking: arrival time, safe chat, tips with confirmation | customer | ⏳ To do | A failed message stays in the box; a tip needs one confirmation. |
| W7.11 | Profile: payment methods, addresses, notification settings, legal pages | customer | ⏳ To do | No row is a dead end. |
| W7.12 | Notifications open what they talk about | customer | ⏳ To do | Tapping a notification goes to its booking. |
| W7.13 | Guided tours anchored to the real screens | customer | ⏳ To do | Each tour step highlights the control it describes. |
| W7.14 | Loading, empty and error states; an error boundary | customer | ⏳ To do | No blank screen, endless "Loading…" or crash on a bad link. |
| W7.15 | Accessibility | customer | ⏳ To do | Every control has a role and a label, targets are at least 44pt, contrast passes, overlays trap focus. |
| W7.16 | Push opt-in screen and first-launch polish | customer | ⏳ To do | Onboarding works offline and by swipe, and asks for notifications at the right moment. |

## W8 — Languages

**Goal.** Every app speaks eight languages completely, including one written right to left.

**Finished when.** A test fails if any app has an untranslated string in English, Portuguese, Spanish, French, German, Italian, Dutch or Arabic.

**Progress.** 0 of 10 done · 0 in progress · 10 to do · 0 waiting on the owner

| ID | Task | Repositories | Status | Done when |
|---|---|---|---|---|
| W8.1 | One translation system for all apps, with plurals and variables | customer, admin, partner, driver, servicer, ops, website, toolkit | ⏳ To do | "1 spot" and "13 spots" are both right in every language. |
| W8.2 | Customer app fully translated | customer | ⏳ To do | No hard-coded text on any screen. |
| W8.3 | Provider apps fully translated | partner, driver, servicer | ⏳ To do | No hard-coded text on any screen. |
| W8.4 | Admin and internal-ops fully translated | admin, ops | ⏳ To do | Pages, tables, forms and messages, not only the menu. |
| W8.5 | Website and toolkit translated | website, toolkit | ⏳ To do | A language switch and translated page titles and descriptions. |
| W8.6 | Language follows the device, the tenant and the account | customer, partner, driver, servicer, admin | ⏳ To do | First launch uses the phone's language if the tenant offers it; the choice is remembered on the account. |
| W8.7 | Dates, numbers and money in the reader's format | customer, admin, partner, driver, servicer | ⏳ To do | No hand-built date or hard-coded locale. |
| W8.8 | Right-to-left layout | customer, admin, partner, driver, servicer | ⏳ To do | Arabic mirrors layouts, icons and progress direction. |
| W8.9 | Backend text translated: notifications, e-mails, error messages | customer | ⏳ To do | A Portuguese traveller's notifications are in Portuguese. |
| W8.10 | Completeness test | customer | ⏳ To do | The build fails on a missing key in any of the eight languages. |

## W9 — Design system and imagery

**Goal.** One visual language across all eight apps, with real imagery instead of placeholders.

**Finished when.** No hard-coded colour or random stock photo remains, and every app reads as the same product.

**Progress.** 0 of 9 done · 0 in progress · 9 to do · 0 waiting on the owner

| ID | Task | Repositories | Status | Done when |
|---|---|---|---|---|
| W9.1 | Complete token set: danger, warning, scrim, focus; no literals | customer, partner, driver, servicer, admin | ⏳ To do | A search for a hex colour in screen code finds none. |
| W9.2 | Component library: buttons with every state, inputs, sheets, dialogs, toasts, skeletons | customer | ⏳ To do | Pressed, focused, disabled and loading states exist and are used. |
| W9.3 | Brand assets from the tenant: logo, icon, splash, favicon, fonts | customer, partner, driver, servicer, admin | ⏳ To do | Changing a tenant's logo and font changes every app. |
| W9.4 | Curated image library for kits, tiers, items and spot types | customer | ⏳ To do | A licensed, consistent image set ships with the seed; no random placeholders. |
| W9.5 | Detail cards and sheets: kit contents, item detail, spot preview, brand story | customer | ⏳ To do | Tapping a tier or an item opens a rich card with images, contents and sizes. |
| W9.6 | Illustrations for empty states, onboarding and how-it-works | customer, partner, driver, servicer | ⏳ To do | One illustration style; every empty state has one. |
| W9.7 | Motion: sheets, range selection, progress, press feedback, haptics | customer | ⏳ To do | Interactions feel physical and respect the reduce-motion setting. |
| W9.8 | Dark mode | customer, partner, driver, servicer, admin, ops | ⏳ To do | Every screen is designed for both themes. |
| W9.9 | Admin and web apps on the same components | admin, ops, website, toolkit | ⏳ To do | Tables, forms, dialogs and charts come from one kit. |

## W10 — Admin console and operations

**Goal.** An operator can run a market from the console without touching the database.

**Finished when.** A market created in the console is bookable in the customer app, staffed and stocked.

**Progress.** 0 of 16 done · 0 in progress · 16 to do · 0 waiting on the owner

| ID | Task | Repositories | Status | Done when |
|---|---|---|---|---|
| W10.1 | Works on a phone and a tablet | admin | ⏳ To do | The menu collapses, tables scroll, nothing overlaps at 390pt. |
| W10.2 | Error, loading and not-found pages; visible failures | admin | ⏳ To do | A refused action shows a message and the page survives. |
| W10.3 | Money actions need confirmation and cannot repeat | admin | ⏳ To do | Refund, capture, release and settle ask for amount and reason and disable while pending. |
| W10.4 | Menu matches permissions; every route guarded | admin | ⏳ To do | No role sees a page it cannot use. |
| W10.5 | Search, sort and filter on every table | admin | ⏳ To do | A reservation can be found by customer, status, date or code. |
| W10.6 | Forms that validate | admin | ⏳ To do | Bad coordinates, currencies, colours and amounts are caught before saving; money is typed in units, not cents. |
| W10.7 | Set up supply: spots, stock, kit units, sizes | admin, customer | ⏳ To do | The console creates what travellers book; nodes and spots are one concept. |
| W10.8 | Set up people: providers, hosts, capabilities, home location | admin, customer | ⏳ To do | A real driver, agent, host or inspector can be made operational without seed data. |
| W10.9 | Offers: discount codes, protection plans, add-ons, seasonal packs | admin, customer | ⏳ To do | Each can be created, scheduled and retired from the console. |
| W10.10 | Safety desk: reports, moderation, disputes, protection claims | admin | ⏳ To do | Every report has an owner and an outcome. |
| W10.11 | Staff accounts: invite, roles, disable, end sessions | admin | ⏳ To do | Off-boarding takes one screen. |
| W10.12 | Bulk import of spots and stock | admin, customer, toolkit | ⏳ To do | The toolkit's export file loads in the console. |
| W10.13 | Personal workspace: saved views, column choice, density, theme, language, home widgets | admin, ops | ⏳ To do | Each staff member's console opens the way they left it. |
| W10.14 | Dashboards with real charts and date ranges | admin, ops | ⏳ To do | Bookings, revenue, use of stock, ratings and deposits over time, per market and currency. |
| W10.15 | White-label editor: logos, fonts, full preview of each app | admin | ⏳ To do | An operator rebrands all apps from one page and sees it before saving. |
| W10.16 | Security headers, no open image proxy, no silent localhost | admin | ⏳ To do | A scan of the deployed console reports no missing header. |

## W11 — Provider apps

**Goal.** Staff, couriers and inspectors can do their whole job in their app, with nothing faked.

**Finished when.** A booking is fulfilled, delivered, returned and inspected using only the apps.

**Progress.** 0 of 8 done · 0 in progress · 8 to do · 0 waiting on the owner

| ID | Task | Repositories | Status | Done when |
|---|---|---|---|---|
| W11.1 | Queues show the right work, nearest first, with the return side | partner, driver, customer | ⏳ To do | A started return can be found again; "nearest" is true. |
| W11.2 | Driver: where to collect, where to drop, accepted state | driver, customer | ⏳ To do | Each leg shows origin and destination and cannot be completed unaccepted. |
| W11.3 | Partner earnings from the real ledger | partner, customer | ⏳ To do | The total equals the partner's payout rows. |
| W11.4 | Station: right location, inspection for the right role, visible mismatches | partner, customer | ⏳ To do | Nothing on the screen ends in "forbidden". |
| W11.5 | Profile changes that save | partner, customer | ⏳ To do | Capabilities need approval and never erase the home location. |
| W11.6 | Confirmation on irreversible steps; visible failures; no double taps | partner, driver, servicer | ⏳ To do | Complete, fail and pay-out actions confirm, show progress and report errors. |
| W11.7 | Chat safety and custody history in the provider apps | partner, driver, servicer | ⏳ To do | Staff can report and block, and see a kit's custody trail. |
| W11.8 | Partner payout account onboarding | partner, driver, servicer | ⏳ To do | A provider connects a bank account from the app. |

## W12 — Brand partnerships

**Goal.** Brands earn their place in the kits. Admission is curated; inside the approved set, brands compete for slots on quality as well as money.

**Finished when.** A brand applies, is approved, wins a slot for a season, and sees what it got for it.

**Progress.** 0 of 9 done · 0 in progress · 9 to do · 0 waiting on the owner

| ID | Task | Repositories | Status | Done when |
|---|---|---|---|---|
| W12.1 | Partnership model written down | customer | ⏳ To do | docs/BRAND-PARTNERSHIPS.md explains admission, slots, scoring, contracts and why it is not an open auction. |
| W12.2 | Brand application and vetting | customer, admin | ⏳ To do | A brand applies with products and terms; staff review, pilot, approve or decline, with reasons. |
| W12.3 | Placement slots by tier, category, market and season | customer, admin | ⏳ To do | Each slot states what it is, what it reaches and its minimum terms. |
| W12.4 | Proposals and a quality-weighted award | customer, admin | ⏳ To do | Approved brands propose for a slot; the award weighs traveller ratings, return condition and supply reliability alongside the offer. |
| W12.5 | Contracts and stock commitments | customer, admin | ⏳ To do | An award becomes a dated agreement with quantities, and the catalogue fills the slot with that brand. |
| W12.6 | Brand portal | admin | ⏳ To do | A brand manages products, proposals and stock, and sees only its own data. |
| W12.7 | What the brand got: reach, use, keep-rate, ratings, cost per kit | customer, admin | ⏳ To do | A report per slot and season that the brand can export. |
| W12.8 | Billing and settlement for placements | customer, admin | ⏳ To do | Placement fees and revenue shares are invoiced and reconciled. |
| W12.9 | Brand moments in the customer app | customer | ⏳ To do | A kit shows who supplied each piece, with a brand card and an offer to keep or buy. |

## W13 — Distribution partners

**Goal.** Travellers reach a kit through the party they already trust at that moment: the airline that lost the bag, the insurer handling the claim, the hotel desk.

**Finished when.** A partner issues a voucher, the traveller redeems it for a kit, and the partner is billed.

**Progress.** 0 of 8 done · 0 in progress · 8 to do · 0 waiting on the owner

| ID | Task | Repositories | Status | Done when |
|---|---|---|---|---|
| W13.1 | Partner model written down | customer | ⏳ To do | docs/DISTRIBUTION-PARTNERS.md covers airlines, insurers and hotels: who pays, what the traveller sees, how it settles. |
| W13.2 | Partner accounts and programmes | customer, admin | ⏳ To do | A partner has programmes that define which kit, how many days, and whether the deposit is waived. |
| W13.3 | Vouchers: single-use, time-limited, tied to a reference | customer | ⏳ To do | A voucher cannot be guessed, reused or redeemed outside its programme. |
| W13.4 | Redemption in the booking flow | customer | ⏳ To do | A traveller with a voucher books without paying for what the partner covers. |
| W13.5 | Partner interface: issue, look up, cancel | customer | ⏳ To do | A partner's system issues vouchers through an authenticated interface, with a link the traveller can open. |
| W13.6 | Partner console | admin | ⏳ To do | A partner sees vouchers issued, redeemed and their cost. |
| W13.7 | Partner billing | customer, admin | ⏳ To do | Redeemed vouchers roll up into a statement per period. |
| W13.8 | Front-desk mode for hotels | partner, customer | ⏳ To do | A hotel desk hands a kit to a guest without the guest needing the app. |

## W14 — Website, toolkit and internal-ops

**Goal.** The three web surfaces are honest, useful and consistent with the product.

**Finished when.** Each does what its own README says.

**Progress.** 0 of 8 done · 0 in progress · 8 to do · 0 waiting on the owner

| ID | Task | Repositories | Status | Done when |
|---|---|---|---|---|
| W14.1 | Website funnel that goes somewhere | website | ⏳ To do | Search leads to booking; no link points to "#"; Terms and Privacy exist. |
| W14.2 | Website proof is real or clearly a sample | website | ⏳ To do | No invented statistic, press mention or review is shown as fact. |
| W14.3 | Website findable and accessible | website | ⏳ To do | Pre-rendered pages, share images, sitemap, mobile menu, labelled inputs. |
| W14.4 | Rebranding the website is one file | website | ⏳ To do | No brand text or colour outside the brand configuration. |
| W14.5 | Revenue estimator uses the real fee engine | toolkit, customer | ⏳ To do | Its numbers equal the backend's for the same inputs, and every cost is shown. |
| W14.6 | Theme studio and data importer produce what the console accepts | toolkit, admin | ⏳ To do | An exported theme and an exported spot list both load in the console. |
| W14.7 | Internal-ops numbers that agree | ops, customer | ⏳ To do | Take rate, incidents and ratings come from the ledger and match the admin console. |
| W14.8 | Release console reads real versions | ops | ⏳ To do | It never proposes a version lower than the one published. |

## W15 — Editions and distribution

**Goal.** The Rebound edition, the source bundle and the public demo are generated, current and clean.

**Finished when.** Rebound and Travel Rescue differ only by their brand pack, and nothing public reveals what it should not.

**Progress.** 0 of 8 done · 0 in progress · 5 to do · 3 waiting on the owner

| ID | Task | Repositories | Status | Done when |
|---|---|---|---|---|
| W15.1 | Rebound edition regenerated in parity | rebound, customer | ⏳ To do | A comparison script reports no code difference outside the brand pack. |
| W15.2 | Rebound brand pack: catalogue, pricing, imagery, legal, pitch | rebound | ⏳ To do | Everything specific to Rebound lives in its brand pack and nowhere else. |
| W15.3 | Source bundle regenerated by script | hub | ⏳ To do | Its manifest matches its contents and the live repositories. |
| W15.4 | Public demo rebuilt from current source with a clean bundle | demo, customer | ⏳ To do | No old brand name, backend function name, internal id or third-party request the README does not mention. |
| W15.5 | Public demo history cleaned | demo | ⛔ Waiting on the owner | No personal e-mail address or old brand in any reachable commit. _Needs a one-time bypass of the pull-request rule, since history can only be replaced by a forced push._ |
| W15.6 | Production deployment and runbook | customer | ⛔ Waiting on the owner | A production backend with backups, monitoring and a tested restore. _Needs a production Convex project._ |
| W15.7 | Legal pages reviewed | customer, rebound | ⛔ Waiting on the owner | Terms, Privacy, Kit Protection and Rescue Guarantee are signed off. _Needs a lawyer._ |
| W15.8 | Screenshots, walkthroughs and READMEs refreshed for every app | customer, admin, partner, driver, servicer, ops, website, toolkit, hub, rebound | ⏳ To do | Every image and claim reflects the shipped product. |

## Repositories

- **customer** — travel-rescue-customer — customer app, backend, shared packages
- **admin** — travel-rescue-admin — admin and merchant console
- **partner** — travel-rescue-partner — spot staff and agents
- **driver** — travel-rescue-driver — couriers
- **servicer** — travel-rescue-servicer — kit inspectors
- **ops** — travel-rescue-internal-ops — the platform team's console
- **website** — travel-rescue-website — marketing site
- **toolkit** — travel-rescue-operator-toolkit — tools for business clients
- **hub** — travel-rescue-ecosystem — source bundle and gallery
- **demo** — travel-rescue-public-demo — public demo
- **rebound** — rebound-ecosystem-bundle — the branded edition
