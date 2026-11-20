> Detailed reviewer report, part of the **November 2026 audit** — see [`../AUDIT-2026-11.md`](../AUDIT-2026-11.md) for the summary and the plan.
> Paths are relative to the folder that holds all the repos. Findings marked as fixed in the summary are kept here unedited as the record of what was found.

The six temporary tests are copied to the scratchpad (byte-identical) and deleted from the repo; `git status` is clean. I did not re-run the existing 180-test suite or the typecheck — only my own files.

## Saved reproductions

To reuse, drop them back into `travel-rescue-customer/packages/backend/convex/` (they use relative imports) and run each with `pnpm --filter @rebound/backend exec vitest run convex/<file>`.

- `packages/backend/audit-repros/__audit_money_wallet.test.ts` (W1–W5)
- `packages/backend/audit-repros/__audit_money_payouts.test.ts` (P1–P9)
- `packages/backend/audit-repros/__audit_money_deposit.test.ts` (D1–D11)
- `packages/backend/audit-repros/__audit_money_inventory.test.ts` (I1–I10)
- `packages/backend/audit-repros/__audit_money_time.test.ts` (T1–T3, C1–C6, F1–F4)
- `packages/backend/audit-repros/__audit_money_misc.test.ts` (M1–M8)

Each test asserts the correct behaviour, so a failure is the reproduction: 69 fail, 3 pass (T1b, F1, F2). Five encode a policy choice you may want to restate before using them as regressions: T2, C2, C6, W5, P6. The same folder also holds `__audit_authz_*` files that are not mine.

Tags below: **[TEST id]** = reproduced by a failing assertion in the saved files; **[READ]** = verified by reading code; **[INFER]** = inference.

## Flow as the code implements it

- **Booking + "payment" (one mutation).** `reservations.priceQuote` previews; `reservations.createReservation` recomputes server-side with `lib/pricing.computeQuote`. Currency comes from the spot's region, or the tenant's first active region. It decrements `spots.capacity` for `spot_pickup` only and inserts the reservation directly as `confirmed`. Payment is `lib/paymentAdapter.runPaymentOp`, a pure function returning a mock reference, plus two `payments` rows: `rental` succeeded and `deposit_hold` pending. It then redeems the code and debits the wallet. `host.createWalkInReservation` does the same with `cash` rows and no stock decrement.
- **Fulfilment — two flows on the same table.**
  - Legacy: `partner.acceptJob` / `partner.advanceStatus` (any legal target state) and `driver.acceptLeg` / `driver.completeLeg` (one payout row per leg, inserted as `paid`).
  - Sealed v2: `fulfilment.enqueueAssembly` → `seal` → `stage` → `dispense` → `openByCustomer` → `startReturn` → `submitReturn` → `receiveAtNode` → `qcOpen` → `qcComplete` (pass → `completed`, fail → `disputed`).
- **Settlement.** Reaching `completed` through `fulfilment.advanceReservation` or `partner.advanceStatus` calls `payouts.settleReservationParties` (handler, returner, storage on gross `rentalMinor`, rows inserted as `paid`) and `referral.creditReferrerOnFirstCompletion`. `servicer.completeJob` pays the servicer; service jobs exist only in the seed.
- **Deposit and refunds.** `reservations.cancel` (pre-dispense states only) is the only automated refund and deposit release. Otherwise `payments.captureDeposit`, `admin.releaseDeposit` and `admin.refundReservation` are manual, and `admin.overrideStatus` changes status with no side effects.
- **Absent.** No actions, no scheduler, no `crons.ts`, no webhooks.

## Findings, most severe first

### Critical

1. **Any customer can mint wallet credit.** `travel-rescue-customer/packages/backend/convex/ugc.ts:13,23,37-55`. `requestShare` takes the reward amount from the caller with no auth; `recordShare` pays it on a reservation in any status. One confirmed booking yielded +5,000,000 minor, and a Luxury booking with protection (20,990) then charged 0 to the card. Without tampering, three book → share → cancel cycles were charged 11,970, refunded 11,970, and kept +1,500 credit. **[TEST W1, W1b, W2]** Fix: server-defined reward, require `completed`, claw back on refund.

2. **Driver leg functions pay any driver for any reservation.** `travel-rescue-customer/packages/backend/convex/driver.ts:22-24,110-165`. There is no check of fulfilment mode, assignment, capability or provider status. **[TEST P2, P3, P4, M7]**
   - A second tap on `completeLeg` after delivery is read as a pickup leg: second payout (700 + 700) and the rental jumps to `return_initiated`.
   - A driver completed a `spot_pickup` booking: status `active`, 700 paid.
   - A driver with `status: "pending"` and no capabilities took over an accepted leg and was paid.
   - A driver attached to a completed reservation and received the later tip.
   - Fix: explicit `legType` argument, assigned-driver and state checks, one payout per reservation and role.

3. **A payee can complete a booking and trigger their own payout.** `travel-rescue-customer/packages/backend/convex/partner.ts:105-136`. Anyone with `orders:fulfil` can walk any reservation `confirmed → active → return_initiated → returned → completed`. A spot owner did this to a future-dated Luxury booking with no kit and zero custody events, and was paid 10,495 + 700. **[TEST P7]** Fix: one transition function that owns side effects, per-role target states, completion only via QC or admin.

4. **`servicer.completeJob` pays on every call.** `travel-rescue-customer/packages/backend/convex/servicer.ts:79-129`. Three calls on one job produced payouts of 718, 718, 718. **[TEST P1]** Fix: status guard plus one payout per job.

5. **Refunds are unbounded.** `travel-rescue-customer/packages/backend/convex/admin.ts:235-259`. No cap, no link to the charge, negatives accepted, and cancel does not see earlier refunds. A 3,990 charge was refunded 1,011,969 across four rows; −5,000 was accepted. **[TEST D2, D2b]** Fix: refundable = charged − refunded, reject outside (0, refundable].

### High

6. **Switching an integration to live records success with no provider call.** `travel-rescue-customer/packages/backend/convex/lib/paymentAdapter.ts:81-99`, `travel-rescue-customer/packages/backend/convex/payments.ts:39`. With a live key set, the booking is `confirmed`, the timeline says "Payment authorised" and the rental row is `succeeded` with a non-test reference. `liveCallRequired` and `nativelySupported` are never read. **[TEST D7]** Fix: refuse live mode until an action + webhook path exists.

7. **Other cancel and complete paths skip the money effects.** `travel-rescue-customer/packages/backend/convex/partner.ts:111-115`, `travel-rescue-customer/packages/backend/convex/admin.ts:294-308`. **[TEST D6, D6b, D6c]**
   - Agent → `cancelled`: no refund, hold still pending, stock 2 → 1 not restored, and the customer's own cancel is then rejected because the state is terminal.
   - Admin override → `cancelled`: same.
   - Admin override → `completed`: zero payouts.

8. **The deposit is never released on completion.** `travel-rescue-customer/packages/backend/convex/fulfilment.ts:320-322`, `travel-rescue-customer/packages/backend/convex/payments.ts:114-145`. **[TEST D1, D5, D5b]**
   - After QC pass the timeline says "deposit released" but the ledger still shows the 5,000 hold pending.
   - A partial capture of 1,000 leaves 4,000 that cannot be released (`DEPOSIT_ALREADY_SETTLED`).
   - A capture of −100 is accepted.
   - Capture has no status gate. **[READ]**

9. **The stock counter only goes down.** `travel-rescue-customer/packages/backend/convex/lib/inventory.ts:17-48`, `travel-rescue-customer/packages/backend/convex/host.ts:110-141`. **[TEST I1, I2, I2b, I5c]**
   - Completed rentals never restock: availability went 2, 1, 0, then `NO_CAPACITY`.
   - Walk-ins do not decrement, but cancelling them restores: 3 → 3 after five walk-ins → 8 after cancelling them.
   - Delivery and locker bookings allocate nothing.
   - No mutation edits capacity, and the counter ignores dates. **[READ]**
   - Fix: derive availability from kits and date overlap, or record an allocation flag per reservation.

10. **Booking is not idempotent.** `travel-rescue-customer/packages/backend/convex/reservations.ts:168-353`. Two identical calls made two reservations, took stock 2 → 0 and charged 7,980. **[TEST I4]** The provider key is a random QR per call (line 265). The app has no in-flight guard and swallows errors, showing "reserved" regardless (`travel-rescue-customer/apps/customer/app/book.tsx:186-212`). **[READ]**

11. **Booking inputs are unvalidated.** `travel-rescue-customer/packages/backend/convex/reservations.ts:172-193`, `travel-rescue-customer/packages/backend/convex/catalogueAdmin.ts:85,270`. **[TEST I5a–e, M3]**
    - End before start is billed as one day; a start date of 1970 is accepted.
    - 100 years × 1,000 Luxury kits is accepted: total 364,817,500,600, deposit 30,000,000.
    - `NaN` / `Infinity` dates are stored and `totalMinor` becomes `NaN` (in convex-test).
    - An inactive tier, a paused spot and a deleted user id are all accepted.
    - `updateTier` saved −1995.5, which produced a booking total of −3,991.

12. **Cancellation is not priced from the snapshot, and same-day bookings cannot be cancelled free.** `travel-rescue-customer/packages/backend/convex/reservations.ts:376-389`, `travel-rescue-customer/packages/backend/convex/lib/money.ts:57-61`. **[TEST D8, D8b, D9, T3]**
    - It uses the tier's current price. Rental 7,980 with 2 of 4 days elapsed should retain 3,990; after a price cut it retained 200, after a rise 7,980.
    - Elapsed days count from `startAt`, not handover. A booking for today, cancelled seconds later with no kit, is charged 1 of 1 day and refunded 0.

13. **Refunds and releases go to the currently active provider, not the one that charged.** `travel-rescue-customer/packages/backend/convex/reservations.ts:412-454`. After switching to Stripe, a Lemon Squeezy charge was refunded and released via Stripe. A cash walk-in was refunded 3,990 and released 5,000 via Lemon Squeezy. The host cannot cancel their own walk-in (`reservations:write` is admin-only). **[TEST D3, D4]**

14. **Paid Kit Protection cannot be claimed; approved claims are uncapped per reservation.** `travel-rescue-customer/packages/backend/convex/protection.ts:25,50-64`. A booking charged 1,000 for the waiver, but `protectionOptIn` is never set, so the claim fails with `NO_PROTECTION`. Three approved claims on one reservation paid 3,000,000 against a 1,000,000 cap. **[TEST W3, W4]** Approval pays the claimed amount as wallet credit and is not connected to deposit capture. **[READ]**

15. **Currencies are mixed 1:1.** `travel-rescue-customer/packages/backend/convex/schema.ts:285,436-437`, `travel-rescue-customer/packages/backend/convex/reservations.ts:27-47,196-216,241`. Tiers, wallet credit and fee constants carry no currency. **[TEST C1–C5]**
    - The same tier is 3,990 EUR in Lisbon and 3,990 GBP in London.
    - A 500 EUR fixed code takes 500 off a GBP quote.
    - 500 EUR of wallet credit is spent on a GBP booking.
    - A 1,500 EUR add-on is added as 1,500 to a GBP quote.
    - `admin.metricsWindowed` reports 3,990 EUR + 3,990 GBP as 7,980.

16. **Payouts can exceed both the rental and what was collected.** `travel-rescue-customer/packages/backend/convex/payouts.ts:48-70`, `travel-rescue-customer/packages/backend/convex/admin.ts:643-651`. **[TEST P5, P6, P9]**
    - Fee config is unvalidated and the `overAllocated` flag is ignored: rental 3,990 → payouts 7,382.
    - Payouts use gross rental: a 100% code gave the customer a 0 charge and partners 5,395.
    - On a cash walk-in the host keeps 5,990 cash and is paid a further 1,099; nothing records what the host owes.
    - Rates are read at settlement, not frozen at booking. **[READ]**

17. **Nothing is scheduled, and there are no late fees.** **[READ]** There is no expiry for unpaid or no-show bookings, no overdue detection, no automatic deposit release, and no handling for a kit that is never returned (the reservation stays `active` forever). Return date is never compared with `endAt`, so a one-day booking returned after 30 days costs one day.

### Medium

18. **Disputes are not a real state.** `travel-rescue-customer/packages/backend/convex/payouts.ts:83`, `travel-rescue-customer/packages/backend/convex/fulfilment.ts:313-329`. `payouts.settle` pays out while `disputed` (599 + 200). A failed QC is flipped to `completed` by calling `qcComplete(passed: true)` again. A QC fail creates no service job and takes no deposit action. **[TEST P8, M6, I10]**

19. **Custody evidence is lost or ignored.** `travel-rescue-customer/packages/backend/convex/fulfilment.ts:212-216,248-249,288-292,308`. **[TEST I6, I6b]**
    - A seal mismatch at dispense logs the event and then throws, so the event is rolled back and the reservation is not flagged.
    - The server-issued return seal is not stored; a made-up number was accepted, receive reported `mismatch`, and the reservation still completed with `returnCustodyOk: true`.
    - The QC hop hard-codes integrity `ok`. **[READ]**

20. **Kit assignment is inconsistent.** `travel-rescue-customer/packages/backend/convex/fulfilment.ts:110-133`, `travel-rescue-customer/packages/backend/convex/partner.ts:117-120`. **[TEST I3, I7, I8, I8b, I9]**
    - Cancelling after assembly leaves the kit `sealed_staged` and assigned, with the job still open.
    - `enqueueAssembly` accepts a second kit, a Luxury SKU on an Essentials booking, and a cancelled reservation.
    - A quantity-2 booking tracks one kit.
    - Legacy `advanceStatus` on a sealed-flow rental sets the kit to `out`; `submitReturn` then throws a `TypeError` and the rental is stuck in `return_initiated`.
    - Kits are never reused, and instant mode has no mutation (the seed links kits by hand). **[READ]**

21. **Amount charged can differ from amount quoted.** `travel-rescue-customer/packages/backend/convex/reservations.ts:226-231,339`. An exhausted code is dropped silently (quoted 1,995, charged 3,990); a tier price change is charged silently (3,990 → 9,990). One user burned a 3-use code with three free book-and-cancel cycles. **[TEST M1, M1b, M2]**

22. **Distance pay and tips are unbounded.** `travel-rescue-customer/packages/backend/convex/driver.ts:27-35,149-160`, `travel-rescue-customer/packages/backend/convex/reservations.ts:492-545`. Another user's address in Sydney was accepted and the driver was paid 1,963,631 on a 4,590 booking. A 10,000,000 tip on a cancelled booking was accepted and paid. A customer can name themselves as the delivery driver. **[TEST M5, M4, M4b]** Latent today: no mutation creates addresses.

23. **Referral rewards leak.** `travel-rescue-customer/packages/backend/convex/referral.ts:36-128`. An account with a prior completed rental still gets the 1,000 referee credit. The referrer kept 1,000 after the referee's booking (995 by card) was forced to `completed` by staff and fully refunded. **[TEST W5, M8]** Double-crediting itself is correctly prevented.

24. **The October clock change adds a billable day.** `travel-rescue-customer/packages/backend/convex/lib/money.ts:46-49`. The app sends device-local midnights. Sat 24 → Mon 26 Oct 2026 in Lisbon is 49 hours, billed as 3 days (5,985) instead of 2 (3,990). **[TEST T1]** Also, tapping Mon+Tue bills the same single day as Mon alone — a product question. **[TEST T2]**

25. **Modular pricing is quote-only.** `travel-rescue-customer/packages/backend/convex/pricing.ts:23-56`. Nothing ever writes `pricingV2`, `componentChoices` or `protectionOptIn`; the app's "Reserve" button on that screen only navigates (`travel-rescue-customer/apps/customer/app/kit.tsx:172`). `travel-rescue-customer/docs/TECHNICAL-REFERENCE.md:88-90` says these are frozen at creation. **[READ]** `NaN` days produce a `NaN` total. **[TEST F4]**

26. **Reports are wrong.** `travel-rescue-customer/packages/backend/convex/admin.ts:100-101,143,666,894`. **[TEST D10, D11]**
    - Revenue ignores refunds: 30,361 → 34,351 after a fully refunded booking.
    - "Deposits held" still counts cancelled bookings: 23,000 → 28,000.
    - Payout totals, the brand share and `opsSnapshot` GMV sum across currencies. **[READ]**
    - Partner earnings show a hard-coded 20% that no payout row ever pays (`travel-rescue-customer/packages/backend/convex/partner.ts:28,213`). **[READ]**

27. **The wallet has no ledger.** `travel-rescue-customer/packages/backend/convex/schema.ts:285,797-831`. The balance is a bare counter; booking debits and cancel credits write no row, so it cannot be reconciled. **[READ]**

### Low

28. **Dead and looping states.** `travel-rescue-customer/packages/backend/convex/lib/reservationStateMachine.ts:37-54`. **[READ]**
    - `dispensed` needs a customer tap to become `active`, which a phone-less walk-in cannot make.
    - `returned_sealed` has no exit if the kit is lost before QC.
    - `returned ↔ disputed` can ping-pong, growing the timeline without bound.
    - `pending_payment` is never used.

29. **Smaller items.** **[READ]**
    - `partner.updateProfile` drops `homeNodeId` (`travel-rescue-customer/packages/backend/convex/partner.ts:186-197`).
    - The `lockerCode` argument is unused.
    - QR and pickup codes are never checked server-side.
    - Brand share is configured but never paid.

30. **Access control turns into money problems.** Every mutation trusts a client-supplied user id. A caller can spend another user's wallet, cancel their booking, or set themselves as referrer for any account. Details are in the separate audit. **[READ]**

## What will bite when real capture is added **[INFER unless noted]**

- **Money moves inside mutations.** A real charge needs an action and a webhook, so bookings must start in `pending_payment` with held stock and an expiry. Nothing handles that state today.
- **Idempotency keys.** One key (the QR) is reused for charge, hold, refund, release and capture. Admin refunds and tips put a timestamp in the key. **[READ]**
- **`payments` shape.** No idempotency field, no webhook event table, no link from refund to charge, no refunded or disputed status, no fee or tax fields. `by_provider_ref` is never read and `depositHoldId` is never written. **[READ]**
- **Deposits.** The code's own capability table says Lemon Squeezy has no deposit holds and no marketplace payouts. I also believe it restricts physical goods — check with them. Card holds typically expire in about a week, and rental length is unbounded.
- **Payouts.** Rows are inserted as `paid`, with no transfer id, batch, reversal type or payout account. **[READ]**
- **Failed refunds.** `cancelled` is terminal and is set before money moves, so a failed provider refund has no retry path. **[READ]**

## Scale risks

| Table | Query | Problem |
|---|---|---|
| `reservations` | `driver.legQueue` (`driver.ts:84`), `driver.availableForHire` (`:188`), `partner.queue` (`partner.ts:61`), `admin.overview` (`admin.ts:90`), `admin.listReservations` (`:157`), `admin.brandPortal` (`:891`) | Full-table collect across all tenants, filtered in memory, 4–8 extra reads per row; every reservation write re-runs each subscriber |
| `payments` | `admin.overview` (`admin.ts:94`) | Full-table collect |
| `custodyEvents` | `fulfilment.custodyAudit` (`fulfilment.ts:338`) | Full scan; no tenant index |
| `reservations`, `users`, `spots` | `metrics.opsSnapshot` (`metrics.ts:32-38`) | Collects everything for every tenant in one query |
| `reservations` | `admin.metricsWindowed` (`admin.ts:138`) | Window read across all tenants, then filtered |
| `reservations` by user / agent | `reservations.listForUser` (`reservations.ts:626`), `referral.ts:54` (inside completion), `partner.earnings` (`partner.ts:205`) | Unbounded, plus per-row reads |
| `users` by tenant | `users.ts:55-90`, `auth.signInDemo` (`auth.ts:149`), `driver.ts:176`, `admin.ts:74,107` | Loads every user, including walk-in guests, to find one |
| `payouts` | `admin.listPayouts` (`admin.ts:657`), driver and servicer earnings | Unbounded |
| `physicalKits`, `assemblyJobs` | `fulfilment.nodeWork` (`fulfilment.ts:442,491`) | A new kit row per assembly, never removed |
| `reviews` | `spots.get` (`spots.ts:163`), `reviews.listForSubject` (`reviews.ts:23`) | Collects all, then slices 10–20 |
| `notifications` | `notifications.ts:13,36,56` | Never pruned; `markAllRead` patches all in one transaction |
| `chatMessages` | `chat.byReservation` (`chat.ts:26`) | Unbounded, one read per message |
| `serviceJobs` | `servicer.queue` (`servicer.ts:46`) | No tenant field; reads all tenants |
| `sessions`, `authAttempts` | — | Never pruned (no cron) |

All paths in the table are under `travel-rescue-customer/packages/backend/convex/`. From memory, Convex caps a function at roughly 32,000 documents scanned and 16 MiB read; check current docs. Every booking also patches the `spots` document, which holds capacity and rating, so it invalidates the region's map subscriptions.

## Done well

- The pricing, fee, money, custody and state-machine engines are pure and tested. Random checks of `computeQuote` and `computeCancellationSettlement` (20,000 cases each) found no rounding or conservation errors. **[TEST F1, F2]**
- The server recomputes the price at booking and trusts no client amount.
- Every status patch goes through `assertTransition` with a timeline entry; I found no direct status patch.
- All 150 `withIndex` call sites have a matching index (static check).
- `settleReservationParties`, deposit capture versus release, referral crediting and code redemption are idempotent or atomic.
- No unbounded arrays inside documents in normal operation.

## Not determined or not done

- **Real Convex versus convex-test.** I could not confirm real Convex stores `NaN` / `Infinity` for `v.number()` (convex-test does). Concurrency behaviour is reasoned, not tested, because convex-test runs serially.
- **Client apps.** I read only the customer app's booking and kit screens, not the partner, driver, servicer or admin apps.
- **Backend files not read.** `lib/geo.ts`, `lib/featureFlags.ts`, `regions.ts`, `tenants.ts`, `bootstrap.ts`, `integrations.ts`, `storage.ts`, `reports.ts`, `safety.ts`. I did not check the distance formula behind driver pay.
- **Reading-only, no test.** Timeline ping-pong, the 20% partner earnings mismatch, the `homeNodeId` loss, and that `createReservation` ignores the tenant's fulfilment-mode and feature settings.
- **Policy questions for the owner.** Day-count convention (T2), no-show charging (D9, T3), who funds discounts (P6), returner currency (C6), referee eligibility (W5).
