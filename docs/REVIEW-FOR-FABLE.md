# Review notes — work done 2026-12-03 (for the weekend review)

This round was done on a smaller model. Review it with fresh eyes before building on it. Below:
what changed, where the risk is, and the edge cases worth trying. Nothing here is known to be
broken — every item passed typecheck and a browser journey — but these are the places a bug
would hide.

## 1. Admin console on real sign-in (`travel-rescue-admin`, branch only)

Files: `lib/auth.tsx`, `lib/routes.ts`, `lib/console.tsx`, `lib/nav.ts`, `lib/useRun.ts`,
`components/ConsoleGate.tsx`, `components/Sidebar.tsx`, `app/(auth)/**`, `app/(console)/**`.

Check:
- **Route ↔ permission map** (`lib/routes.ts`). Each page's permission was taken from
  `docs/API-ACCESS.md`. Verify every query a page makes needs no *more* than the page's permission,
  or the page renders and then throws. Known mixed pages: Fees (rates need `fees:config`, the
  ledger `payouts:manage` — handled), Reservations (refund / deposit / settle buttons follow their
  own permissions — handled), Users (`admin:listRoles` needs `roles:manage`; the custom-role
  list is now only requested with that permission — fixed during this review, not yet covered by
  a journey).
- **`app/(console)/catalogue-manage`, `catalogue`, `nodes`** still contain loose `any` types and
  their own error handling (`nodes` shows `e.data.message`); move them to `useRun` + typed results.
- **Phone width**: the sidebar is fixed at 256px; the console is unusable under ~900px.
- **ConsoleGate redirect**: an account whose role lacks Overview is redirected from `/` to its
  first allowed page. Try a custom role with only `audit:read`.
- After accepting an invitation, the person lands on the last page they tried while signed out
  (stored in localStorage `rebound-admin-next`). Intended, but confirm it can't loop.
- Journey: `e2e/live/admin.cjs` (17 checks). It runs at desktop width only.

## 2. Website rebuild (`travel-rescue-website`, branch only)

Brief: `travel-rescue-website/docs/DESIGN-BRIEF.md`. Two editions from one code base:
`VITE_BRAND=travel-rescue|rebound` → `src/brands/*`. Build: `npm run build` → `dist/<edition>/`
as a single `index.html` + `img/` (opens from disk).

Check:
- **Copy honesty**: reviews, "12 rescue points in Lisbon right now" and the story numbers are
  sample content; the footer says so. Decide whether the public demo should label them inline.
- **Imagery**: 21 images generated in Figma (file "Travel Rescue & Rebound — Website imagery" in
  the Plink Dev team). Full-resolution originals are in `brand-source/` (git-ignored); the site
  uses WebP at 1600/800px. Kit cut-outs (`kit-*-cut.webp`) were made with a flood fill: the gap
  inside the Comfort bag's handles keeps a light grey patch — invisible on light backgrounds,
  visible if a dark background is ever used.
- **Motion**: everything stops under `prefers-reduced-motion` (CSS). The statement paragraph and
  floating band read scroll position — check they don't jank on low-end phones.
- **Accessibility**: modals trap focus and close on Escape; the kit-card "+" buttons reveal a
  panel — check screen-reader announcement; carousels have no live region.
- **Not built yet** (task W21): Rebound-specific copy differences, real store links, cookie notice,
  legal pages, language switcher (shows EN only), an Open Graph image, analytics.
- Fonts load from Google Fonts at runtime; for a production deploy consider self-hosting.

## 3. Shared tooling (`travel-rescue-customer`)

- `scripts/gen-api.mjs` (typed API with results) — the printer gives up on some generic types and
  writes `any`; it reports where. Run `pnpm api` and read its summary.
- `scripts/sync-shared.mjs` — copies over the satellites' files. A satellite-only edit to a shared
  file is silently overwritten on the next sync; `--check` catches drift only if it is run.
- `e2e/live/lib.cjs` — the journeys re-seed the backend (local deployments only — enforced).

## 4. Not started, in order

See `docs/RESUME-HERE.md` (internal-ops sign-in, sign-in docs, the 0.64.0 release) and the task
log's workstream W21 (README overhaul for every repo of both editions, business documents,
pitch deck and concept PDFs).
