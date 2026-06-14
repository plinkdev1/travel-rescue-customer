# New-session prompts (copy-paste)

Paste **Prompt A** into a freshly-started Claude Code session (one that has Convex egress).
Use **Prompt B** to resume any later session. Keep them in sync with `HANDOFF.md`.

---

## Prompt A — kickoff / take-over

```text
You are taking over development of "Travel Rescue", a 3-repo product ecosystem already in
progress (the inverse of luggage-storage platforms: on-demand rental of pre-packed emergency "rescue kit"
bags for travellers). Work autonomously (yolo): commit to the feature branch
`claude/laughing-bell-ll6irr` AND fast-forward `main` and push it as you go. Don't ask
permission for routine steps; only stop for genuinely irreversible or ambiguous calls.

Repos (already cloned; GitHub org plinkdev1):
- travel-rescue-customer  ← CANONICAL: owns + deploys the Convex backend, publishes
  @rebound/api. START HERE.
- travel-rescue-partner   ← Expo agent/spot app (satellite client).
- travel-rescue-admin     ← Next.js admin + merchant web (satellite client).

FIRST, in travel-rescue-customer, read in this order before doing anything:
HANDOFF.md, CLAUDE.md, ROADMAP.md, CONTEXT.md, and the screens in demodocs/ (the luggage-storage platforms
reference — match its layout/feel exactly, without copying its IP). They hold the full
plan, conventions, locked decisions, and current state. Current state: Phase 0 backend is
built and verified offline (convex-test, 33 tests green); the live deploy, Convex Auth, and
all app UI are still to do.

THEN:
1. pnpm install; verify offline green: pnpm --filter @rebound/backend typecheck && test.
2. Confirm egress: curl -s -o /dev/null -w '%{http_code}' https://version.convex.dev  (want 200).
3. Live backend (anonymous, no account): cd packages/backend &&
   CONVEX_AGENT_MODE=anonymous npx convex dev --once   (it regenerates convex/_generated — expected;
   stop hand-maintaining the shim afterwards).
4. Seed: npx convex run seed:run  → confirm Lisbon + London populate.
5. Continue per ROADMAP.md: finish Phase 0 (Convex Auth — Google/Apple/Facebook/email +
   one-tap demo login), then Phase 1 (customer app: theme provider from tenant config,
   splash, onboarding, map home + booking funnel) at luggage-storage platforms design parity. Then Phases 2–6.

Working agreement (full detail in CLAUDE.md / HANDOFF.md):
- Money = integer minor units + currency, never floats (lib/money.ts).
- Reservation status only via lib/reservationStateMachine.ts (assertTransition + timeline).
- Payments: exactly ONE active provider per tenant (Lemon Squeezy = Merchant of Record by
  default; Stripe/PayPal optional). Never two providers. All API keys live in the
  integrations table / Admin tab, never in code.
- Full RBAC enforced server-side (lib/rbac.ts, requirePermission).
- Complete white-label: apps read brand (colours/type/buttons/logo/splash/favicon) from
  tenants.theme at runtime; @rebound/ui holds the defaults.
- Onboarding + replayable guided tours are content-driven (onboardingSlides / tours tables).
- Fictional brand names only; mirror luggage-storage platforms feel, never its logo/photography/trademarks.
- Keep tests + typecheck green; add each new Convex module to the API.
- Every push: bump semver in root package.json, run `pnpm release` (versioned ZIP — deliver
  it to me), capture UI screenshots with Playwright (Expo web export / Next.js) once UI
  exists and embed them in the READMEs, and give a clear TLDR that calls out anything I must
  do. Push to the feature branch AND main.

Start now: read the docs, bring up the live backend + seed, then proceed. Give me a short
plan + TLDR as you go, and a versioned ZIP + screenshots on each push.
```

---

## Prompt B — resume a later session

```text
Resume Travel Rescue development. In travel-rescue-customer, re-read HANDOFF.md + ROADMAP.md +
CHANGELOG.md to see where we are, bring up the live backend
(CONVEX_AGENT_MODE=anonymous npx convex dev --once; npx convex run seed:run if empty),
confirm tests + typecheck are green, then continue the next pending item in ROADMAP.md under
the same working agreement (yolo, push branch + main, versioned ZIP + Playwright screenshots
each push, clear TLDRs). Tell me the plan and proceed.
```
