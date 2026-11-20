# @rebound/api — the backend contract for the other repositories

`convexApi.ts` describes every function a client may call: its name, whether it is a query,
mutation or action, the exact arguments it takes **and the exact shape of what it returns**. It is
**generated** from the backend's source and imports nothing but `convex`, so a repository that does
not contain the backend can carry a copy and have its calls — and every field it reads from a
result — type-checked.

```ts
import { api } from "./convexApi";            // in a satellite: lib/convexApi.ts
const jobs = useQuery(api.partner.queue, {}); // a wrong or missing argument is a compile error
jobs?.[0].earningsMinor;                      // …and so is a field the backend does not return
```

## Regenerate

```bash
pnpm api            # writes packages/api/convexApi.ts
pnpm api --sync     # …and copies it into every satellite repository checked out next to this one
pnpm api --check    # fails if this file, or a satellite's copy, is out of date (for CI)
```

Nothing has to be running: the generator loads the backend with the TypeScript compiler
(`scripts/gen-api.mjs`) and writes each type out in full. Run it after adding or removing a backend
function, or changing what one takes or returns. Then run `typecheck` in each satellite — the
compiler lists every screen the change affects.

It reads the function list from `packages/backend/convex/_generated/api.d.ts`, which `convex dev`
keeps current. If a new module is missing there, the generator stops and says so.

## What it carries, and what it leaves out

- **Public functions only.** Internal functions are not a client's business and are not listed.
- **Document ids** are `Id<"table">`; everything else is plain structural TypeScript. No schema,
  no table definitions and no backend file is referenced.
- A value the backend may leave undefined is written as an optional field, because that is what
  arrives on the wire.

## Where this is going

Workstream 4 ("one source of truth") turns this file into a published package together with the
design tokens and the translations, so the satellites depend on a version instead of holding
copies. Until then `pnpm api --check` is what keeps the copies honest.
