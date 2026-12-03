# Resume here — state of the work (2026-12-03)

Read this first when picking the work back up. It says what is done and verified, what is half-done,
and the exact next steps, in order. Everything below is on the `claude/laughing-bell-ll6irr` branch of
each repository; **`main` is still at v0.63.1** and gets the coordinated 0.64.0 release once the last
two items of workstream 1 land (see "Release").

## Done and verified (workstream 1 — identity and access)

| App | State | Proof |
|---|---|---|
| Backend | Every function derives the caller from the session; 38 audit attacks are regression tests | 58 test files, 279 tests, typecheck clean |
| Customer app | Real sign-in, account, security, saved addresses | `apps/customer/e2e/live/journey.cjs` — 34/34 |
| Partner app | Session gate, invitations, typed calls, sealed handover, walk-in, provider profile | `e2e/live/partner.cjs` — 59/59 |
| Driver app | Same shared layer; legs with pay breakdown; paid once | `e2e/live/driver.cjs` — 31/31 |
| Servicer app | Same shared layer; service jobs; quality control | `e2e/live/servicer.cjs` — 32/32 |
| Admin console | Real sign-in; pages guarded by permission (`lib/routes.ts`); invitations; confirmed money actions; account page | `e2e/live/admin.cjs` — 17/17 |

Tooling added: `pnpm api --sync` (typed backend API with exact results, copied to satellites),
`pnpm shared` (translations + the provider apps' shared layer), and `--check` for both.

## Next steps, in order

1. **Internal-ops console (W1.22, also closes W1.18).** `travel-rescue-internal-ops` (Vite). It has
   `src/convexApi.ts` already. Put it behind platform-staff sign-in (`api.auth.ops`; staff are
   invited with `npx convex run bootstrap:invitePlatformStaff '{"email":"…"}'`); `metrics.opsSnapshot`
   already refuses anyone else. Model it on the admin console's `lib/auth.tsx` + `ConsoleGate`.
   Add `e2e/live/ops.cjs`.
2. **Sign-in documentation (task 8).** `docs/SIGN-IN.md` (deployment settings, Google/Apple
   credentials, first owner, invitations), `docs/UPGRADING.md` (what changes for an operator coming
   from 0.63), updates to RUN-LOCAL / SETUP / README / HANDOFF.
3. **Release 0.64.0 (task 4).** Bump versions (customer 0.64.0, partner 0.10.0, driver 0.9.0,
   servicer 0.9.0, admin 0.15.0, ops next minor), CHANGELOGs, `scripts/make-release.sh` ZIPs, fresh
   README screenshots (the journeys write them to `e2e/live/screenshots/`), then fast-forward `main`
   and push in every repo. Tell the owner: Google/Apple sign-in needs credentials as deployment
   settings and a redeploy; Facebook sign-in was dropped; staff come only by invitation.
4. **Small admin follow-ups:** phone-width layout (the sidebar is fixed at 256px); loose `any`
   types left in `catalogue`, `catalogue-manage` and `nodes`.
5. **Workstream 2 onwards**, in the order of `docs/SUPERAPP-REVIEW.md` §6: money and state → settings
   by place (W17) → identity verification, Sumsub first (W16) + payments (W3) → storage vertical
   (W19) → super-app listing (W20) → handbook (W18) as each lands.

## New owner requests (December) — in progress (workstream W21)

- **Websites (W21.1–W21.7)**: first full pass built — both editions, nine pages, 21 generated
  images, reviewable from disk (`docs/previews/website-preview-2026-12-03.zip`, git-ignored).
  Reference: the owner chose the COCO commerce theme; its patterns are written up in
  `travel-rescue-website/docs/DESIGN-BRIEF.md`. Next: refine with the owner's feedback, Rebound-
  specific copy, language switcher, store links, Open Graph image. Review notes: `docs/REVIEW-FOR-FABLE.md`.
  Done since (website 0.6.0-dev.5): spinning offer badge in a true cut-out, counter-running
  marquees, contained auto-advancing kit shelf, 3D content icons, footer bottom bar (region
  picker, legal links, payment tiles — names only until a provider is live), legal pages at
  `#/legal/{privacy,terms,cookies}`, and a phone pass: no sideways overflow at 320/360/375/390/
  414/430px on any page of either edition (audit script idea: walk every route at each width,
  compare `scrollWidth` to the viewport, then capture screen by screen while scrolling).
- **Still to do in W21**: README overhaul in every repo of both editions (W21.8), business
  documents (W21.9), pitch deck and concept PDFs (W21.10) — the owner's story is in `docs/PITCH-BRIEF.md`.

## How to run things in a cloud session

- Backend: `CONVEX_AGENT_MODE=anonymous npx convex dev` in `packages/backend`, then
  `pnpm --filter @rebound/backend dev:env` and `seed`. A fresh container downloads the backend
  binary again; if the download breaks, run it again.
- Do not leave the backend running as a background task: start it, do the work, stop it.
- Never stop processes with `pkill -f <text>` where `<text>` also appears in your own command
  line: it kills the shell running it.
- Journeys: `e2e/live/README.md`.
