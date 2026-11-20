# Audit reproductions (November 2026)

Runnable proof for the backend findings in [`docs/AUDIT-2026-11.md`](../../../docs/AUDIT-2026-11.md).
They live outside `convex/` on purpose, so they are not deployed, not type-checked and not part
of `pnpm test`.

| Files | What a result means | State on 2026-11-20 |
|---|---|---|
| `__audit_authz_*.test.ts` (5 files, 38 tests) | Each test performs an attack. **A passing test means the hole exists.** | 38 pass |
| `__audit_money_*.test.ts` (6 files, 72 tests) | Each test asserts the correct behaviour. **A failing test is the bug.** | 69 fail, 3 pass |

## Run them

```bash
cd packages/backend
cp audit-repros/__audit_*.test.ts convex/
npx vitest run convex/__audit_authz     # expect: all pass until the holes are closed
npx vitest run convex/__audit_money     # expect: failures until the bugs are fixed
rm convex/__audit_*.test.ts             # never commit them inside convex/
```

## Use them as regression tests

When a finding is fixed, move its test into `convex/` under a normal name as part of the fix:

- **authz** tests must be inverted first — assert that the call is now rejected.
- **money** tests can be moved as they are; they should simply start passing.

Five money tests encode a policy choice rather than a defect (`T2`, `C2`, `C6`, `W5`, `P6`).
Decide the rule before adopting them.
