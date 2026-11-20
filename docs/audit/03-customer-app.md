> Detailed reviewer report, part of the **November 2026 audit** — see [`../AUDIT-2026-11.md`](../AUDIT-2026-11.md) for the summary and the plan.
> Paths are relative to the folder that holds all the repos. Findings marked as fixed in the summary are kept here unedited as the record of what was found.

# Travel Rescue customer app: release-readiness review

The app is a clean, consistent proof of concept, but it is not close to a real release. The booking funnel has deterministic defects, identity and payment are simulated, and no native capability is wired. Nothing was edited, built or run.

**Evidence tags**
- **C**: confirmed by reading the code.
- **V**: also verified. This means a pure-logic replica run in my scratchpad, library source read in `node_modules`, or the repo's own screenshots under `travel-rescue-customer/docs/screenshots/`.
- **I**: inferred, not confirmed.

**Path prefixes**
- `$APP` = `travel-rescue-customer/apps/customer`
- `$BE` = `travel-rescue-customer/packages/backend/convex`
- `$PKG` = `travel-rescue-customer/packages`

## 1. Screen-by-screen

| Route (`$APP/app/…`) | What it does | Spec coverage | Most important problems |
|---|---|---|---|
| `index.tsx` | Redirects to onboarding or home from a stored flag | complete on web | Flag is not persisted on native; no hydration gate for async storage |
| `onboarding.tsx` | Backend-driven carousel; text splash while loading | partial (PRD 8.2); push opt-in screen missing | Stuck on splash when offline (27-38); swipe does not update dots or CTA on web (63); hard-coded English, stock imagery |
| `signin.tsx` | Demo login, email login, OAuth buttons | simulated (7.1) | No proof of identity, no sign-up; OAuth buttons call demo login; admin-facing copy shown to customers |
| `home.tsx` | Map, sheet with spot carousel, how-it-works | partial / simulated (8.3, 8.4) | Search pill cycles cities (71); locate button does nothing (114); sheet toggles instead of dragging; distances measured from city centre |
| `spot/[id].tsx` | Photo, status row, inclusions, reviews, reserve | partial (8.6) | No address, hours, gallery, histogram or favourite; crashes on a bad id; blank loading screen with no back |
| `book.tsx` | Dates, tier, review; creates reservation | partial, payment simulated (3 of 8 steps in 8.5) | Range selection broken; false "Reserved!"; double-submit; no sizes, auth gate, payment or QR confirmation |
| `kit.tsx` | Rent/keep configurator with live quote | simulated (not in PRD §8) | Reserve only navigates to Bookings (163); EUR hard-coded (59); size and mode unused |
| `delivery.tsx` | Promo and CTA into the funnel | simulated (8.7) | No address input; region never sent, so it books in the first region |
| `bookings.tsx` | Flat reservation list with track, rate, cancel | partial (8.8) | No tabs, QR, directions or return; newer statuses unlabelled and actionless; "Loading…" forever on a dead session |
| `track/[id].tsx` | Status, map, journey, tip, timeline, chat | partial (8.9, 8.10) | No ETA, QR, directions or return; failed chat sends lose the message; Block and Report are tiny and unconfirmed |
| `rate/[id].tsx` | Per-party stars and note | partial (7.6) | Duplicate submissions; defaults to 5 stars; blank screen when the session is dead |
| `profile.tsx` | Identity, wallet, referral, data export/delete | partial (8.11) | Signed-out view shows the demo user; Terms and Privacy rows do nothing; demo visitor can delete the shared account |
| `settings.tsx` | Maps provider, language, tours | partial | Maps provider is consumed nowhere; ignores tenant locales; no RTL switch |
| `tours.tsx` | Tour list and step-through dialog | simulated | Not anchored to UI; crashes on a zero-step tour (94-95); no empty state |
| `notifications.tsx` | Inbox with mark-read | partial (7.4) | No push; tapping does not navigate; nothing rendered while loading |
| `_layout.tsx`, `+html.tsx` | Providers and stack; web shell | n/a | No error boundary; light status bar on white screens (19); `+html.tsx` unused under `output: "single"` |

## 2. Findings, most severe first

### Critical

1. **Booking shows "Reserved!" even when the mutation fails** (C)
   - Where: `$APP/app/book.tsx:193-212`.
   - User: sold-out stock (`$BE/lib/inventory.ts:28-30`), network errors and validation errors all end in the success overlay with nothing booked.
   - Fix: show success only on resolve, map error codes to messages, and navigate to the returned `reservationId`.

2. **Double-tap on Reserve creates duplicate reservations and charges** (C)
   - Where: `$APP/app/book.tsx:186-213, 398-403`. The server key is random per call (`$BE/reservations.ts:265`).
   - The same pattern exists for ratings (`$APP/app/rate/[id].tsx:54-67`; no dedupe at `$BE/reviews.ts:147-165`), cancel (`bookings.tsx:117`) and export/delete (`profile.tsx:201, 213`).
   - Fix: in-flight state with a disabled, loading button, plus a client idempotency key the server dedupes on.

3. **Identity is asserted by the client; signed-out visitors act as one shared demo account** (C)
   - Where: `$APP/lib/session.ts:11-17`. Every call passes a `userId`: `book.tsx:195`, `bookings.tsx:50, 56`, `track/[id].tsx:171, 176, 186`, `rate/[id].tsx:59`, `notifications.tsx:33, 44`, `profile.tsx:63`.
   - The server trusts it (`$BE/reservations.ts:170, 368, 548, 624`; `$BE/chat.ts:19-21`).
   - With no demo user seeded, `getDemoCustomer` returns the first real customer (`$BE/users.ts:59-61`).
   - Fix: Convex Auth with `ctx.auth`, drop `userId` arguments, remove the demo fallback from production builds.

4. **Sign-in proves nothing and there is no sign-up** (C)
   - Typing an existing email issues a session (`$APP/app/signin.tsx:49-62`; `$BE/auth.ts:110-124`).
   - A configured OAuth button calls the demo login (`signin.tsx:95`).
   - A backend failure still marks the user signed in with no token (`signin.tsx:42-45`).
   - Every email error reads "No account for that email" (`signin.tsx:57-59`).
   - Tokens come from `Math.random` (`$BE/auth.ts:39-42`).
   - Fix: OTP or magic link, real OAuth including Apple, registration, CSPRNG tokens.

5. **Payment is simulated and there is no confirmation or QR** (C)
   - The CTA has a lock icon and "Total due now" (`$APP/app/book.tsx:392-403`); the overlay shows developer copy (435).
   - The server marks the reservation confirmed and paid in one step (`$BE/reservations.ts:296-337`).
   - The QR appears only as an icon (`bookings.tsx:86`).
   - Fix: hosted checkout or payment sheet with a pending state and webhook, then a confirmation screen with QR and directions.

6. **Calendar cannot select a range** (V)
   - Where: `$APP/app/book.tsx:50-55`. `startAt && endAt` is always true, so every tap collapses to one day.
   - The replica confirmed that tapping the 20th then the 24th yields 24 to 24.
   - Only the default 2-day window or 1-day bookings are possible.
   - Fix: track a selection phase; extend when start equals end and the tap is later.

### High

7. **Header overflows on phones; the Profile tab is pushed off-screen** (V)
   - Where: `$APP/components/AppHeader.tsx:48-72, 74-118`. Brand is about 165pt, icons 234pt, padding 32pt: about 431pt against a 390pt screen.
   - Visible in `02-home.png`, `07-bookings.png`, `08-profile.png`.
   - Fix: shrink or truncate the wordmark, move the bell, use four equal tab slots.

8. **Expired or invalid token leaves a zombie session** (C)
   - `useMe` returns null for both loading and invalid (`session.ts:15`); nothing clears the token.
   - User: Bookings shows "Loading…" forever (`bookings.tsx:50, 70-71`), Rate is blank (`rate/[id].tsx:39-42, 69-71`), Reserve silently does nothing (`book.tsx:191`), Profile shows "Signed in" beside "Sign in to sync" (`profile.tsx:159-178`).
   - Fix: three-state identity (loading, signed out, user); on null with a token, sign out and route to sign-in.

9. **No error boundary; any thrown query crashes the app** (V)
   - Bad or stale ids reach queries unvalidated (`spot/[id].tsx:24`, `track/[id].tsx:159-161`, `rate/[id].tsx:39-42`, `book.tsx:127-139, 165-180`).
   - The server throws on missing records (`$BE/spots.ts:158`, `$BE/reservations.ts:551`).
   - expo-router 4.0.22 wraps a route only if it exports `ErrorBoundary` (`node_modules/expo-router/build/useScreens.js:66-74`); none does.
   - Fix: root and per-route boundaries, not-found states, param validation.

10. **Booking window is device-local midnight to midnight; times are decorative** (V)
    - Where: `$APP/app/book.tsx:16-20, 136-137, 236-237`; days are `ceil(ms/24h)` (`$BE/lib/money.ts:46-49`).
    - In Europe/Lisbon the default window across 25 Oct 2026 is 49h and bills 3 days, not 2.
    - "Today" starts in the past (`book.tsx:51`), so an immediate cancel is charged a day (`$BE/lib/money.ts:57-61`).
    - Dates render in whatever zone the device is in later (`bookings.tsx:37-43`).
    - Fix: send calendar dates plus the region's IANA zone and real times; compute days by date on the server.

11. **Delivery has no address and books in the wrong region** (C)
    - `delivery.tsx:24-27` sets a region that `book.tsx:194-208` never sends; there is no address UI.
    - The server assigns the first active region (`$BE/reservations.ts:208-216`), while the quote uses the tenant currency (`:69`).
    - The driver list is not region-filtered and its ETA is derived from rating (`$BE/driver.ts:176-205`).
    - Fix: Places address step, send region and address, block submit without them.

12. **Reload or deep link to `/book` drops the spot yet still books** (C)
    - The draft is excluded from persistence (`$APP/store/appStore.ts:80-87`); `book.tsx:139, 186-208` proceeds as a pickup with no spot.
    - Step state is not in history, so browser or hardware back exits the whole funnel (`book.tsx:135, 214`).
    - Fix: persist the draft, require a spot or address, put the step in the route.

13. **No size selection; the review step omits what, where and when** (C)
    - Tier cards show name, summary and price only (`book.tsx:242-275`); the server stores `variationSelections: []` (`$BE/reservations.ts:314`).
    - The review step never shows the spot, dates or tier (`book.tsx:277-388`).
    - Wallet credit can never apply because `applyCredit` is never sent (`book.tsx:167-178, 194-208`).
    - Fix: sizes step, summary card, credit toggle.

14. **Bookings does not handle five statuses** (C)
    - `assigned_kit`, `staged`, `dispensed`, `returned_sealed` and `qc` have no label and mostly no action (`bookings.tsx:14-29, 85, 107-126`).
    - The seed puts `staged` and `returned_sealed` on the demo customer (`$BE/seed.ts:874, 919`), so raw status strings show in the demo.
    - Fix: one shared status map covering all 15 states, an action per state, Upcoming/Active/Past tabs.

15. **The customer cannot return a kit or get directions** (C)
    - Nothing calls `openByCustomer`, `startReturn` or `submitReturn` (`$BE/fulfilment.ts:225-277`).
    - There is no `Linking` use anywhere; `mapsProvider` is only displayed (`profile.tsx:227`).
    - Fix: booking detail screen with QR, directions deep link, and a return flow with photos.

16. **"Nearby" is simulated** (C)
    - No origin is sent (`home.tsx:34`), so walk time and sort are from the region centre (`$BE/spots.ts:78`).
    - It is shown as "min walk" (`spot/[id].tsx:62`, `SpotCard.tsx:75`).
    - Fix: location permission flow, pass origin, hide walk time when unknown.

17. **Async handlers without catch fail silently** (C)
    - Cancel (`bookings.tsx:53-60`), delete account (`profile.tsx:100-110`), submit rating (`rate/[id].tsx:54-67`), report and block (`track/[id].tsx:169-178`), mark read (`notifications.tsx:44, 58`).
    - Chat send clears the input before the server answers (`track/[id].tsx:186`), so a rejected message vanishes.
    - Fix: one mutation helper with busy, error and toast handling.

18. **Any demo visitor can permanently wipe the shared demo account** (C)
    - "Delete my account" is shown for demo sessions (`profile.tsx:194-218`) and the server anonymises the seeded user (`$BE/privacy.ts:75-135`).
    - Fix: hide it for `isDemo` and refuse on the server.

19. **Nothing persists on native; the token sits in localStorage on web** (C for code, I for native runtime)
    - `window.localStorage` is absent on native, so the store falls back to memory (`appStore.ts:46-53, 75-79`): onboarding and sign-in repeat every cold start.
    - Fix: secure storage for the token, async storage for preferences, a hydration gate in `index.tsx`.

20. **First launch offline is an infinite splash** (C)
    - Where: `onboarding.tsx:27-38`. The default backend URL is `http://127.0.0.1:3210` (`$APP/lib/convex.ts:8`).
    - Fix: fail fast on missing config, bundled fallback slides, timeout with retry, offline banner.

21. **No accessibility annotations anywhere** (V)
    - Zero matches for `accessibilityLabel`, `accessibilityRole`, `accessibilityState` or `aria-` in the app.
    - Icon-only nav, back, close, send, stepper and star controls are unlabelled (`AppHeader.tsx:75-117`, `ui.tsx:164-198`).
    - Overlays are plain views with no focus trap (`book.tsx:406-447`, `tours.tsx:66-110`, `rate/[id].tsx:188-220`).
    - Fix: put role, label and state into the primitives; use a real modal.

22. **Translation is mostly unwired and RTL is never applied** (V)
    - 31 of 96 keys are used, in 6 files; 9 of 14 screens have no translation calls.
    - `rtl` is computed and never read (`$APP/lib/i18n.ts:11`).
    - `19-home-ar.png` shows a left-to-right layout with mixed Arabic and English.
    - Fix: details in section 6.

23. **Build-your-kit "Reserve" creates nothing** (C)
    - Where: `kit.tsx:163`. It shows "Reserve · €0.00" while loading (152-163).
    - Fix: wire it into the funnel or hide it.

### Medium

24. **Quote disappears and "That code isn't valid" flashes on every keystroke** (C). `book.tsx:165-180, 379-397`. Fix: debounce, keep the previous quote while loading, validate on blur.

25. **Wrong currency and misleading price lines** (C). Tier cards use `quote?.currency ?? "EUR"` before a tier is chosen (`book.tsx:181, 266-268`); the wallet is always EUR (`profile.tsx:187`); the rental line ignores quantity (`book.tsx:500`). Fix: take currency from the region; show days × quantity.

26. **Cancel confirmation misstates the outcome** (C). It says only that the deposit is released (`bookings.tsx:115`); the server keeps the charge for elapsed days and returns a settlement that is discarded (`$BE/reservations.ts:473-482`). Fix: show the refund breakdown before and after.

27. **Onboarding swipe does not update the index on web** (V). `onboarding.tsx:63`; react-native-web 0.19.13 never dispatches `onMomentumScrollEnd`. Fix: derive the index from `onScroll`.

28. **Web map issues** (C, crash path I)
    - Markers rebuild on every render (`home.tsx:57`, `$APP/components/Map/MapView.web.tsx:89-92`).
    - Polls forever if the CDN is blocked (51).
    - Timers survive unmount and call into a removed map (68-69), probably throwing inside Leaflet.
    - Uses public OpenStreetMap tiles (60) with attribution dimmed to 9px at 50% opacity (`$APP/lib/webBootstrap.ts:41`).
    - No clustering.

29. **No keyboard handling and fixed bottom insets** (C, native effect I). No `KeyboardAvoidingView` anywhere; inputs at `track/[id].tsx:270`, `rate/[id].tsx:160-175`, `book.tsx:360-376`, `signin.tsx:105-113`. Sticky footer uses a fixed 28pt (`ui.tsx:321`); kit header a fixed 56pt (`kit.tsx:63`).

30. **Navigation model** (C)
    - Tabs use `router.replace` in a stack (`AppHeader.tsx:104`), so screens remount and browser back leaves the app.
    - `router.back()` with no history is a dead end (`$APP/components/PageHeader.tsx:34`, `spot/[id].tsx:50`, `kit.tsx:64`).
    - Loading states have no header (`spot/[id].tsx:27-29`, `track/[id].tsx:180`).
    - Fix: a tabs navigator with the custom bar, and a back fallback to home.

31. **Chat and tip controls** (C). "Report" and "Block" are 16pt links with no confirmation (`track/[id].tsx:252-257`); blocked state is local only (166-167); one tap on a tip preset charges, and repeat taps accumulate (112-123; `$BE/reservations.ts:534`).

32. **Theme is bypassed** (V)
    - 58 hard-coded colour literals; `#9A2C2C` appears 12 times with no danger token; three different reds.
    - Pills, badges and inputs set no font, so they render in the system face (`ui.tsx:256`, `AppHeader.tsx:95, 191`, `signin.tsx:112`); visible in `07-bookings.png` and `15-signin.png`.
    - The spacing scale is used 3 times; tenant logos are never rendered.

33. **Profile inconsistencies** (C). Three version strings (`profile.tsx:236`, `settings.tsx:105`, `$APP/app.json:6`); language row shows the server user's locale code (222); "Exported: Couldn't export right now." (94, 202); email wraps mid-word (160).

34. **Open/Closed can be stale and in the wrong zone** (C). Computed in a cached query from UTC wall-clock (`$BE/spots.ts:15-25`). Spot detail shows raw "5" and "(3120)" wrapping onto its own line (`spot/[id].tsx:56-69`, `03-spot-detail.png`).

35. **Performance** (C, bundle weight I)
    - `getDemoCustomer` is always subscribed and scans all tenant users (`session.ts:14`).
    - `availableForHire` scans every reservation (`$BE/driver.ts:188`).
    - `regions.list` re-runs on any spot write (`$BE/regions.ts:29-35`).
    - Bookings, notifications and chat are unbounded and unvirtualised; the home carousel renders up to 50 image cards (`home.tsx:165`).
    - Whole-store selectors (`book.tsx:126`, `settings.tsx:39`).

36. **Low, batched** (C)
    - Stepper and price-line components are defined inside render (`AppHeader.tsx:171`, `book.tsx:488`).
    - City is selected by array index (`home.tsx:32-33`).
    - Notification icon map does not match backend types (`notifications.tsx:11-18`).
    - Placeholder "TRAVEL10" is a live code (`book.tsx:364`).
    - Unused helpers (`$APP/lib/format.ts:9-22`).
    - README and ROADMAP list QR handover, push, favourites, Waze directions and RTL as shipped; none is in this app's code.

## 3. Session handling

- **Where the token lives:** zustand persist key `rebound-customer` in `window.localStorage` (`appStore.ts:74-87`), holding a 30-day bearer token, the email and a `signedIn` flag. In memory only on native.
- **Sign-in and sign-out:** the mutation returns a token and `useMe` resolves it through `auth.currentUser`. Sign-out deletes the server session then clears locally (`profile.tsx:111-120`); identity then falls back to the demo customer.
- **Invalid or expired token:** `currentUser` returns null and nothing reacts (finding 8).
- **Sensitive data in plain storage:** token and email, readable by any script on the origin. The page loads Leaflet from unpkg without integrity (`webBootstrap.ts:30-35`) and injects the tenant-supplied tint into marker HTML (`MapView.web.tsx:16-29, 103`).

## 4. Web-only code and native behaviour

I found no unguarded DOM access that would crash at import or render; every case is a silent no-op or misbehaviour.

| Location | Web-only construct | On native |
|---|---|---|
| `$APP/store/appStore.ts:75-79` | `window.localStorage` | Memory fallback; nothing persists |
| `$APP/components/Map/MapView.web.tsx:1-114` | `window.L`, `<div>`, HTML markers | Resolves to `MapView.tsx:20-22`, a blank lavender view |
| `$APP/lib/webBootstrap.ts:8-45` | `document.createElement`, CSS, CDN font | No-op; brand font never loads |
| `$APP/app/+html.tsx:1-49` | HTML shell | Ignored (also ignored on web under `output: "single"`) |
| `$APP/app/profile.tsx:50-69` | File input and upload | Avatar press does nothing |
| `$APP/app/profile.tsx:83-92` | `Blob`, object URL, download link | Shows "Exported" with no file |
| `$APP/components/ReferralCard.tsx:22-33` | `navigator.clipboard` | Copy does nothing; code text not selectable |
| `ui.tsx:211-215`, `home.tsx:80-84`, `SpotCard.tsx:114-119` | `shadow*` styles | Android gets default elevation; shadow plus `overflow: hidden` is clipped on iOS (I) |
| `$APP/app/_layout.tsx:19, 24` | Light status bar; fade for all transitions | White-on-white status bar on most screens (I) |
| `book.tsx:406-447`, `tours.tsx:66-110`, `rate/[id].tsx:188-220` | Overlays as absolute views | Android back is not intercepted (I) |
| `$APP/app.json:5`; `PageHeader.tsx:34`, `spot/[id].tsx:50`, `kit.tsx:64`, `book.tsx:214` | Scheme `rebound`; `router.back()` | Deep-linked screens dead-end on back |
| `$APP/lib/convex.ts:8` | Localhost default | Unreachable and cleartext on a device |

In the other direction, `hitSlop` is ignored by react-native-web's `Pressable` (V), so targets at `onboarding.tsx:51`, `signin.tsx:67`, `book.tsx:60, 64`, `tours.tsx:97`, `rate/[id].tsx:151` and `SpotCard.tsx:85` are small on web.

## 5. Native-release gap list

- **Maps:** native placeholder only; no maps package; `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` is unused; no clustering or Places search.
- **Location:** no location package, no permission strings, locate button is a no-op.
- **Push:** no notifications package, no opt-in screen, no backend mutation writes `pushTokens`; `notify()` only inserts in-app rows (`$BE/lib/notify.ts`).
- **Secure storage:** none.
- **Payment:** no SDK, no browser hand-off, no return-URL handling.
- **QR:** no QR or SVG library; the `qrCode` string is never drawn.
- **Images:** plain `Image`; no caching, placeholders or picker. The return flow requires two photos. All seed imagery is picsum stock.
- **Offline:** no connectivity detection, banner, retry or timeout.
- **Fonts:** Hanken Grotesk loads only through web CSS; `expo-font` is installed and unused.
- **Auth:** no auth-session, Apple sign-in or web-browser packages.
- **App config:** `app.json` lacks bundle identifier, Android package, icon, adaptive icon, splash, permissions, associated domains, runtime version and build numbers. Slug and scheme still say `rebound`. Version is 0.3.0 against 0.61.0 at the root. There is no `eas.json` and no `assets/` directory.
- **Stability and insight:** no error boundary, no crash reporting (`SENTRY_DSN` is a placeholder only), no analytics calls.
- **Interaction:** no gesture or animation libraries, so no draggable sheet; no haptics; no keyboard avoidance.
- **Engineering:** no lint config, no CI, no unit or native tests.
- **Store review risks:** demo login, "Set up in Admin" copy, dead Terms and Privacy links.

## 6. Reference data

**Touch targets under 44pt (C)**
- Header nav and bell, 42pt: `AppHeader.tsx:77, 105-107`
- Calendar chevrons, 36pt: `book.tsx:60, 64`
- "Skip", about 22pt: `onboarding.tsx:51`, `signin.tsx:67`
- Spot preview close, 30pt: `SpotCard.tsx:85`
- Kit chips, about 40pt: `kit.tsx:27`; city chips, about 38pt: `ChoiceSection.tsx:167-172`
- "Cancel booking", about 30pt: `bookings.tsx:122`
- "Sign out", about 22pt: `profile.tsx:174`; "Delete my account", about 34pt: `profile.tsx:204`
- "Mark all read", about 22pt: `notifications.tsx:44`
- Chat "Report" and "Block", about 16pt: `track/[id].tsx:252, 257`
- Sheet handle, 25pt: `home.tsx:138`

**Contrast (computed from tokens)**

| Pair | Ratio | Where |
|---|---|---|
| Secondary text on lavender | 4.17 | `home.tsx:186-201`, unread notifications, referral card |
| "Open" green on white | 4.32 | `SpotCard.tsx:30-32` |
| Green status pill | 4.36 | `bookings.tsx:32` |
| White on badge red, 10px | 3.27 | `AppHeader.tsx:90-95` |
| Amber stars on white | 2.05 | `rate/[id].tsx:151-157` (the only selected-state cue) |
| Muted grey on white | 1.09 | Inactive progress segments (`AppHeader.tsx:150`), dots, button and chip borders |
| Calendar range band on its panel | about 1.08 | `book.tsx:58, 94` |

Passing: white on indigo 6.29, white on CTA 5.37, lavender on indigo 5.32, secondary on white 4.93.

**Translation facts (V)**
- 16 locales; Arabic is the only RTL one and Hebrew is not shipped (`$PKG/i18n/src/index.ts:15-32`).
- English has 96 keys; every other locale lacks the same 19 referral, add-on and tip keys and falls back silently (`index.ts:46`).
- Keys already exist for strings the app hard-codes: skip, continue, open/closed, statuses, reserve, total due.
- No plurals ("1 spots in Lisbon"); the brand name is baked into strings.
- Locale defaults to "en" (`appStore.ts:67`) and is changed only in Settings. There is no device detection, the tenant's `supportedLocales` is ignored, and it is never synced to the server.
- `formatMoney` is never passed a locale (`format.ts:2`); "en" is hard-coded at `book.tsx:41`, `track/[id].tsx:231`, `ui.tsx:279`; dates are hand-built as dd/MM (`home.tsx:20-23`, `bookings.tsx:37-43`).
- i18next, named in the project docs, is not installed.

**Test coverage (C)**
- `smoke.spec.ts`: `/` mounts `#root`, the title matches, the splash tagline or "Skip" is visible, no page errors; `/settings` returns under 400.
- `funnel.spec.ts`: three text-visibility checks on `/home`, `/profile` and `/signin`, all skipped unless a backend answers. No clicks and no booking.
- Untested: the calendar, quote, reserve, double-submit, cancel, chat, rating, sign-in and sign-out, dead sessions, locale and RTL, bad-id deep links, header layout at phone width.
- The e2e README tells you to run a `build` script the package does not have (`$APP/package.json:6-11`).

## 7. Highest-leverage UI refinements

1. Rebuild the header as a tabs navigator with four equal labelled slots and a wordmark that fits at 360pt.
2. Load the brand font on every platform and route all text, including pills and inputs, through one primitive.
3. Replace the toggle sheet with a draggable, snapping sheet, and link marker selection to the list.
4. Give the calendar a continuous range band, a today marker, disabled past days and real time pickers.
5. Add a confirmation and booking-detail screen with QR, address, directions and a per-state action; sort active bookings first.
6. Add danger, scrim and on-colour tokens, and remove the 58 literals.
7. Give buttons a visible pressed state, a correct disabled-secondary style, and spinners on every async action.
8. Add skeletons and lavender empty states instead of blank areas and "€0.00".
9. Give tier cards and spot detail real imagery, contents, sizes, address, hours and a review histogram.
10. Make the sticky footer respect safe area and keyboard; add spacing between the funnel progress bar and scrolled content.

## 8. What is done well

- Small, consistent, strictly typed codebase with an end-to-end typed backend contract.
- Token values match PRD §5, and the runtime theme provider is sound.
- Money stays in integer minor units; prices come only from the server quote; `formatMoney` derives fraction digits rather than assuming 100.
- The map is split by platform with identical props, and all DOM access is guarded.
- No Rules-of-Hooks violations; only four effects in the app.
- Top safe-area insets are handled in all three headers.
- The tip and referral cards already show the right mutation pattern (busy guard, loading, success and error feedback); the others should copy it.
- Report, block, data export and deletion exist early.

## 9. Not covered

- Nothing was run. Native behaviour is inferred from React Native semantics. Bundle weight was not measured. The Leaflet crash path is from memory of its source, which is not installed locally.
- Screenshots were viewed for onboarding, home, spot, booking steps, bookings, profile, track, sign-in and Arabic home. Delivery, tours, settings, rate, notifications and the video were not viewed, and some screenshots predate the current code.
- Backend review was limited to functions this app calls. `seed.ts` was read in part, so the zero-step tour crash is a code-path inference.
- PRD sections outside 5, 7 and 8 were only skimmed; `docs/*.md`, the changelog and the capture scripts were not read.
