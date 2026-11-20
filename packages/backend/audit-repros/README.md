# Audit reproductions (November 2026)

Runnable proof for the backend findings in [`docs/AUDIT-2026-11.md`](../../../docs/AUDIT-2026-11.md).

| Set | What it was | State |
|---|---|---|
| Access (`__audit_authz_*`, 5 files, 38 attacks) | Each test performed an attack; a passing test meant the hole existed. | **Adopted.** All 38 now live in `convex/security.{anonymous,integrity,provider,session,tenant}.test.ts`, run in `pnpm test`, and assert that the attack is refused. The originals are in the git history (`v0.63.1`). |
| Money (`__audit_money_*`, 6 files, 72 tests) | Each test asserts the correct behaviour; a failing test is the bug. | **Still here**, for workstream 2. 69 failed and 3 passed when they were written. |

## The money tests

They live outside `convex/` on purpose, so they are not deployed, not type-checked and not part
of `pnpm test`.

They were written against the backend as it was audited, where a caller named themself with an
argument (`actorUserId`, `userId`, …). That is gone: a caller is now whoever the session says.
So before a money test can run it needs two mechanical changes, made as part of adopting it:

1. build the backend with `seeded()` from `convex/test.setup.ts` instead of `convexTest(schema, modules)`;
2. call functions through a signed-in client — `(await as(t, userId)).mutation(…)` or
   `(await asDemo(t, "admin")).mutation(…)` — and drop the identity argument.

`convex/security.integrity.test.ts` shows the pattern.

When a finding is fixed, move its test into `convex/` under a normal name as part of the fix; it
should simply start passing.

Five money tests encode a policy choice rather than a defect (`T2`, `C2`, `C6`, `W5`, `P6`).
Decide the rule (`docs/POLICIES.md`) before adopting them.
