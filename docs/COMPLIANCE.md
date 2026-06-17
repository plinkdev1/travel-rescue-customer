# Compliance & data protection

How the platform meets data-protection and trust obligations, mapped to the code. **This is an
engineering reference, not legal advice** — the legal copy (`legal/TERMS.md`, `legal/PRIVACY.md`) is a
DRAFT and must be reviewed by a lawyer before launch (deposits, damage waivers, and GDPR are sensitive).

## Data-subject rights (GDPR Ch. III)
| Right | Where | Notes |
|---|---|---|
| **Access / portability** | `privacy.exportMyData` (token-auth) | returns the user's rows (profile, addresses, reservations, payments, reviews, favourites, notifications, blocks) as JSON |
| **Erasure** | `privacy.deleteMyAccount` | deletes personal rows, scrubs authored chat, leaves an **anonymised tombstone** so financial reservations/payments stay intact (legal-basis: record-keeping) |
| **Rectification** | profile/admin mutations | standard updates |
| **Objection / restriction** | `marketingOptIn`, block-guard | opt-out + user blocking |

## Data minimisation & lawful basis
- Collect only what the rescue flow needs (identity, address for delivery, payment ref). No special-category data.
- Aggregate metrics (`metrics.opsSnapshot`, `admin.metricsWindowed`) carry **no PII** — counts/sums only.
- Retention: anonymised tombstone for financial integrity; otherwise erase on request.

## Security controls
- **RBAC** (`lib/rbac` + `requireActor`) gates every privileged function server-side; the UI hiding is cosmetic.
- **Append-only `auditLogs`** records privileged actions; **`errorLogs`** for observability.
- **Secrets** (`integrations`) are encrypted at rest (`lib/secret`) and read only via the `integrations.getSecret` **internalQuery** — never returned to a client (client reads are masked).
- **Trust boundary:** secrets / cascades / first-owner bootstrap are `internal*` (not client-callable).
- **Abuse:** block-guard (no chat between blocked users), auth rate-throttle, report→moderation with a hidden/withheld flag, chat state-gate. Add **CAPTCHA (Turnstile)** + real auth before public sign-up.
- **`metrics.opsSnapshot`** is gated by `OPS_METRICS_TOKEN` for non-local use (see SETUP §9).

## Money & consumer protection
- The platform **never custodies funds** — Lemon Squeezy (MoR) / Stripe / PayPal rails; **exactly one active provider** per tenant (`assertSinglePaymentProvider`).
- Deposits are **authorisation holds**, captured only for damage/loss per the custody chain.
- **Kit Protection** is a damage waiver and **Rescue Guarantee** a discretionary, self-funded service guarantee — **explicitly NOT insurance** (`isInsurance:false`). ⚠️ Confirm per-market whether the waiver must be licensed/structured as insurance, and consumer-rental/withdrawal rights, before charging.

## Advertising & data (revenue layer)
- Sponsored placements / offers are **advertising** and must be clearly **labelled**.
- The insights/follow-up-offer revenue rungs require **consent-based, anonymised** data only.

## Before production (checklist)
- [ ] Legal review of TERMS/PRIVACY + the Kit Protection structure (insurance?) per market.
- [ ] CAPTCHA + real auth (OAuth/Email-OTP) on the auth surface.
- [ ] Gate `metrics.opsSnapshot` (`OPS_METRICS_TOKEN`) + host internal-ops privately.
- [ ] DPA with processors (Convex, payment provider, Resend, maps); records of processing.
- [ ] Cookie/consent + disclosure copy for any ad/insights features.
