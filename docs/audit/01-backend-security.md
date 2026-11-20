> Detailed reviewer report, part of the **November 2026 audit** — see [`../AUDIT-2026-11.md`](../AUDIT-2026-11.md) for the summary and the plan.
> Paths are relative to the folder that holds all the repos. Findings marked as fixed in the summary are kept here unedited as the record of what was found.

# Security and access-control audit: Travel Rescue Convex backend

The backend is not production-ready. Identity is a user id the client types in, those ids are handed out by public queries, and 49 of the 166 public functions touch private data or state with no check at all. Plugging in an identity provider fixes only part of this; findings 5 and 7–14 are independent of it.

I read all 37 function modules, `lib/`, and `schema.ts`, and wrote 38 reproduction tests in five temporary `__audit_authz_*` files, each run alone. All 38 pass, meaning each hole is confirmed in `convex-test`. The files are deleted from the repo; nothing else in the repo was touched. Copies are in `packages/backend/audit-repros/` (the scratchpad can be cleared). The untracked `__audit_money_*.test.ts` files in `convex/` belong to another reviewer.

Evidence tags: **[T]** reproduced by a passing test, **[R]** verified by reading code, **[I]** inference.

## 1. Session and identity model as it actually works

- **Issuance.** `auth.signInWithEmail` and `auth.signInStaff` look up an existing user by (tenant, email) and issue a session with no password, code, or link. `auth.signInDemo({role})` issues one for the first user in the tenant holding that role; it prefers `isDemo` users but falls back to any real user. The tenant comes from a client-supplied `slug`/`tenantId`, and an unknown slug falls back to the first tenant.
- **Token.** `sess_<time base36>_<two Math.random() chunks>`, stored verbatim in `sessions.token`. It has a fixed 30-day life with no sliding or rotation. `signOut` deletes that one row. There is no revoke-all, no admin revoke, no purge (no crons exist), and no session cap. [T]
- **Validation.** Exactly four functions read a token: `auth.currentUser`, `auth.signOut`, `privacy.exportMyData`, `privacy.deleteMyAccount`. Nothing uses `ctx.auth`; there is no `auth.config.ts`.
- **Authorization.** Every other function identifies the caller by a client-supplied user id (`actorUserId`, `userId`, `agentId`, `driverId`, `actorHostId`, `actorServicerId`, `reporterUserId`). `requireActor` loads that id and checks its roles; it never looks at a session, at `deletedAt`, or at the target's tenant.
- **Client.** The customer app resolves `me` from the token, or from `users.getDemoCustomer` when signed out, then sends `me._id`. The token sits in `localStorage` (`travel-rescue-customer/apps/customer/lib/session.ts:11-17`, `travel-rescue-customer/apps/customer/store/appStore.ts:84`). [R]
- **Trusted from the client:** user ids, tenant selector, the role to impersonate (`signInDemo`), roles to grant (`createUser`), money amounts (reward, tip, refund, capture, coverage cap), target status, seal numbers, photo "ids".
- **Guessability.** Not demonstrated. Convex documents `Math.random()` as a "seeded strong PRNG" with no cryptographic guarantee. [I]

## 2. Inventory

166 public functions (93 queries, 73 mutations, 0 actions) and 5 internal ones (`bootstrap.owner`, `integrations.getSecret`, `nodes.migrateFromSpots`, `seed.reset`, `seed.run`). There are no HTTP routes, webhooks, crons, or scheduler calls.

| Module | Public (q/m) | `requireActor` (client id) | Session token | Owner == client id | No check | Unchecked functions |
|---|---|---|---|---|---|---|
| admin | 38 (25/13) | 34 | 0 | 0 | 4 | holes: `getDemoAdmin`, `overview`, `listReservations`, `getReservation` |
| auth | 6 (2/4) | 0 | 0 | 0 | 6 | `providers` public; 5 session plumbing |
| brandDrop | 2 (1/1) | 1 | 0 | 0 | 1 | public |
| catalogue | 2 (2/0) | 0 | 0 | 0 | 2 | public |
| catalogueAdmin | 11 (3/8) | 10 | 0 | 0 | 1 | `listAddOns` public |
| chat | 2 (1/1) | 0 | 0 | 1 | 1 | hole: `byReservation` |
| config | 2 (1/1) | 1 | 0 | 0 | 1 | `effective` public |
| content | 3 (3/0) | 0 | 0 | 0 | 3 | public |
| driver | 6 (4/2) | 2 | 0 | 0 | 4 | `availableForHire` public; holes: `legQueue`, `getLeg`, `earnings` |
| fulfilment | 14 (4/10) | 7 | 0 | 3 | 4 | holes: `custodyAudit`, `custodyTimeline`, `nodeContext`, `nodeWork` |
| healthcheck | 2 (1/1) | 0 | 0 | 0 | 2 | `ping` public; hole: `record` |
| host | 2 (1/1) | 1 | 0 | 0 | 1 | hole (low): `myHostInfo` |
| markets | 1 (0/1) | 1 | 0 | 0 | 0 | |
| metrics | 1 (1/0) | 0 | 0 | 0 | 1 | hole: `opsSnapshot` (env token, off by default) |
| nodes | 6 (3/3) | 3 | 0 | 0 | 3 | public |
| notifications | 4 (2/2) | 0 | 0 | 0 | 4 | all holes |
| partner | 8 (4/4) | 4 | 0 | 0 | 4 | holes: `queue`, `getJob`, `myProfile`, `earnings` |
| payments | 2 (1/1) | 1 | 0 | 0 | 1 | hole: `lifecycle` |
| payouts | 3 (2/1) | 1 | 0 | 0 | 2 | holes: `listForReservation`, `ratePreview` |
| pricing | 5 (4/1) | 1 | 0 | 0 | 4 | public |
| privacy | 2 (1/1) | 0 | 2 | 0 | 0 | |
| protection | 5 (3/2) | 3 | 0 | 1 | 1 | hole: `myClaims` |
| referral | 2 (1/1) | 0 | 0 | 0 | 2 | holes: `redeem`, `myReferral` |
| regions | 2 (2/0) | 0 | 0 | 0 | 2 | public |
| reports | 3 (1/2) | 2 | 0 | 0 | 1 | hole: `report` |
| reservations | 6 (3/3) | 1 | 0 | 1 | 4 | `priceQuote` public; holes: `createReservation`, `tracking`, `listForUser` |
| reviews | 3 (2/1) | 0 | 0 | 0 | 3 | `listForSubject` public; holes: `rateableForReservation`, `create` |
| safety | 3 (1/2) | 0 | 0 | 0 | 3 | all holes |
| servicer | 5 (3/2) | 2 | 0 | 0 | 3 | holes: `queue`, `getJob`, `earnings` |
| spots | 4 (4/0) | 0 | 0 | 0 | 4 | public |
| storage | 2 (1/1) | 0 | 0 | 0 | 2 | both holes |
| tenants | 2 (2/0) | 0 | 0 | 0 | 2 | public |
| ugc | 2 (0/2) | 0 | 0 | 1 | 1 | hole: `requestShare` |
| users | 5 (4/1) | 0 | 0 | 0 | 5 | holes: `setAvatar`, `getDemoCustomer/Agent/Driver/Servicer` |
| **Total** | **166** | **75** | **2** | **7** | **82** | 28 intentionally public, 5 session plumbing, **49 holes (37 queries, 12 mutations)** |

The "Unchecked functions" column is the list you asked for: anything named as a hole reads or writes private or privileged data with no check; anything marked public is catalogue, supply, theme or quote data. `reservations.cancel` is counted under `requireActor`, but it also accepts owner == client id. The 7 owner-equality functions are `chat.send`, `fulfilment.openByCustomer/startReturn/submitReturn`, `protection.fileClaim`, `reservations.tipDriver`, and `ugc.recordShare`.

## 3. Findings, most severe first

### Critical

**1. Identity is a client-supplied user id, and the ids are published.**
- Where: `travel-rescue-customer/packages/backend/convex/lib/adminAuth.ts:13-37`, `travel-rescue-customer/packages/backend/convex/admin.ts:70-82`, `travel-rescue-customer/packages/backend/convex/users.ts:51-96`
- Scenario: an anonymous caller runs `admin.getDemoAdmin`, gets the admin `_id`, then:
  - reads all 8 accounts with emails via `admin.listUsers`;
  - creates an `owner` and signs in as it;
  - overwrites the payment provider keys and flips the tenant to live;
  - refunds 99,999,999 on a stranger's reservation;
  - rewrites the theme.
- The audit log attributes all of this to "Demo Admin", who never had a session. Provider ids leak the same way (`getDemoAgent/Driver/Servicer`, `driver.availableForHire`, `reviews.rateableForReservation`, chat `senderUserId`, `tracking.moverId`).
- Evidence: [T]
- Fix: resolve the actor only from `ctx.auth` or a validated session inside `requireActor`; delete every identity argument.

**2. Demo sign-in is not limited to demo accounts and has no off switch.**
- Where: `travel-rescue-customer/packages/backend/convex/auth.ts:76`, `travel-rescue-customer/packages/backend/convex/auth.ts:144-159`, `travel-rescue-customer/packages/backend/convex/admin.ts:78`
- Scenario: on a tenant with only real users, `signInDemo({role:"owner"})` returns a 30-day session for the real owner, and `privacy.exportMyData` accepts it. `getDemoAdmin` and `getDemoCustomer` return the real owner's and a real customer's email and wallet balance.
- Evidence: [T]
- Fix: remove these, or gate them behind a deployment flag and `isDemo === true` with no fallback.

**3. 37 unauthenticated queries expose customer PII and operations data.**
- Where: `travel-rescue-customer/packages/backend/convex/admin.ts:86-233`, `travel-rescue-customer/packages/backend/convex/partner.ts:57-86`, `travel-rescue-customer/packages/backend/convex/driver.ts:73-108`, `travel-rescue-customer/packages/backend/convex/chat.ts:19-46`, `travel-rescue-customer/packages/backend/convex/notifications.ts:10-42`, `travel-rescue-customer/packages/backend/convex/fulfilment.ts:334-510`, `travel-rescue-customer/packages/backend/convex/reservations.ts:547-654`
- Scenario: with no token, a caller dumps:
  - every reservation in a tenant, plus the raw reservation document and payment ledger;
  - delivery address, coordinates and pickup QR;
  - the private customer–agent chat;
  - any user's inbox, bookings and wallet;
  - seal numbers and tenant revenue.
- Evidence: [T]
- Fix: add an actor and scope to each; take the tenant from the actor, not from `slug`; return projections instead of `...r`.

**4. Unauthenticated writes on behalf of any user.**
- Where: `travel-rescue-customer/packages/backend/convex/reservations.ts:168-372`, `travel-rescue-customer/packages/backend/convex/chat.ts:48-64`, `travel-rescue-customer/packages/backend/convex/safety.ts:8-39`, `travel-rescue-customer/packages/backend/convex/notifications.ts:44-70`, `travel-rescue-customer/packages/backend/convex/users.ts:13-21`, `travel-rescue-customer/packages/backend/convex/referral.ts:87-153`
- Scenario: an anonymous caller can:
  - book a "paid" reservation as the victim using their wallet (500 → 0);
  - cancel the victim's booking;
  - post in the chat as the customer;
  - insert a block so both parties get `BLOCKED`, or delete a genuine block;
  - mark the inbox read and swap the avatar;
  - redeem a referral code for every user (+1000 each, permanent `referredBy`).
- Evidence: [T]
- Fix: as finding 1, plus ownership checks against the session identity.

**5. Wallet credit can be minted; this survives real auth.**
- Where: `travel-rescue-customer/packages/backend/convex/ugc.ts:12-56` (lines 23, 53)
- Scenario: `requestShare({reservationId, rewardMinor: 100000000})` followed by `recordShare` credits €1,000,000, and the next booking totals 0. There is no completion check and no feature-flag check. A negative reward debits the wallet (500 → −999,500). A legitimately signed-in customer can do this on their own reservation.
- Evidence: [T]
- Fix: drop the argument; take the reward from tenant config; trigger the prompt server-side on completion; enforce a non-negative wallet.

**6. Anonymous callers can drive fulfilment and create "paid" payouts.**
- Where: `travel-rescue-customer/packages/backend/convex/partner.ts:105-136`, `travel-rescue-customer/packages/backend/convex/fulfilment.ts:201-221`, `travel-rescue-customer/packages/backend/convex/reservations.ts:492-545`
- Scenario: using the agent id from `getDemoAgent`, a caller pushes a stranger's order to `completed` (a paid storage payout is created) and dispenses a staged kit using the seal number served by `nodeWork`. Separately, `tipDriver` with 50,000,000 writes a `paid` payout to a driver the caller chose.
- Evidence: [T]
- Fix: finding 1; cap tips and bind them to a real charge; keep payouts `pending` until the provider confirms.

### High (all remain after an identity provider is plugged in)

**7. No tenant check on target ids in `requireActor` mutations.**
- Where: `travel-rescue-customer/packages/backend/convex/admin.ts:235-308`, `travel-rescue-customer/packages/backend/convex/admin.ts:540-548`, `travel-rescue-customer/packages/backend/convex/admin.ts:842-852`, `travel-rescue-customer/packages/backend/convex/payments.ts:114-145`, `travel-rescue-customer/packages/backend/convex/nodes.ts:224-248`, `travel-rescue-customer/packages/backend/convex/pricing.ts:117-144`
- Scenario: staff of tenant B, on tenant A's records:
  - B's admin refunds, captures a deposit, and force-cancels A's reservations; hides A's review; deactivates A's region, which vanishes from A's app;
  - B's merchant zeroes A's component pricing;
  - B's spot owner pauses A's hub;
  - B's driver, agent and servicer complete A's order and job.
- Money actions land in A's audit log under a foreign actor; the region and review changes are logged only in B's log.
- Evidence: [T] for the calls above; [R] for `releaseDeposit`, `decideClaim`, and the remaining fulfilment mutations. `payouts.settle` was accepted cross-tenant but created no rows on that seed reservation.
- Fix: one helper that loads a document and throws unless `doc.tenantId === actor.tenantId`.

**8. Providers act on work not assigned to them, and payouts follow.**
- Where: `travel-rescue-customer/packages/backend/convex/driver.ts:110-165`, `travel-rescue-customer/packages/backend/convex/partner.ts:88-157`
- Scenario:
  - Any driver calls `completeLeg` twice on an unassigned spot-pickup order and gets two paid payouts (700 + 700); the customer can no longer cancel.
  - A rival driver with no provider profile overwrites `deliveryDriverId` and receives the tip and a chat seat.
  - Any agent reassigns a job and writes lat 999 as the live location.
  - Any agent sets a paid booking to `cancelled` through `advanceStatus`: no refund, no deposit release, no stock restore, and the customer's refunding cancel path is dead.
- Evidence: [T]. Provider `status`, `capabilities` and `homeNodeId` are never checked on any write [R].
- Fix: require assignment plus capability and delivery mode; one payout per leg, on the transition; route cancellation through the settlement path.

**9. Replayable and unbounded money writes.**
- Where: `travel-rescue-customer/packages/backend/convex/servicer.ts:79-129`, `travel-rescue-customer/packages/backend/convex/admin.ts:235-259`, `travel-rescue-customer/packages/backend/convex/payments.ts:129`, `travel-rescue-customer/packages/backend/convex/protection.ts:51`
- Scenario:
  - `completeJob` called 25 times on one job produces 25 paid payouts.
  - Refunds of −12,345, 5,000,000 and 5,000,000 on one reservation are all recorded as succeeded.
  - A deposit capture of −999,999 is accepted.
  - `decideClaim` pays 900,000,000 to a wallet using a caller-supplied cap, with no audit row.
  - Fee config accepts 5,000% and negative values.
- Evidence: [T]
- Fix: state guards, idempotency keys, `0 < amount ≤ refundable`, cap from the plan only, bps limited to 0–10000.

**10. A spot owner can self-grant the "trusted" custody tier.**
- Where: `travel-rescue-customer/packages/backend/convex/nodes.ts:184-248`
- Scenario: a spot owner promotes a café it does not own to a trusted assembly/QC hub, and `enqueueAssembly` and `seal` then succeed there. It can also create a new "trusted, platform-owned" node.
- Evidence: [T]
- Fix: put trust-tier and role changes behind an admin-only permission; limit `spots:manage` to nodes the actor owns; audit both.

**11. Tamper evidence is neither recorded nor enforced.**
- Where: `travel-rescue-customer/packages/backend/convex/fulfilment.ts:211-216`, `travel-rescue-customer/packages/backend/convex/fulfilment.ts:279-294`
- Scenario: 20 wrong seal numbers at dispense produce 20 errors, zero custody rows, and no flag, because the insert is rolled back by the throw. The correct number is served by `nodeWork` and `custodyAudit`. A mismatch at return intake is logged but the order still passes QC and completes with `returnCustodyOk: true`.
- Evidence: [T]. For the intake test I reset the seeded kit's state by direct DB write.
- Fix: commit the failed check (return a result instead of throwing); add a blocking flagged state; stop sending expected seal numbers to clients; store photos as validated storage ids.

**12. Integration secrets are XOR-ed with a key that ships in the source.**
- Where: `travel-rescue-customer/packages/backend/convex/lib/secret.ts:6-25`
- Scenario: any reader of the `integrations` table (dashboard, or a `convex export` backup) recovers every key with the committed default. `REBOUND_SECRET_KEY` is not in `.env.example` or any doc. Even with a private key, a known `sk_live_` prefix recovers key bytes.
- Evidence: [T]. The same test confirmed no client-facing read returns ciphertext or plaintext.
- Fix: AES-GCM with a key from the deployment environment, random IV, fail closed if unset.

**13. Access cannot be revoked; erased accounts keep authority.**
- Where: `travel-rescue-customer/packages/backend/convex/privacy.ts:123-131`, `travel-rescue-customer/packages/backend/convex/lib/adminAuth.ts:17-18`
- Scenario: an admin deletes their account; the tombstone keeps its roles, still passes every guard (it created an owner), and `signInDemo` issues a session for "Deleted user". No function changes roles, disables a user, or revokes another user's sessions.
- Evidence: [T] for the tombstone; [R] for the absence of any revoke path.
- Fix: check status in actor resolution; strip roles on erasure; add audited role-edit, disable, and revoke-sessions functions.

**14. No ceiling on granted roles; custom roles can shadow system roles.**
- Where: `travel-rescue-customer/packages/backend/convex/admin.ts:601-630`, `travel-rescue-customer/packages/backend/convex/admin.ts:977-1013`, `travel-rescue-customer/packages/backend/convex/lib/rbac.ts:96-100`
- Scenario: a holder of only `users:manage` creates an owner. `saveRole({key:"customer", permissions:["*"]})` makes every customer a superadmin.
- Evidence: [T]. No API writes `customRoleKeys`, so I assigned the custom role by direct DB write.
- Fix: grant only roles within the actor's own permissions; reject system role names as keys; validate permission strings against the catalogue.

### Medium

**15. The sign-in throttle counts only successes.**
- Where: `travel-rescue-customer/packages/backend/convex/lib/authThrottle.ts:22-35`
- Scenario: 60 failed attempts on one email leave zero rows and are never throttled. `NO_ACCOUNT` versus success is an enumeration oracle. Eight successful sign-ins lock the real user out while the attacker keeps the eight sessions. `signInDemo` is unthrottled.
- Evidence: [T]
- Fix: record attempts in a committed write keyed by IP and identifier; return a uniform error.

**16. Session token hygiene.**
- Where: `travel-rescue-customer/packages/backend/convex/auth.ts:39-60`, `travel-rescue-customer/packages/backend/convex/schema.ts:1249-1258`
- Scenario: a table read or backup yields 30 days of live sessions, because tokens are stored in plaintext. The remaining facts are in section 1.
- Evidence: [T] for storage, expiry and sign-out; guessability [I].
- Fix: move to Convex Auth, or store a hash, use `crypto.getRandomValues`, and add purge and revoke-all.

**17. Tenant is resolved from client input and fails open.**
- Where: `travel-rescue-customer/packages/backend/convex/lib/tenant.ts:34-36`
- Scenario: an unknown slug is served the first tenant, including for sign-in. `tenants.status` is never checked.
- Evidence: [T] for the fallback; [R] for the status.
- Fix: throw on an unknown slug; take the tenant from the actor for anything non-public.

**18. `metrics.opsSnapshot` is open by default and the documented gate cannot work.**
- Where: `travel-rescue-customer/packages/backend/convex/metrics.ts:20-27`, `travel-rescue-internal-ops/src/lib/platformData.ts:255`
- Scenario: all tenants' GMV, take rate and supply counts are readable anonymously unless `OPS_METRICS_TOKEN` is set. The internal-ops console never sends a token, so setting it breaks the console.
- Evidence: [T] for open/closed behaviour; [R] for the client.
- Fix: fail closed; require a staff session with an analytics permission.

**19. File storage is open.**
- Where: `travel-rescue-customer/packages/backend/convex/storage.ts:10-18`
- Scenario: anyone mints upload URLs with no type, size or ownership policy. `setAvatar` accepted a `text/html` blob on another user. Nothing ever deletes a file, and erasure leaves the blob.
- Evidence: [T]. That storage URLs are public and non-expiring is [I].
- Fix: authenticated uploads, a content-type allowlist, an ownership table, delete on replace and erasure.

**20. Reviews are forgeable.**
- Where: `travel-rescue-customer/packages/backend/convex/reviews.ts:132-177`
- Scenario: 200 reviews "by" a victim replace a spot's public review list and inflate its count (3120 → 3320). A low-volume spot drops from 4.9 to 4.3. A new node drops from 5 to 1 after one call, because `subjectType: "spot"` with a node id patches the node.
- Evidence: [T]
- Side bug: the average is re-rounded to one decimal on every write, so subjects with roughly 80 or more ratings never move again.
- Fix: session actor; require a completed reservation involving the subject; one review per reservation and subject; store sum and count.

**21. The merchant role has tenant-wide catalogue write.**
- Where: `travel-rescue-customer/packages/backend/convex/lib/rbac.ts:51`, `travel-rescue-customer/packages/backend/convex/catalogueAdmin.ts:248-273`
- Scenario: an external brand partner sets the operator's add-on price to −5000 and zeroes component pricing for any tier.
- Evidence: [T]
- Caveat: component pricing feeds `pricing.quoteModular` only; the charge path uses the tier daily price, which is tenant-checked.
- Fix: scope merchant writes to the merchant's own brand; add bounds.

**22. Host walk-in self-dealing.**
- Where: `travel-rescue-customer/packages/backend/convex/host.ts:53-145`
- Scenario: a host records a 50-kit "cash" walk-in (14,992,500 minor), advances it alone to `completed`, and receives 2,251,875 minor in paid handler and storage payouts. A user row is created per call.
- Evidence: [T]
- Fix: limits per host, stock decrement, cash reconciliation before payout.

**23. GDPR export and erasure.**
- Where: `travel-rescue-customer/packages/backend/convex/privacy.ts:27-135`
- Scenario: knowing an email is enough to export and delete that account. The export omits claims, reports, chat, referrals and payouts. After erasure the email remains in audit metadata and throttle keys, and claim evidence, report notes and the avatar blob remain.
- Evidence: [T]
- Fix: real auth with re-authentication for delete; complete the cascade; block deletion mid-rental.

**24. Input validation.**
- Where: `travel-rescue-customer/packages/backend/convex/reservations.ts:168-193`, `travel-rescue-customer/packages/backend/convex/chat.ts:49`
- Scenario: `NaN` dates are accepted, which turns tenant revenue and ops-snapshot GMV into `NaN`. A quantity of 1e9 gives a total of 1.46e19. 900,000-character chat, report and review bodies are accepted.
- Evidence: [T]. Convex docs confirm NaN is a valid `v.number()`.
- Fix: shared validators for finite integers, ranges and maximum lengths.

**25. Availability: open inserts plus full-table scans, no rate limiting.**
- Where: `travel-rescue-customer/packages/backend/convex/partner.ts:61`, `travel-rescue-customer/packages/backend/convex/driver.ts:84`, `travel-rescue-customer/packages/backend/convex/admin.ts:90-157`
- Scenario: unlimited anonymous inserts feed queries that `.collect()` whole tables; once Convex read limits are hit, the partner and driver queues and admin lists fail for everyone.
- Evidence: [I]. The inserts are [T]; the limits were not reproduced.
- Fix: indexes and pagination, a rate-limiter component.

**26. Address IDOR and wallet balance leak.**
- Where: `travel-rescue-customer/packages/backend/convex/reservations.ts:177`, `travel-rescue-customer/packages/backend/convex/reservations.ts:114-119`
- Scenario: a caller books with someone else's `deliveryAddressId`, then reads the address back through `tracking`. `priceQuote(userId, applyCredit)` reveals any user's wallet balance.
- Evidence: [T]
- Fix: require `address.userId === actor`; drop `userId` from the quote.

**27. Audit trail gaps.**
- Where: `travel-rescue-customer/packages/backend/convex/admin.ts:48-66`
- Scenario: the recorded actor is whatever id the caller typed, so entries are forgeable. A 900,000,000 wallet credit via `decideClaim` left no audit row [T].
- Unaudited [R]: all of `catalogueAdmin`, `nodes`, `config.setFeatureConfig`, `pricing.setComponentPricing`, `protection.decideClaim`, `payouts.settle`, and all fulfilment, partner, driver, servicer and host writes.
- Fix: audit inside a shared wrapper, filed under the target's tenant.

**28. `reports.resolve` patches a reporter-supplied id.**
- Where: `travel-rescue-customer/packages/backend/convex/reports.ts:64-69`
- Scenario: tenant B's moderator hides tenant A's review through a report filed as a "chat_message".
- Evidence: [T]
- Fix: `normalizeId` for the declared table, plus a tenant check at report time.

### Low

**29. Information leaks.**
- Where: `travel-rescue-customer/packages/backend/convex/lib/rbac.ts:119-121`, `travel-rescue-customer/packages/backend/convex/payouts.ts:122-161`
- Scenario: the `FORBIDDEN` error returns the roles of whichever user id was supplied [T]. Fee rules are readable via `ratePreview`, and discount-code validation is an unthrottled oracle [R].
- Fix: generic errors; gate `ratePreview` to the provider; rate-limit code validation.

**30. Permission mismatches and dead controls.**
- Where: `travel-rescue-customer/packages/backend/convex/config.ts:42`, `travel-rescue-customer/packages/backend/convex/partner.ts:177-200`
- Scenario: deployment config is guarded by `theme:manage` and unaudited [R]. `updateProfile` lets an unvetted agent self-activate with every paid capability and silently drops `homeNodeId` [T].
- Never wired [R]: QR verification (`by_qr` unused), `lockerAccessCode`, `logError` (no callers), `protectionOptIn` (never set, so claims are unreachable in real flows).
- Fix: a dedicated permission with audit; admin approval for capability changes; wire or remove the dead fields.

## 4. Done well

- Seed, reset, first-owner bootstrap, secret read and spot migration are internal-only. [R]
- No client-facing read returns a secret or its ciphertext. [T]
- All 166 functions declare argument validators; there is no `v.any()` in arguments and no hard-coded keys. [R]
- The RBAC library is deny-by-default with a clean permission catalogue. [R]
- `requireActor`-gated list queries scope by the actor's tenant; `updateTier`, `setTierActive`, `addTierItem` and `updateAddOn` do check the target's tenant. [R]
- The state machine is the single source of truth and is enforced on every status write. [R]
- The money engine is pure and clamped; stock decrement is transactional; deposit settlement, claim decisions and party settlement have idempotency guards. [R]
- The privacy endpoints are token-bound, which is the right shape. [R]
- `publicUser` and `publicTenant` omit phone, push tokens and Stripe ids. [R]
- `chat.send` rejects non-participants. [R]

## 5. Not determined or not covered

- Token guessability on the real Convex runtime.
- Rollback-on-throw and cross-table `db.get` were reproduced only in `convex-test`; both match Convex's documented semantics.
- The read-limit denial of service (finding 25) and the public, non-expiring nature of storage URLs.
- The admin, partner, driver and servicer client repos, including how they store tokens and whether theme, logo and photo URLs are rendered unsafely.
- Whether tokens or secrets passed as function arguments appear in Convex dashboard logs.
- I did not run the full suite or typecheck, test each of the 75 `requireActor` functions individually, or read `seed.ts` line by line.
- No HTTP routes, webhooks, crons, actions or auth config exist, so webhook signature and idempotency handling will be entirely new code.
