> Detailed reviewer report, part of the **November 2026 audit** — see [`../AUDIT-2026-11.md`](../AUDIT-2026-11.md) for the summary and the plan.
> Paths are relative to the folder that holds all the repos. Findings marked as fixed in the summary are kept here unedited as the record of what was found.

# Review of the Travel Rescue partner, driver and servicer apps against the current backend

Nothing was executed (no typecheck, tests, build or device run). **[C]** means confirmed by reading code or the repos' own screenshots; **[I]** means inferred.

Path prefixes:
- `P` = `travel-rescue-partner`
- `D` = `travel-rescue-driver`
- `S` = `travel-rescue-servicer`
- `B` = `travel-rescue-customer/packages/backend/convex`
- `C` = `travel-rescue-customer/apps/customer`
- `*` = the same file in all three apps

## 1. Contract integrity

- **Mechanism [C]:** all three apps use `export const api: any = anyApi` (`*/lib/api.ts:4`). There are no generated types, the `@rebound/api` package does not exist (no `packages/api`), and args and results are `any`, so `tsc` catches nothing. The customer app imports the real generated types (`C/lib/api.ts:7`).
- **State today [C]:** 45 distinct backend functions are referenced and all exist and are public. Argument shapes match the validators at every call site.
- **Hard mismatches:** one argument mismatch (data-dependent), one result mismatch, and one permission mismatch covering two functions.
- **Drift has started:** backend commit `d334774` (2026-06-17) changed `B/driver.ts` a day after the driver app's last commit; the new fields are unused.

### Calls shared by all three apps

| Function | Call site | Sent → read | Backend | Verdict |
|---|---|---|---|---|
| `auth.currentUser` | `*/lib/session.ts:12` | `{token}` → `_id` | `B/auth.ts:88` | match; `roles`/`permissions` unused |
| `users.getDemoAgent` / `getDemoDriver` / `getDemoServicer` | `*/lib/session.ts:13`, `*/components/Header.tsx`, `P/app/notifications.tsx:33` | `{}` → `_id` | `B/users.ts:66,95,96` | match; wrong function for Header and inbox (#10) |
| `auth.signInDemo` | `*/app/signin.tsx` | `{role}` → `token` | `B/auth.ts:144` | match; accepts any role string |
| `auth.signInStaff` | `*/app/signin.tsx` | `{email}` → `token` | `B/auth.ts:128` | match; no proof of ownership, no role check |
| `auth.signOut` | `*/app/settings.tsx` | `{token}` | `B/auth.ts:162` | match |
| `tenants.getTheme` | `*/lib/theme.tsx:65` | `{}` → `theme.tokens`, `buttonStyle`, `brandName` | `B/tenants.ts:22` | match; fonts, logos, locales, currency ignored |
| `content.onboarding` | `*/app/onboarding.tsx:17` | `{app}` → `_id,title,body,imageUrl` | `B/content.ts:24` | match |
| `notifications.unreadCount` / `listForUser` / `markRead` / `markAllRead` | `*/components/Header.tsx`, `*/app/notifications.tsx:34-36` | `{userId}` or `{notificationId}` → `unread`, `items[]` | `B/notifications.ts:10-70` | match; no auth |
| `payouts.ratePreview` | `*/app/earnings.tsx:23` | `{providerUserId,sampleRentalMinor}` → `rates[]`, `currency` | `B/payouts.ts:122` | match; `deliveryGig` unused |

### Partner (1,980 source lines)

**What it does today:** a web-first Expo app.
- **Onboarding and sign-in:** backend-driven slides, then demo agent, demo host, or unverified email.
- **Queue:** every open reservation in the tenant, sorted by start date.
- **Job:** accept, push status through buttons, mock QR modal, Maps/Waze link, Leaflet map on web, fake location broadcast, chat.
- **Station:** sealed-custody console with a typed seal number.
- **Earnings:** 20% heuristic.
- **Settings:** provider type and capabilities.
- **Walk-in:** host rental for a traveller without a phone.

| Function | Call site | Sent → read | Backend | Verdict |
|---|---|---|---|---|
| `partner.queue` | `P/app/queue.tsx:25` | `{agentId}` or `{}` → status, assignedToMe, names, address, earningsMinor | `B/partner.ts:57` | match; "nearest first" is false (sorted by `startAt`, `:64`) |
| `partner.getJob` | `P/app/job/[id].tsx:30` | `{reservationId}` → status, destination, agentId, qrCode, agentLocation | `B/partner.ts:74` | match |
| `partner.acceptJob` | `:54` | `{actorAgentId,reservationId}` | `B/partner.ts:88` | match; no ownership guard (#8) |
| `partner.advanceStatus` | `:55` | `{actorAgentId,reservationId,to}` | `B/partner.ts:105` | match; app `NEXT_STATES` is a valid subset |
| `partner.broadcastLocation` | `:58` | `{actorAgentId,reservationId,geo,heading}` | `B/partner.ts:138` | match; fake coordinates (#19) |
| `chat.byReservation` / `chat.send` | `:31`, `:66` | `{reservationId}` → `messages[]`; `{actorUserId,reservationId,body}` | `B/chat.ts:19,48` | match; `state` ignored |
| `partner.earnings` | `P/app/earnings.tsx:22` | `{agentId}` → byCurrency, jobsCompleted, takeRatePct | `B/partner.ts:202` | match; not the payout ledger (#13) |
| `partner.myProfile` | `P/app/settings.tsx:42` | `{agentId}` → providerProfile | `B/partner.ts:168` | match |
| `partner.updateProfile` | `P/app/settings.tsx:72` | `{actorAgentId,type,capabilities}` | `B/partner.ts:177` | **MISMATCH** (#7) |
| `fulfilment.nodeContext` / `nodeWork` | `P/app/station.tsx:73-74` | `{agentId}` → node, can, work lists | `B/fulfilment.ts:407,434` | match |
| `nodes.list` | `:75` | `{}` → `canDispense`, `_id` | `B/nodes.ts:97` | match; misused (#22) |
| `fulfilment.dispense` | `:106` | `{actorUserId,reservationId,sealNumberSeen}` | `B/fulfilment.ts:201` | match |
| `fulfilment.receiveAtNode` | `:107` | `+nodeId` | `B/fulfilment.ts:279` | match; returned `integrity` ignored |
| `fulfilment.seal` | `:108` | `{…,sealNumber,manifest:[{name}]}` | `B/fulfilment.ts:138` | match; manifest fabricated, no `photoId` |
| `fulfilment.stage` | `:208` | `{actorUserId,jobId,dispenseNodeId}` | `B/fulfilment.ts:176` | match; wrong node chosen |
| `fulfilment.qcOpen` / `qcComplete` | `:226`, `:240-242` | `{actorUserId,reservationId,qcNodeId}` / `{…,passed}` | `B/fulfilment.ts:296,313` | **MISMATCH** (permission, #15) |
| `host.myHostInfo` | `P/app/walkin.tsx:31` | `{hostId}` → spot, currency, tiers | `B/host.ts:23` | match |
| `host.createWalkInReservation` | `:54` | `{actorHostId,tierId,startAt,endAt,guestName?,guestPhone?}` → code, totals | `B/host.ts:53` | match |

### Driver (1,293 source lines)

**What it does today:** a queue of delivery-mode reservations in five states; a leg screen with a seal checkbox, Maps/Waze link, web map, fake broadcast, accept, complete (writes a payout row) and chat; earnings from the payout ledger.

| Function | Call site | Sent → read | Backend | Verdict |
|---|---|---|---|---|
| `driver.legQueue` | `D/app/queue.tsx:19` | `{driverId}` or `{}` → legType, assignedToMe, address, earningsMinor | `B/driver.ts:73` | match; `earningsBreakdown`, `tipMinor` unused |
| `driver.getLeg` | `D/app/job/[id].tsx:20` | `{reservationId}` → …, `assignedToMe` | `B/driver.ts:96` | **MISMATCH**: always `false` (#16) |
| `driver.acceptLeg` | `:41` | `{actorDriverId,reservationId}` | `B/driver.ts:110` | match |
| `driver.completeLeg` | `:42` | same | `B/driver.ts:127` | match; not idempotent (#3) |
| `driver.earnings` | `D/app/earnings.tsx:22` | `{driverId}` → byCurrency, legsPaid | `B/driver.ts:215` | match; `tipsMinor` unused |
| `partner.broadcastLocation`, `chat.*` | `D/app/job/[id].tsx:43-44` | as partner | — | match |

### Servicer (1,286 source lines)

**What it does today:** a queue of legacy service jobs; a job form (pass checkbox, outcome, notes) that writes a payout row; a QC tab that opens sealed returns and records pass or fail; earnings from the ledger.

| Function | Call site | Sent → read | Backend | Verdict |
|---|---|---|---|---|
| `servicer.queue` | `S/app/queue.tsx:19` | `{servicerId}` or `{}` | `B/servicer.ts:42` | match |
| `servicer.getJob` | `S/app/job/[id].tsx:18` | `{jobId}` → status, qrCode, type, rentalMinor, outcome | `B/servicer.ts:58` | match |
| `servicer.startJob` | `:31` | `{actorServicerId,jobId}` | `B/servicer.ts:67` | match |
| `servicer.completeJob` | `:34` | `+qualityPassed,outcome,notes?` | `B/servicer.ts:79` | match; not idempotent (#4) |
| `servicer.earnings` | `S/app/earnings.tsx:22` | `{servicerId}` | `B/servicer.ts:131` | match |
| `fulfilment.nodeContext` / `nodeWork` / `qcOpen` / `qcComplete` | `S/app/qc.tsx:36-39,99,110-111` | as partner | `B/fulfilment.ts` | match; `notes`/`retire` unused |

### Backend capabilities the apps should use but don't [C]

- **Sign-in and roles:** `auth.providers`; `roles`/`permissions` from `auth.currentUser` (`B/auth.ts:99`).
- **Photo evidence:** `storage.generateUploadUrl` plus the `photoId` args (`B/fulfilment.ts:143,280`).
- **Custody trail:** `fulfilment.custodyTimeline`.
- **Driver pay detail:** `earningsBreakdown`, `tipMinor`, `tipsMinor`, `deliveryGig`.
- **Chat safety:** `chat` `state`, `reports.report`, `safety.block` (the customer app uses both).
- **Tours:** `content.tours` (seeded for all three apps).
- **Tenant settings:** `supportedLocales` and `defaultCurrency` from `tenants.getTheme`.

## 2. Findings, most severe first

**Critical**

1. **RBAC trusts a caller-supplied user id; every query is open** [C].
   - **Where:** `B/lib/adminAuth.ts:13-37`; actor args at `P/app/job/[id].tsx:54-66`, `D/app/job/[id].tsx:41-44`, `S/app/job/[id].tsx:31-34`; open reads at `B/partner.ts:57-86`, `B/chat.ts:19-46`, `B/notifications.ts:10-70`.
   - **Impact:** anyone with the deployment URL can read names, addresses and chat, and act as any staff member.
   - **Fix:** real auth (`ctx.auth`), drop the actor args, add tenant and participant checks.

2. **Sign-in is not authentication; signed-out visitors act as the demo or first real provider** [C].
   - **Where:** `B/auth.ts:144-159` (any role, including admin), `:128-141` (email only), `:39-42` (`Math.random` token); `*/lib/session.ts:13-15`; no route guard in `*/app/_layout.tsx`, only `*/app/index.tsx:7-9`.
   - **Fix:** OTP or magic link, demo sign-in behind a build flag, remove the fallback, add a root auth gate.

3. **Driver: a second tap on "Mark delivered" also completes the return pickup** [C logic; I client replay].
   - **Where:** `D/app/job/[id].tsx:42,107` (no pending state); `B/driver.ts:22-24,133-135` (leg type derived from current status), `:151-160` (unconditional payout).
   - **Impact:** two payouts and the reservation jumps to `return_initiated`.
   - **Fix:** send the expected leg type, require the assigned driver, one payout per role, busy flag and confirm.

4. **Servicer: "Complete & pay out" pays twice on double tap; any servicer can complete any job** [C].
   - **Where:** `S/app/job/[id].tsx:32-36,89`; `B/servicer.ts:87-128`.
   - **Fix:** require `in_progress` and owner, idempotent payout.

5. **Real (non-seed) accounts cannot be made operational** [C].
   - **Where:** `B/admin.ts:977-1013` creates no `providerProfile`; `:925-934` has no `host`; `homeNodeId` is written only in `B/seed.ts:885-903`.
   - **Impact:** a real driver sees zero legs (`B/driver.ts:79-90`); Station and QC say "No node/hub assigned" forever (`P/app/station.tsx:122-127`, `S/app/qc.tsx:60-65`); walk-in says "not a host yet".
   - **Fix:** admin mutations and UI for capabilities, vehicle, home node and spot ownership.

**High**

6. **No compile-time contract** [C].
   - **Where:** `*/lib/api.ts:4`.
   - **Fix:** publish the generated `api.d.ts` and `dataModel` as `@rebound/api`, or import as the customer app does; CI typecheck against backend HEAD; contract tests.

7. **Partner "Save provider profile" fails or corrupts** [C].
   - **Where:** `P/app/settings.tsx:61-75`; `B/partner.ts:159-165` accepts five legacy capabilities only; `:186-197` rebuilds the profile without `homeNodeId`.
   - **Impact:** the seeded agent holds `dispenser`/`receiver` (`B/seed.ts:887-889`), so save is rejected silently. A legacy-only agent saves and loses their node.
   - **Fix:** merge-patch on the server, widen the validator, show errors.

8. **No job ownership** [C].
   - **Where:** `B/partner.ts:88-136`, `B/driver.ts:110-125`, `B/servicer.ts:67-77`; `P/app/job/[id].tsx:114-122`.
   - **Impact:** accept overwrites the previous holder, anyone can advance or complete, and the same delivery sits in both partner and driver queues. Convex serialises the writes, but there is no business guard.
   - **Fix:** `ALREADY_ASSIGNED` plus assignee checks; one owner per leg.

9. **Header nav overflows at phone width** [C for web at 390pt; I for native].
   - **Where:** `*/components/Header.tsx:11-16,25-47`.
   - **Evidence:** `P/docs/screenshots/02-queue.png`, `D/docs/screenshots/02-queue.png`, `S/docs/screenshots/02-queue.png` show the Settings icon off-screen, and these predate the extra Station and QC tabs.
   - **Impact:** Settings and Sign out are unreachable in all three; Earnings too in partner and servicer.
   - **Fix:** bottom tab bar.

10. **Badge (all three) and partner inbox read the demo user** [C].
    - **Where:** `P/components/Header.tsx:23-24`, `D/components/Header.tsx:22-23`, `S/components/Header.tsx:23-24`, `P/app/notifications.tsx:33-34`. Already fixed in `C/components/AppHeader.tsx:32-33`.
    - **Fix:** use `useMe()`.

11. **Expired or invalid token is never handled** [C].
    - **Where:** `*/lib/session.ts:14-15` returns `null` for both loading and invalid; `P/app/station.tsx:111` and `S/app/qc.tsx:49` test `=== undefined`.
    - **Impact:** "Loading…" forever, disabled buttons, unfiltered queue.
    - **Fix:** three-state identity; clear the token and redirect.

12. **Native builds persist nothing** [C code; I behaviour].
    - **Where:** `*/store/appStore.ts:35-37` uses `localStorage` or an in-memory map.
    - **Impact:** onboarding and sign-in on every cold start.
    - **Fix:** SecureStore for the token, AsyncStorage for preferences.

13. **Partner earnings are invented** [C].
    - **Where:** `B/partner.ts:28,202-224` (20% of rental, counts active jobs); settlement never pays `agentId` (`B/payouts.ts:36-56`).
    - **Evidence:** `P/docs/screenshots/04-earnings.png` shows "€29.97 total, 0 jobs completed".
    - **Fix:** read the payouts ledger as driver and servicer do.

14. **Partner return flow dead-ends** [C].
    - **Where:** `B/partner.ts:27` excludes `return_initiated`/`returned` from the queue; `P/lib/format.ts:31-33` and `P/app/job/[id].tsx:117-122` expect to process them.
    - **Impact:** a started return can't be found again. Four taps on the same spot go confirmed → completed with no confirmation.
    - **Fix:** include return states; confirm irreversible steps.

15. **Partner Station QC always returns FORBIDDEN** [C].
    - **Where:** `P/app/station.tsx:216-245`; `B/fulfilment.ts:299,316` need `servicing:manage`; agent, spot_owner and host lack it (`B/lib/rbac.ts:52-65,81-86`). Tests hide this with the owner role (`B/partnerNode.test.ts:31`).
    - **Impact:** raw exception text is shown.
    - **Fix:** gate on permissions, map error codes to copy.

16. **Driver leg never shows as accepted** [C].
    - **Where:** `B/driver.ts:101` omits `driverId`, so `:69` is always false; `D/app/job/[id].tsx:106-107`.
    - **Impact:** "Accept" stays visible; Complete is enabled without accepting.

17. **Driver isn't told where to collect or drop the kit** [C].
    - **Where:** `B/driver.ts:56-57` returns only the customer address, falling back to the region centre; `:20-24` turns every active rental into a pickup leg.
    - **Fix:** origin and destination per leg type; a "return requested" state.

18. **QR and seal verification are mock-ups** [C].
    - **Partner QR:** `P/app/job/[id].tsx:154-166` is an icon plus Confirm, and prints the expected code.
    - **Seal scan:** `P/components/SealScan.tsx:29` pre-fills the seal the server sent (`B/fulfilment.ts:427-428`), so the check at `:212` compares the server's value with itself.
    - **Driver:** the check is a local checkbox (`D/app/job/[id].tsx:71-76`).
    - **Backend:** the `by_qr` indexes are unused.
    - **Fix:** camera scan, stop returning the expected seal, server lookup by code.

19. **Live location is fake and one-shot** [C].
    - **Where:** `P/app/job/[id].tsx:56-59`, `D/app/job/[id].tsx:43` send destination plus a fixed offset.
    - **Fix:** `expo-location` task, permissions, assignee check.

20. **Failures are invisible** [C].
    - **Where:** uncaught mutations at `P/app/job/[id].tsx:54-68`, `D/app/job/[id].tsx:41-44`, `S/app/job/[id].tsx:31-36`, `P/app/settings.tsx:70-75`, `P/app/walkin.tsx:49-66`.
    - **Also:** chat input is cleared before the result; there is no ErrorBoundary; the job loading state is blank with no back button.
    - **Fix:** a shared action wrapper modelled on `P/app/station.tsx:93-100`.

21. **Screens with no production data source; deposit release is copy only** [C].
    - **Seed-only data:** `serviceJobs` (`B/seed.ts:584,646`) and provider notifications (`:673-677`).
    - **No client caller:** `enqueueAssembly`, `openByCustomer`, `startReturn`, `submitReturn`.
    - **Deposit:** `deposit_release` is written only by cancel and admin (`B/reservations.ts:442-454`), despite "Pass · release" at `S/app/qc.tsx:108-110`.

**Medium**

22. **Station logic** [C; the rollback point is I].
    - Stage targets the first dispensing node in the tenant (`P/app/station.tsx:91`).
    - `toReceive` is tenant-wide and persists after receipt; the seeded item errors (`B/fulfilment.ts:474-485`, `B/seed.ts:907-925`).
    - A receive mismatch returns `ok:true` and is ignored (`P/app/station.tsx:107`).
    - A dispense mismatch event is logged then thrown, so it rolls back and nothing is recorded (`B/fulfilment.ts:213-216`).

23. **Not buildable for stores** [C].
    - `*/app.json:1-14` has no bundle id or package, icon, splash, permissions or plugins; there is no `eas.json`.
    - Partner `assets/` is unreferenced.
    - Versions disagree: 0.1.0 in `app.json`, 0.9.2/0.8.2 in `package.json`, "v0.5.0"/"v0.4.0" in the UI (`P/app/settings.tsx:160`, `D/app/settings.tsx:87`, `S/app/settings.tsx:67`).
    - `*/lib/convex.ts:3` falls back to localhost.
    - Expo SDK 52 probably needs an upgrade first [I].

24. **Native gaps, no crashes found** [C code; I behaviour]. Web-only code is guarded or in `.web.tsx`.
    - Map is an empty box on native (`*/components/Map/MapView.tsx:12-14`).
    - The font is never loaded natively.
    - Light status bar on white screens (`*/app/_layout.tsx:18`).
    - No keyboard avoidance; overlays are not Modals.
    - `router.back()` has no fallback.

25. **Offline** [I]. No indicator, no cache, no pending state, so repeat taps replay on reconnect (feeds #3 and #4).

26. **i18n is cosmetic** [C]. 5–7 keys are used per app against roughly 75, 32 and 41 hard-coded strings. The vendored catalogue is stale (provider keys in 4 of 16 locales, 15 upstream). RTL is never applied and money is always formatted as "en".

27. **Accessibility and feedback** [C]. Zero accessibility labels or roles, 42pt icon-only nav, bare-text targets, the `loading` prop is never used, no spinners.

28. **Theme drift** [C]. `*/lib/theme.tsx:19-32` type scale differs from `@rebound/ui` and ignores tenant fonts and logos. There are 31, 20 and 23 colour literals (no danger token); servicer chrome differs.

29. **Scale and tenancy** [C code; I limits]. Full-table scans behind live queues (`B/partner.ts:61`, `B/driver.ts:84`), queues unscoped by region, no pagination, and apps cannot select a tenant.

30. **Irreversible decisions without evidence** [C].
    - One-tap "Fail" sends the reservation to disputed (`S/app/qc.tsx:111`, `P/app/station.tsx:242`).
    - Pass plus "Disposed" is allowed (`S/app/job/[id].tsx:64-85`).
    - "Fee was paid out" is shown even with no payout row.
    - The walk-in pre-quote ignores the spot discount (`P/app/walkin.tsx:139`).

**Low:** "Nearest first" copy; chat shows "No messages yet" while loading; queues are fetched unfiltered while identity loads; walk-in sign-out doesn't revoke the session (`P/app/walkin.tsx:75`); dead code (`StickyFooter`); only partner has the ws/js-yaml/undici pins; no lint or CI. No rule-of-hooks violations found.

## 3. Auth and session summary [C]

- **Sign-in:** a demo button or unverified email creates a `sessions` row with a 30-day life.
- **Token storage:** Zustand `persist`, which is `localStorage` on web and memory on native.
- **Token use:** resolves the user id only; it is never attached to the Convex client.
- **Client checks:** none on role. Station and QC gate on node capabilities; the driver capability gate applies only if the client passes `driverId`.
- **Server checks:** `requireActor(permission)` on mutations against the self-declared actor, and a participant check in `chat.send`. Nothing on queries, notification mutations, assignee or tenant.
- **Expired or invalid token:** not handled; see #11.

## 4. Simulated versus real

| Feature | Verdict |
|---|---|
| QR scan (partner job) | Simulated: icon plus confirm, no camera, server takes no code |
| Seal scan (station) | Typed field pre-filled with the expected value; server compare is real but tautological |
| Driver seal check | Simulated: local checkbox |
| Live location | Simulated coordinates, real write, one-shot |
| Map | Real on web (Leaflet/OSM from CDN); stub on native |
| Navigation hand-off | Real deep link to Google Maps or Waze |
| Push notifications | Not implemented in apps or backend; inbox is real, but provider notifications are seed-only |
| Offline tolerance | None by design |
| Photo evidence | Not implemented; copy only |
| Chat, status changes, sealed dispense/receive, QC, walk-in records | Real mutations |
| Earnings | Partner simulated; driver and servicer are real ledger rows ("paid" is a DB flag) |
| Deposit release on pass | Not implemented |
| Onboarding, theme colours, language switcher | Real; images are placeholders, fonts and logos ignored, 5–7 strings wired |

## 5. Duplication [C, measured]

| App | Byte-identical files | Verbatim in a sibling's same-path file | Verbatim in customer app or `@rebound` packages |
|---|---|---|---|
| Partner | 29% | 58% | 39% |
| Driver | 45% | 91% | 58% |
| Servicer | 38% | 79% | 52% |

- **Identical in all three (490 lines):** `lib/api.ts`, `lib/convex.ts`, `lib/i18n.ts`, `lib/theme.tsx`, `lib/webBootstrap.ts`, `lib/locale/index.ts`, `lib/locale/catalogues.ts`, `app/_layout.tsx`, `app/index.tsx`, `components/ui.tsx`. Partner and driver also share `components/Map/*`.
- **Near-identical (differ by role noun, icon or query):** `lib/session.ts`, `store/appStore.ts`, `components/Header.tsx`, and `app/notifications.tsx`, `onboarding.tsx`, `signin.tsx`, `earnings.tsx`, `settings.tsx`, `queue.tsx`.
- **Forks of the customer app:** `ui.tsx`, `Header` (from `AppHeader`), `MapView.web`, `webBootstrap`; `lib/locale` and `lib/theme` are vendored `@rebound/i18n` and `@rebound/ui`.
- **Role-specific code:** about 820 lines in partner, 120 in driver and 270 in servicer. That is roughly 27% of 4,559; the rest is held two or three times.
- **Drift already costing:** #10, the stale catalogue, partner-only dependency pins.

**Recommendation:** one codebase, in two steps.
1. Make the apps consume `@rebound/api` (typed), `@rebound/ui`, `@rebound/i18n` and a new shared app-kit (auth gate, store, client, nav, primitives, sign-in, onboarding, notifications, earnings, settings, action wrapper). This respects the current multi-repo rule if the packages are published.
2. Merge into a single "Ops" app with role modes driven by `roles`, `permissions` and capabilities. The backend already models multi-role users, the partner Station duplicates servicer QC, and the driver reuses partner endpoints. Keep a driver-only build variant if background-location review is a concern.

A consolidated app would be roughly 2,300–2,500 lines. Moving repos needs the owner's approval, since the repo's `CLAUDE.md` lists the topology as protected.

## 6. Done well

- Server-side reservation and kit state machines, a custody log, and a unit-tested trust-tier rule.
- Validators on every function and a consistent permission catalogue; only identity is missing.
- Minor-unit money with currency-aware formatting.
- Driver and servicer earnings read the ledger.
- Station and QC screens have proper loading, empty and error states.
- Web-only code is guarded.
- Sign-out revokes the session.
- No secrets in the apps.
- The READMEs admit that auth and native builds are pending.

## 7. Gaps

- Nothing was run, so native behaviour, Convex offline replay and read limits, and current store/SDK rules are inferred.
- The automated existence cross-check did not complete; all 45 functions were verified by reading instead.
- Only 6 of the 22 screenshots were viewed and none of the walkthrough videos.
- Not reviewed: lockfiles and advisories, translation quality, and the customer and admin apps beyond the duplication comparison.
