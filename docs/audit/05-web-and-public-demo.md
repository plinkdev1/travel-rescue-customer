> Detailed reviewer report, part of the **November 2026 audit** — see [`../AUDIT-2026-11.md`](../AUDIT-2026-11.md) for the summary and the plan.
> Paths are relative to the folder that holds all the repos. Findings marked as fixed in the summary are kept here unedited as the record of what was found.

# Review: Travel Rescue web surfaces (admin, internal-ops, website, operator-toolkit, public demo)

**Bottom line:** none of the five is ready for production as-is. The blocker is not in the web code but in the contract it relies on: every privileged backend function trusts a caller-supplied `actorUserId`, and sign-in needs no credential. The public repository contains no keys or tokens, but it is not scrubbed (old brand name, backend stack, 31 backend function names, a personal email), and its `serve-demo.mjs` has a path-traversal hole.

Everything is from reading code; nothing was built, run or edited. **[C]** = confirmed in code, **[I]** = inferred.

Path roots used below:
- ADMIN = `travel-rescue-admin`
- BE = `travel-rescue-customer/packages/backend/convex`
- OPS = `travel-rescue-internal-ops`
- WEB = `travel-rescue-website`
- TK = `travel-rescue-operator-toolkit`
- PUB = `travel-rescue-public-demo`

---

## 1. Contract integrity

**How functions are referenced [C]:**
- Admin: `ADMIN/lib/api.ts:8` is `export const api: any = anyApi`. Names are unchecked property accesses, args are untyped, results are `any`.
- Internal-ops: `anyApi.metrics.opsSnapshot` plus a cast `as Snapshot` (`OPS/src/lib/platformData.ts:255`).
- No generated types are copied in. The planned `@rebound/api` package does not exist (`travel-rescue-customer/packages/` has only `backend, config, i18n, ui`).
- Type safety is therefore zero; a rename or validator change surfaces only at runtime.

### Admin: 63 call sites

**Verdict: all 63 exist under that name, are public, argument names and types satisfy the validators, and every field read exists.** The mismatches are in authorisation, tenancy, enums and currency, listed after the table.

Call sites are under `ADMIN/app/`; backend lines are under `BE/`. `a` = `actorUserId` (the signed-in user's `_id`). "Guard" is the permission passed to `requireActor`; "none" means no check at all.

| # | Call site | Function (backend line) | Args sent | Fields read | Guard | Verdict |
|---|---|---|---|---|---|---|
| 1 | providers.tsx:27 | auth.providers (auth.ts:62) | `{}` | brandName | none | Match; default tenant |
| 2 | providers.tsx:37 | auth.signInDemo (:144) | `{role:"admin"}` | token | none | Match; see finding 2 |
| 3 | providers.tsx:48 | auth.signInStaff (:128) | `{email}` | token | none | Match; see finding 2 |
| 4 | providers.tsx:112 | auth.currentUser (:88) | `{token}` | _id, name, roles, permissions | token | Match; permissions ignore custom roles (:99) |
| 5 | providers.tsx:125 | auth.signOut (:162) | `{token}` | — | token | Match |
| 6 | page.tsx:11 | admin.overview (admin.ts:86) | `{}` | reservationsTotal, activeReservations, revenueByCurrency, counts, byStatus, provider, merchantOfRecord, depositsHeldByCurrency | **none** | Match; ungated, default tenant |
| 7 | page.tsx:12 | admin.metricsWindowed (:131) | `{a, windowDays:30}` | windowDays, reservations, newUsers, revenueMinor | analytics:read | Match; no currency returned, UI prints EUR (page.tsx:41) |
| 8 | reservations/page.tsx:19 | admin.listReservationsPaged (:187) | `{a}` + paginationOpts | _id, customerName, tierName, regionName, status, totalMinor, currency | reservations:read | Match |
| 9 | :24 | admin.getReservation (:211) | `{reservationId}` | status, tierName, customerName, regionName, startAt, endAt, totalMinor, depositMinor, currency, payments[] | **none** | Match; ungated |
| 10 | :25 | payments.lifecycle (payments.ts:76) | `{reservationId}` | provider, mode, merchantOfRecord, depositState | **none** | Match; ungated |
| 11 | :26 | payouts.listForReservation (payouts.ts:92) | `{reservationId}` | _id, role, payeeName, amountMinor, currency, status | **none** | Match; ungated |
| 12 | :177 | admin.refundReservation (admin.ts:235) | `{a, reservationId}` | — | reservations:refund | Match |
| 13 | :165 | admin.releaseDeposit (:261) | `{a, reservationId}` | — | deposit:manage | Match |
| 14 | :173 | payments.captureDeposit (payments.ts:114) | `{a, reservationId}` | — | deposit:manage | Match |
| 15 | :137 | payouts.settle (payouts.ts:77) | `{a, reservationId}` | — | payouts:manage | Match |
| 16 | integrations/page.tsx:91 | admin.listIntegrations (admin.ts:312) | `{a}` | _id, service, label, enabled, mode, publicKey, hasSecret | integrations:manage | Match |
| 17 | :26 | admin.setIntegration (:336) | `{a, service, enabled, mode, publicKey?, secret?}` | — | integrations:manage | Match |
| 18 | payments/page.tsx:16 | admin.getPaymentConfig (:375) | `{a}` | providers[].id/capabilities, config.* | payments:config | Match |
| 19 | :41 | admin.setPaymentProvider (:387) | `{a, provider}` | — | payments:config | Match; omitted flags are reset to defaults |
| 20 | fees/page.tsx:38 | admin.getFeeConfig (:634) | `{a}` | config | fees:config | Match |
| 21 | :39 | admin.listPayouts (:653) | `{a}` | totalsByRole | payouts:manage | Match; guard ≠ nav permission; totals mix currencies |
| 22 | :41 | admin.listPayoutsPaged (:684) | `{a}` + opts | _id, payeeRole, payeeName, amountMinor, currency, status | payouts:manage | Match; guard ≠ nav |
| 23 | :51 | admin.setFeeConfig (:643) | `{a, config}` | — | fees:config | Match |
| 24 | white-label/page.tsx:91 | tenants.getTheme (tenants.ts:22) | `{}` | theme.tokens, buttonStyle | none (by design) | Match; default tenant |
| 25 | :33 | admin.updateTheme (admin.ts:436) | `{a, theme:{tokens, buttonStyle}}` | — | theme:manage | Match |
| 26 | markets/page.tsx:11 | admin.listCountries (:455) | `{a}` | _id, name, code, currency, defaultLocale, enabled | countries:manage | Match; guard ≠ nav |
| 27 | :12 | admin.listRegionsAdmin (:511) | `{a}` | _id, name, country, spotCount, currency, hasGeofence, active | regions:manage | Match |
| 28 | :22, :85 | admin.setCountry (:466) | `{a, code, name?, currency?, enabled}` | — | countries:manage | Match; guard ≠ nav |
| 29 | :115 | admin.setRegionActive (:540) | `{a, regionId, active}` | — | regions:manage | Match; no tenant check on regionId |
| 30 | :30 | admin.createRegion (:550) | `{a, name, country, currency, centerGeo, bounds, geofence, locales}` | — | regions:manage | Match |
| 31 | :55 | markets.scaffoldMarket (markets.ts:17) | `{a, country, countryName, regionName, currency, center, bounds, locales, dispensePoints}` | — | regions:manage | Match |
| 32 | roles/page.tsx:19 | admin.listRoles (admin.ts:590) | `{a}` | _id, name, key, permissions | roles:manage | Match |
| 33 | :20 | admin.permissionsCatalog (:582) | `{a}` | value | roles:manage | Match |
| 34 | :30 | admin.saveRole (:601) | `{a, key, name, permissions}` | — | roles:manage | Match |
| 35 | users/page.tsx:30 | admin.listUsersPaged (:960) | `{a}` + opts | _id, name, isDemo, email, roles | users:manage | Match |
| 36 | :50 | admin.createUser (:977) | `{a, email, name, roles}` | — | users:manage | Match |
| 37 | reviews/page.tsx:19 | admin.listReviewsPaged (:823) | `{a}` + opts | _id, hidden, subjectName, subjectType, stars, text, authorName | reviews:moderate | Match |
| 38 | :56, :60 | admin.moderateReview (:842) | `{a, reviewId, hidden}` | — | reviews:moderate | Match |
| 39 | audit/page.tsx:17 | admin.listAuditLogsPaged (:749) | `{a}` + opts | _id, action, entityType, actorName, createdAt | audit:read | Match |
| 40 | nodes/page.tsx:19 | nodes.list (nodes.ts:97) | `{}` | _id, name, type, trustTier, roles, status | **none** | Match; ungated, default tenant |
| 41 | :20 | regions.list (regions.ts:10) | `{}` | _id, cityName, name, centerGeo | none (customer API) | Match; default tenant |
| 42 | :92 | nodes.create (nodes.ts:184) | `{a, name, type, trustTier, roles, serviceRegionId, geo, addressFormatted}` | — | spots:manage | Match |
| 43 | :76–80 | nodes.update (:224) | `{a, nodeId, trustTier}` or `{a, nodeId, status}` | — | spots:manage | Match; no tenant check on nodeId |
| 44 | :37 | nodes.migrate (:176) | `{a}` | — | spots:manage | Match |
| 45 | catalogue/page.tsx:18 | pricing.listSkus (pricing.ts:71) | `{}` | _id, tierName, sizeCode, variantKey, sealable, active | **none** | Match; default tenant |
| 46 | :19 | pricing.componentPricing (:90) | `{}` | tierId, tierName, components[] | **none** | Match; default tenant |
| 47 | :85 | pricing.setComponentPricing (:117) | `{a, tierId, componentType, dailyMinor, buyoutMinor, depositMinor, replacementMinor}` | — | catalogue:manage | Match; no tenant check on tierId; merchants hold this permission |
| 48 | custody/page.tsx:23 | fulfilment.custodyAudit (fulfilment.ts:334) | `{limit:100}` | _id, hop, sealNumberSeen, sealIntegrity, nodeName, nodeTrustTier, actorName, hasPhotos, at | **none** | Match; ungated, full-table scan |
| 49 | protection/page.tsx:17 | protection.listAll (protection.ts:98) | `{a}` | _id, customerName, tierName, evidenceCount, type, createdAt, amountClaimedMinor, currency, status, payoutMinor | payouts:manage | Match |
| 50 | :19 | protection.decideClaim (:41) | `{a, claimId, approve}` | — | payouts:manage | Match; no tenant check on claimId |
| 51 | catalogue-manage/page.tsx:42 | catalogueAdmin.listTiersAdmin (catalogueAdmin.ts:102) | `{a}` | _id, level, name, summary, brandPositioning, dailyPriceMinor, depositMinor, active | **tiers:manage** | Match; guard ≠ nav (catalogue:manage) |
| 52 | :43 | catalogueAdmin.listAddOnsAdmin (:293) | `{a}` | _id, name, description, kind, priceMinor, currency, tierLevels, availableFrom, availableUntil, active | catalogue:manage | Match |
| 53 | :188 | catalogueAdmin.createTier (:33) | `{a, level, name, summary, dailyPriceMinor, depositMinor, brandPositioning}` | — | tiers:manage | Match |
| 54 | :126 | catalogueAdmin.setTierActive (:90) | `{a, tierId, active}` | — | tiers:manage | Match |
| 55 | :176 | catalogueAdmin.updateTier (:65) | `{a, tierId, patch}` | — | tiers:manage | Match; patch not clamped (:85) |
| 56 | :257 | catalogueAdmin.createBrand (:174) | `{a, name, partnershipType, tierLevelsAllowed}` | — | brands:manage | Match |
| 57 | :426 | catalogueAdmin.createAddOn (:207) | `{a, name, description?, kind, priceMinor, tierLevels?, availableFrom?, availableUntil?}` | — | catalogue:manage | Match |
| 58 | :412 | catalogueAdmin.updateAddOn (:248) | `{a, addOnId, patch}` | — | catalogue:manage | Match; cleared fields never reach the server |
| 59 | deployment/page.tsx:26 | config.effective (config.ts:16) | `{}` | deploymentShape, fulfilmentModes, flags, trustedHubOwnership, sizingModel, protectionIsInsurance | none | Match; default tenant |
| 60 | :28 | config.setFeatureConfig (:39) | `{a, patch}` | — | theme:manage | Match |
| 61 | brand/page.tsx:21 | admin.brandPortal (admin.ts:862) | `{a}` | analytics.*, brands[], items[] | brand:portal | Match |
| 62 | monetization/page.tsx:13 | admin.listMonetization (:698) | `{a}` | provider, flags, discounts[], referrals[], subscriptions[] | payments:config | Match; guard ≠ nav (analytics:read) |
| 63 | providers/page.tsx:17 | admin.listProviders (:1015) | `{a}` | _id, type, name, ratingAvg, ratingCount, status, capabilities, serviceTypes | users:manage | Match; type `host` returned but never rendered |

**Mismatches that are not name/arg/field mismatches [C]:**
- **Navigation permission ≠ backend guard** (rows 21–22, 26, 28, 51, 56, 62): a role that sees the nav item gets FORBIDDEN from the query.
- **Tenancy:** rows 1, 6, 24, 40, 41, 45, 46, 48, 59 send `{}` and get the default tenant (`BE/lib/tenant.ts:16,28-36`), while the matching writes go to the actor's tenant.
- **Enum drift:**
  - `ADMIN/app/providers/page.tsx:19` omits provider type `host`.
  - `ADMIN/lib/format.ts:12-23` lacks five statuses the backend emits (`assigned_kit`, `staged`, `dispensed`, `returned_sealed`, `qc`).
  - Role `host` is absent from both `ADMIN/app/users/page.tsx:10-19` and `BE/admin.ts:925-934`, so hosts cannot be provisioned.
- **Currency:** rows 7 and 21, and tiers, return no currency; the UI hard-codes EUR.
- **Backend surface with no admin screen:** `admin.overrideStatus` (the README claims it), `reports.listOpen/resolve`, `admin.listErrorsWindowed`, `catalogueAdmin.createKitItem/addTierItem`.

### Internal-ops: 2 call sites

| # | Call site | Target | Args sent | Fields read | Verdict |
|---|---|---|---|---|---|
| 1 | `OPS/src/lib/platformData.ts:255` | `metrics.opsSnapshot` (`BE/metrics.ts:20`), public query, args `{token?: string}` | `{}` | generatedAt, currency, tenants[]: id, name, market, currency, provider, gmvMinor, takeRatePct, activeReservations, reservations30d, fulfilmentSlaPct, ratingAvg, depositDisputes, openIncidents, supply.*, liveSince | Name and fields match. **Arg mismatch:** the backend requires `token` when `OPS_METRICS_TOKEN` is set (`BE/metrics.ts:25-26`); the client never sends one. See finding 9. |
| 2 | `OPS/src/lib/platformData.ts:266` | `fetch(VITE_METRICS_URL)` | GET, no credentials | same shape | **No backend counterpart:** there is no `http.ts` or httpAction in `BE/`. |

Semantic mismatches on row 1 [C]:
- `ratingAvg` is 0 when a tenant has no ratings (`BE/metrics.ts:52`); the client scores that as a 0★ rating, so new tenants show "At risk" (`platformData.ts:201`).
- `openIncidents` is always 0 (`BE/metrics.ts:54`).
- `takeRatePct` is the configured headline commission, not realised net (`:48`).
- `gmvMinor` includes cancelled and unpaid reservations (`:47`) and is summed across currencies client-side (`platformData.ts:224`).
- "SLA" is completed ÷ terminal, with cancellations counted against it (`:51`).

---

## 2. Findings, most severe first

1. **Critical. Privileged functions trust a client-supplied actor [C].**
   - Where: `BE/lib/adminAuth.ts:28-37`; every guarded function, e.g. `BE/admin.ts:977-985`; the console passes `me._id` from `ADMIN/app/providers.tsx:147`.
   - What goes wrong: `BE/admin.ts:70-82` (`getDemoAdmin`) publicly returns an admin `_id`. Anyone with the deployment URL, or any merchant, can then call `createUser` with role owner, `setIntegration` (swap payment keys, flip to live), `refundReservation`, `listUsersPaged`, and so on. The session token is checked by nothing except `auth.currentUser` and `privacy.*`.
   - Fix: resolve the actor server-side from the session or Convex Auth, remove the `actorUserId` argument everywhere, delete `getDemoAdmin`.

2. **Critical. Staff sign-in needs no credential [C].**
   - Where: `BE/auth.ts:144-159` (`signInDemo`, with `demoEnabled: true` hard-coded at :76) issues an admin session to anyone. `BE/auth.ts:128-141` (`signInStaff`) takes an email only. `ADMIN/app/providers.tsx:73-75,96-98` shows the demo button and prints valid staff emails.
   - Also: tokens come from `Math.random()` (`BE/auth.ts:39-42`), live 30 days (:21), and sit in localStorage (`providers.tsx:10,117`).
   - [I] Failed attempts are never counted by the throttle, because the insert at `BE/lib/authThrottle.ts:35` rolls back when the mutation throws.
   - Fix: OTP, magic link or SSO with MFA for staff; demo sign-in behind a fail-closed env flag; CSPRNG tokens in an httpOnly cookie.

3. **Critical. Ungated reads expose reservations and pickup codes [C].**
   - Where: `BE/admin.ts:153-184` (`listReservations`, no guard) lists every reservation with customer name. `BE/admin.ts:211-233` (`getReservation`) returns the full document, including `qrCode`, `paymentIntentId` and payment rows.
   - Also ungated: `admin.overview` (:86), `payments.lifecycle`, `payouts.listForReservation`, `fulfilment.custodyAudit` (staff names, seal numbers), `nodes.list`.
   - Fix: guard them all with a session-derived actor and tenant; delete the legacy unpaged lists.

4. **High. `serve-demo.mjs` reads arbitrary files and listens on all interfaces [C].**
   - Where: `PUB/serve-demo.mjs:16-17,26`.
   - What goes wrong: the URL is decoded and passed to `path.join` with no containment check, so `GET /%2e%2e/%2e%2e/%2e%2e/etc/passwd` resolves to `/etc/passwd` (I evaluated the expression, not the server). `listen(PORT)` has no host. Anyone on the same network as a person running `npm start` can read their files.
   - Fix: `path.resolve`, reject anything outside `ROOT`, bind `127.0.0.1`. The private sibling `travel-rescue-customer/apps/customer/e2e/serve.mjs:62` already binds loopback.

5. **High. Merchants can edit tenant pricing, and their console is broken [C].**
   - Pricing: `BE/lib/rbac.ts:51` gives merchants `catalogue:manage`. `ADMIN/components/Sidebar.tsx:16-17` shows them Catalogue and Tiers. `BE/pricing.ts:117-128` accepts their price changes for any tier.
   - Broken landing: their landing page `/` throws, because `ADMIN/app/page.tsx:12` calls `metricsWindowed`, guarded by `analytics:read` (`BE/admin.ts:134`); this regressed in v0.14.3.
   - Broken nav item: `/catalogue-manage` throws on `tiers:manage` (`BE/catalogueAdmin.ts:105`).
   - No route guard: only the sidebar filters.
   - Fix: split out a `catalogue:contribute` permission with a review queue; per-route permission guard; send merchants to `/brand`.

6. **High. The bootstrapped owner cannot enter the console [C].**
   - Where: `ADMIN/app/providers.tsx:13,142` allows only `admin` or `merchant`; `BE/bootstrap.ts:22` creates `roles: ["owner"]`; `ADMIN/docs/SETUP.md:44` calls owner the superadmin.
   - Fix: gate on permissions, not role names.

7. **High. Money actions are one click, unconfirmed, and refunds repeat [C].**
   - Where: `ADMIN/app/reservations/page.tsx:137,165,173,177` have no confirmation, pending state or error handling. `BE/admin.ts:235-259` checks no status, sets no cap, uses an idempotency key containing `Date.now()` (:245), and records `succeeded` with no provider call.
   - Also immediate: provider switch (`ADMIN/app/payments/page.tsx:41`), deployment shape (`ADMIN/app/deployment/page.tsx:46`), trust-tier promotion (`ADMIN/app/nodes/page.tsx:76`).
   - Fix: confirmation dialog with amount and reason, disabled-while-pending, a server cap of total refunds ≤ amount paid, and a client-supplied idempotency key.

8. **High. No error boundaries, and most mutations swallow or leak rejections [C].**
   - Where: `ADMIN/app/` has no `error.tsx`, `global-error.tsx`, `loading.tsx` or `not-found.tsx`. Convex `useQuery` throws on server error (`ADMIN/node_modules/.pnpm/convex@1.41.0_react@18.3.1/node_modules/convex/src/react/client.ts:894-896`), so any FORBIDDEN replaces the whole console [I: with Next's default error screen].
   - Examples: `ADMIN/app/integrations/page.tsx:23-37` stays on "Saving…" forever after a failure. `markets/page.tsx:20-67`, `protection/page.tsx:19`, `deployment/page.tsx:28` and `fees/page.tsx:51` have no catch.
   - Fix: add the boundaries; reuse the `run()` wrapper at `ADMIN/app/nodes/page.tsx:26-29` everywhere.

9. **High. Internal-ops has no staff gate and its metrics token is never sent [C].**
   - No gate: `OPS/src/App.tsx` renders unconditionally; "INTERNAL · staff only" (:55-57) is a label.
   - Token: `platformData.ts:255` sends `{}`, and `VITE_OPS_TOKEN` appears only in docs (`OPS/README.md:90`, `travel-rescue-customer/docs/SETUP.md:97-98`). Following the documented hardening step makes the query fail; the error is swallowed (:259-261) and staff see sample tenants.
   - Default-open: with the env var unset, the query is open to the world and returns every tenant's GMV.
   - Client bundle: a `VITE_` token would be inlined into the bundle anyway.
   - Fix: fail closed server-side, put staff auth in front, keep the token in a server-side proxy.

10. **High. The console writes `nodes`; travellers book `spots` [C].**
    - Where: `BE/markets.ts:58` and `BE/nodes.ts:201` create nodes. `travel-rescue-customer/apps/customer/app/home.tsx:34` reads `spots.nearby`. Only `BE/seed.ts:408,440` inserts spots.
    - Nothing in the console creates spots, stock, SKUs, discount codes or protection plans. `ADMIN/app/markets/page.tsx:136` says "Add stock afterwards under Nodes", and no such screen exists.
    - What goes wrong: a market launched from the console is empty in the customer app.
    - Fix: finish node adoption in booking, or add spot and stock management.

11. **High if tenants share a deployment. The console is single-tenant [C].**
    - Where: the nine `{}` reads above, plus sign-in (`ADMIN/app/providers.tsx:37,48`), resolve the default tenant.
    - Missing ownership checks: `BE/nodes.ts:233-245`, `BE/admin.ts:540-545`, `BE/pricing.ts:132-141`, `BE/protection.ts:45`.
    - Fix: derive the tenant from the session and check ownership of every ID.

12. **High. The website cannot convert and ships fabricated proof [C].**
    - Dead funnel: the search inputs and button do nothing (`WEB/src/App.tsx:54-61`); every primary call to action points back to them.
    - Dead links: `href="#"` at `App.tsx:28,156,222,248,289` covers login, app-store badges, the partner call to action, 24 cities and 16 footer links including Terms and Privacy.
    - Fabricated proof: `WEB/src/branding.config.ts:22-33,84-89,103-107` hard-codes "12,000+ points", "4.9/5", press outlets, and timestamped reviews under "in real time" (`App.tsx:88`).
    - Fix: a config-driven booking URL and form, real legal pages, sample proof removed or opt-in.

13. **High. Two of the four toolkit tools produce output nothing accepts [C].**
    - Theme Studio: exports `{colors, logos.monogram}` (`TK/src/tools/ThemeStudio.tsx:34-50`); the backend takes `{tokens, logos.*Url}` (`BE/admin.ts:422-434`). The admin editor has no paste field, though `ADMIN/docs/SETUP.md:37` says to paste.
    - Data Importer: promises "Admin → Markets/Spots import" (`TK/src/tools/DataImporter.tsx:156`), which exists in neither the console nor the backend.
    - Fix: emit the backend's token keys and add an import field; add a bulk-import mutation or drop the claim.

14. **High. The revenue estimator does not mirror the fee engine [C].**
    - Delivery: counted as +€4 revenue per leg (`TK/src/lib/businessModel.ts:15,30,65`). The backend pays drivers at least €7 (`BE/lib/fees.ts:155-183`) against a €6 customer fee in the seed (`BE/seed.ts:160-163`), so each leg nets −€1 to −€7.44 (I recomputed this).
    - Commission: the 20% is the "informational" headline (`BE/lib/fees.ts:25-26`); the engine leaves the platform about 59% of a €45 rental before delivery.
    - Costs: a fixed €0.40 per reservation is hidden in code (`businessModel.ts:70`).
    - Result: defaults show 84% net margin and "Breakeven Month 1".
    - Fix: compute from a shared copy of `lib/fees.ts` and expose every cost.

15. **Medium. "Encrypted at rest" is XOR with a default key [C].**
    - Where: `BE/lib/secret.ts:6-15`; the claim is at `ADMIN/app/integrations/page.tsx:99`.
    - What works: secrets are write-only and never returned (`BE/admin.ts:320-331`).
    - Gaps: the secret input has no `autocomplete` attribute (`ADMIN/components/ui.tsx:129-135`), so a password manager can overwrite a live key on Save; there is no way to clear or delete a secret.
    - Fix: authenticated encryption with a mandatory key, `autocomplete="new-password"`, a delete action.

16. **Medium. No security headers, and an open image proxy [C].**
    - Where: `ADMIN/next.config.mjs:2-5` sets no CSP or frame-ancestors on a console with one-click refunds. `remotePatterns hostname "**"` is enabled although `next/image` is unused.
    - Also: `ADMIN/app/globals.css:1` pulls Google Fonts by `@import`; there is no `robots: noindex` (`ADMIN/app/layout.tsx:6-9`); `ADMIN/public/favicon.png` is never referenced.
    - Fix: `headers()`, remove `remotePatterns`, use `next/font`.

17. **Medium. Silent localhost fallback [C].**
    - Where: `ADMIN/lib/convex.ts:5`.
    - What goes wrong: a production build without the env var ships a console pointed at the visitor's own `127.0.0.1:3210`.
    - Fix: throw at build time.

18. **Medium. Currency is mixed or hard-coded [C].**
    - Where: `ADMIN/app/page.tsx:41` with `BE/admin.ts:142-143`; `ADMIN/app/fees/page.tsx:101` with `BE/admin.ts:663-666` (EUR and GBP summed, printed as EUR); `ADMIN/app/catalogue-manage/page.tsx:123-124`; `ADMIN/app/catalogue/page.tsx:55`.
    - Fix: return per-currency aggregates.

19. **Medium. Scale cliffs and no search.**
    - Where [C]: `BE/admin.ts:90,94` scans all reservations and payments across tenants on every Overview load. `ADMIN/app/fees/page.tsx:39` calls the unpaged `listPayouts` beside the paged one. `BE/fulfilment.ts:338` scans all custody events.
    - [I] Overview will start throwing at Convex read limits within a few thousand reservations.
    - No table has search, sort or filter; the reservations status filter exists in the backend but not the UI.
    - Fix: indexed aggregates and filter controls.

20. **Medium. Form validation gaps [C].**
    - `ADMIN/app/markets/page.tsx:26-28,51-53`: longitude is not required, and NaN is a valid Convex number.
    - `markets/page.tsx:34`: regions are always created in EUR (no currency input).
    - `markets/page.tsx:22`: country and currency codes are unvalidated; a bad currency later throws in `ADMIN/lib/format.ts:2`.
    - `ADMIN/app/fees/page.tsx:19,28`: the %/flat toggle keeps the number, so 15% becomes €15.00, and values are entered as raw minor units.
    - `ADMIN/app/white-label/page.tsx:15`: any string is saved as a live colour.
    - `ADMIN/app/catalogue-manage/page.tsx:417-421`: cleared fields are dropped client-side, so a seasonal window cannot be removed.
    - `ADMIN/app/nodes/page.tsx:112`: every node gets the region centre as its location.

21. **Medium. Accessibility [C, from code].**
    - Reservation rows are click-only `<tr>` (`ADMIN/app/reservations/page.tsx:52-56`).
    - `Toggle` has no accessible name (`ADMIN/components/ui.tsx:109-118`).
    - Segmented controls carry state by colour only.
    - Thirteen market inputs and the sign-in email are placeholder-only.
    - Tables have no `scope` or caption; errors are not announced.
    - The whole app has three `aria-label` and one `aria-pressed`.

22. **Medium. Desktop-only layout [C].**
    - Where: the sidebar is a fixed `w-64` with no collapse and is not sticky (`ADMIN/components/Sidebar.tsx:43`); tables sit in `overflow-hidden` cards and clip instead of scrolling (e.g. `ADMIN/app/reservations/page.tsx:40-41`).

23. **Medium. Custom roles are a dead end [C].**
    - Nothing writes `customRoleKeys`.
    - `BE/auth.ts:99` ignores them.
    - A custom role keyed like a system role silently extends it (`BE/admin.ts:601-630` with `BE/lib/rbac.ts:96-99`).
    - `ADMIN/app/roles/page.tsx:9-15` lists 5 of 9 system roles.

24. **Medium. No user or session lifecycle [C].**
    - Where: `ADMIN/app/users/page.tsx` is create-only. There is no deactivate, role change or session revocation, so offboarding staff is impossible from the console.

25. **Medium. Safety reports have no moderation screen [C].**
    - Where: `BE/reports.ts:42-87` is called by nothing in ADMIN.

26. **Medium. Internal-ops numbers disagree with each other [C].**
    - Tenant Health shows a 20% take from the headline commission; Settlements shows 49.7% for its own default scenario.
    - Settlements pays the driver a flat €4 (`OPS/src/lib/settlements.ts:27,90`); the backend pays at least €7.
    - Settlements rounds to whole euros (`OPS/src/lib/platformData.ts:160-166`).

27. **Medium. The Release Console generates wrong versions [C].**
    - Where: all nine entries in `OPS/src/lib/release.ts:10-20` are stale (customer 0.28.1 against actual 0.61.0), so "next version" and `git tag` go backwards. The branch is hard-coded (:22), and the generated commands push to main (:69-73).

28. **Medium. Website SEO, accessibility and rebranding [C].**
    - SEO: title and description only (`WEB/index.html:6-7`); no Open Graph, canonical, favicon or sitemap; the body is an empty `#root`. The README claims "SEO + a11y" (`WEB/README.md:90`).
    - Accessibility: no `<main>`; hero inputs are unlabeled with `outline-none` (`WEB/src/App.tsx:54,59`).
    - Responsive: no navigation below `lg` (:21).
    - Rebranding takes three files plus about 15 strings hard-coded in `App.tsx` (e.g. :88, :113, :169, :240, :320).
    - Stale price: Premium is €44.95 (`WEB/src/branding.config.ts:55`) against €49.95 in `BE/seed.ts:243`.

29. **Medium. Toolkit bugs [C].**
    - `TK/src/tools/ThemeStudio.tsx:52` calls `.catch` on undefined over plain http.
    - `TK/src/tools/DataImporter.tsx:24-30` splits on commas inside quotes.
    - `DataImporter.tsx:47-50`: stale manual mappings block auto-map after a new paste.
    - `TK/src/tools/RevenueEstimator.tsx:117` labels annualised total revenue "ARR".

30. **Medium. The public repository is not scrubbed [C].** Details are in section 3.

31. **Medium. The public demo is stale and not reproducible.**
    - [C] 12 of the 43 backend calls in today's customer app are absent from the bundle: cancel, tip driver, referral, add-ons, GDPR export and delete, block and report, avatar upload. Five customer-app commits (2026-06-16 to 06-17) postdate it.
    - [I] The mock layer's source is in none of the checkouts I can see.

32. **Low. Docs and hygiene [C].**
    - `ADMIN/README.md:20` links to a repo name that no longer exists; `:104` links to a video that is not in the tree.
    - Versions disagree: README 0.14.1, CHANGELOG 0.14.0, package 0.14.3.
    - `ADMIN/tsconfig.tsbuildinfo` is tracked.
    - `ADMIN/docs/screenshots/00-signin.png` and `03-integrations.png` still show "Rebound".
    - `OPS/.env.example` omits `VITE_CONVEX_URL`.
    - `PUB/README.md:132` leaves the sales contact as "[Developer contact]".

33. **Low. Polish [C].**
    - `/catalogue-manage` highlights two nav items (`ADMIN/components/Sidebar.tsx:56`).
    - The fees subtitle is copied from payments (`ADMIN/app/fees/page.tsx:55`).
    - The white-label preview says "rebound" (`ADMIN/app/white-label/page.tsx:73`).
    - "Lemonsqueezy" is printed raw, and "Customers" counts all users (`ADMIN/app/page.tsx:69,29`).
    - Only the nav is translated.
    - RTL is not restored on reload (`ADMIN/lib/i18n.tsx:11-14`).
    - Empty states are missing on reservations, users, nodes, markets, monetization and providers.

34. **Low. Visual consistency [C].**
    - Admin matches `travel-rescue-customer/packages/ui/src/tokens.ts` exactly, but by hand-copy.
    - The three Vite apps each carry their own palette with drift: ink `#16161A` vs `#0B0B12`; three different greys; radius 16 vs 14; system font vs Hanken Grotesk; accent plum vs violet vs teal.
    - Their Tailwind comments say colours mirror `branding.config.ts`, which holds none.
    - No dark mode anywhere: all four set `color-scheme: light`.

---

## 3. Leak check: public repository

**Result: no API keys, tokens, JWTs, private keys, cloud deployment URLs, local file paths or source maps.** The items below are what should not be there.

**Searched:**
- Tree: all 111 tracked files.
- Bundle: the 1.6 MB bundle split into its 795 modules.
- Patterns: key-shaped patterns (Stripe, Google, AWS, GitHub, Slack, JWT, PEM, `whsec_`, Resend, `*.convex.cloud`); every URL host; every email; absolute paths; `sourceMappingURL` and `.map` files.
- Media: PNG text chunks and WebM metadata; all 31 screenshots viewed.
- Git: `.git/config` and history (one commit).
- Lockfiles: registries (npmjs only).

| # | Item | Location |
|---|---|---|
| 1 | Personal name and email in commit metadata: the committer's personal name and e-mail address (see `git log` on the public repo) | commit `162a0b6` |
| 2 | Commit subject names another project ("DogID-standard") and says "scrub backend/stack" | same commit |
| 3 | Old brand: Expo manifest `"name":"Rebound","slug":"rebound-customer","scheme":"rebound"` | `PUB/customer/_expo/static/js/web/entry-e045c956fee1cc2e93e5ef9406e1be81.js`, module 545 |
| 4 | Old brand elsewhere in the bundle: storage key `rebound-customer`, `REBOUND-CUSTOMER`, fallback `REBOUND`, QR codes `RBND-QC` / `RBND-STAGED`, image seeds `rebound-tier1..4`, `rebound-favicon/icon/splash/wordmark` | same file, modules 659 and app code |
| 5 | Backend stack disclosed: `new ConvexReactClient("http://127.0.0.1:3210")`, bundled `convex` 1.41.0, seven `docs.convex.dev` URLs. The README advertises "React · TypeScript · Tailwind" and says the backend is not included. | same file, modules 661, 630, 616+ |
| 6 | 31 backend function names (23 queries with full response shapes, 8 mutations), e.g. `reservations:tracking`, `config:effective`, `pricing:quoteModular`, `auth:signInDemo` | same file, modules 615 and 659 |
| 7 | Real dev-deployment document IDs and raw `tiers` documents (`tenantId: n576wj3w…`, `_creationTime` 2026-06-15 13:23 UTC) | same file, module 659 |
| 8 | Seed account email `demo.customer@travelrescue.app` | same file, module 659 |
| 9 | Old brand in a screenshot: "rebound" wordmark, plus the text `tenants.theme` | `PUB/docs/screenshots/admin-white-label.png` |
| 10 | Old brand in kit code `RBND-LDN-T1-001` | `PUB/docs/screenshots/servicer-job.png`, `servicer-queue.png` |
| 11 | Payment stack named: Lemon Squeezy (Merchant of Record), Stripe, PayPal, test mode | `PUB/docs/screenshots/admin-overview.png`, `admin-reservations.png`, `admin-payments.png`; `PUB/operator-toolkit/src/tools/HandbookGenerator.tsx:10,19,107-109` |
| 12 | Reference to a private repo document: "`docs/BUSINESS-MODEL.md` in the ecosystem repo" | `PUB/operator-toolkit/README.md:59` |
| 13 | Backend field name `tenants.theme` | `PUB/operator-toolkit/README.md:39`; `PUB/operator-toolkit/src/tools/ThemeStudio.tsx:6` |
| 14 | Sibling repo slugs | `PUB/website/scripts/make-release.sh:6`; `PUB/operator-toolkit/scripts/make-release.sh:6` |
| 15 | Undisclosed third-party requests: Leaflet script from unpkg with no integrity hash, Google Fonts, picsum images. The README says "the only network request is cosmetic map tiles". | bundle; `PUB/README.md:48` |
| 16 | Wrong screenshot: `toolkit-handbook.png` is byte-identical to `toolkit-data.png` | `PUB/docs/screenshots/` |

**Staleness:** covered in finding 31. Additionally, the manifest still says "Rebound" although the canonical `app.json` has said "Travel Rescue" since 2026-06-14, so the bundle was [I] built from an older or forked tree.

**How the demo gets data [C]:**
- `convex/react` is replaced by a stub (module 615).
- `useQuery` returns a canned value keyed by function name from a fixture object (module 659), or `null`.
- `useMutation` resolves a canned result.
- The provider renders children only. Nothing is fetched from a backend.

**`serve-demo.mjs`:** not safe; see finding 4.

---

## 4. What is done well

- **Admin:**
  - Small coherent component kit; tokens match the shared source exactly.
  - Five lists use real cursor pagination.
  - Secrets are write-only and never returned.
  - Mutations write audit entries.
  - Server-side trust-tier invariants are surfaced honestly, with a proper error wrapper on the nodes page.
  - Money formatting respects each currency's decimals.
- **Internal-ops:**
  - Data loading never throws and labels sample data as such.
  - `noindex` is set.
  - Logic lives in pure `lib/` modules.
  - Tables scroll on small screens and there is a mobile nav.
  - The settlement mirror is exact for handler, returner, storage and servicer.
- **Website:**
  - All copy is in one config file.
  - Sound heading hierarchy and section landmarks.
  - Every nav anchor resolves.
  - The FAQ uses native `details`.
  - No images, web fonts or third-party requests.
- **Operator toolkit:**
  - Pure, readable model functions.
  - Inputs are properly labelled.
  - The importer lists row errors and blocks export.
  - CSV, JSON and Markdown downloads work with no backend.
- **Public demo:**
  - No secrets of any kind.
  - Fictional sample data.
  - Clean image and video metadata.
  - Roadmap text was removed from the copied READMEs.

---

## 5. Not covered

- **Runtime:** nothing was run, so behaviour under failure (finding 8's error screen, finding 19's limits) is inferred from framework behaviour.
- **Videos:** the three public `.webm` files were checked for metadata only, not watched.
- **GitHub side:** visibility of the sibling repos, and whether earlier unscrubbed commits remain reachable by SHA.
- **Accessibility and responsive:** assessed from markup and Tailwind classes, not with a screen reader or at real breakpoints; contrast was not measured.
- **Dependencies:** lockfiles were not audited for advisories.
- **Backend:** modules the two consoles do not call (`reservations.ts`, most of `fulfilment.ts`, partner/driver/servicer) were not reviewed.
- **Customer app staleness:** judged by backend calls and commit dates, not a screen-by-screen diff.
- **Screenshots:** only two admin README screenshots and two internal-ops screenshots were viewed.
