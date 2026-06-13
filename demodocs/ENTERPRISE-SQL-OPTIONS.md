# Enterprise & SQL / Postgres Integration Options

> **Suggested location:** `docs/ENTERPRISE-SQL-OPTIONS.md`
> **Audience:** developers extending the ecosystem, and technical stakeholders evaluating it.
> **Status:** reference architecture. Convex remains the default backend; Postgres is added only when a specific requirement justifies it.

---

## TL;DR

The app runs on **Convex** (reactive backend + database) by default, and Convex covers the vast majority of needs. When a deployment genuinely requires **SQL / Postgres**, it can run **alongside or underneath Convex** in one of three patterns. Pick the pattern by the *driver*, not by preference — and don't add Postgres unless there's a real driver, because every extra system multiplies operational load across the white-label fleet.

---

## When you actually need Postgres

Reach for one of the patterns below only if a deployment has one of these drivers:

- **Existing relational systems** — the client already runs Postgres/MySQL and needs the app to read/write that data.
- **Analytics / BI / warehouse** — a data team needs app data in their warehouse for reporting, dashboards, or ML.
- **Compliance / data ownership / residency** — the client mandates that data physically lives in a database they control, in a specific region, on standard SQL.

If none of these apply: **stay on Convex alone.**

---

## The three patterns

### Pattern A — Postgres as a parallel system-of-record
**What:** Convex stays the realtime app layer; a separate Postgres database holds whatever must live in SQL. Convex talks to Postgres on demand.

**How:** Convex *actions* can make external network calls. Use a **Node-runtime action** (add the `"use node"` directive) with the standard `pg` driver to connect to Postgres directly, or call a thin internal API that fronts the database. Store the connection string as a Convex backend secret (`npx convex env set DATABASE_URL ...`) — never in the frontend or in `.env.local`.

**Use when:** there's a live second system of record (billing, an existing client DB, a legacy relational store) that the app must read/write in real time.

**Trade-offs:** you now operate two datastores; cross-store consistency is your responsibility; external calls in actions are not part of Convex's reactive guarantees, so design for eventual consistency on the Postgres side.

### Pattern B — ELT sync between Convex and Postgres (analytics)
**What:** Data is streamed between Convex and Postgres on a schedule rather than queried live — ideal for reporting and warehouses.

**How:** Use a managed pipeline (Airbyte — self-hostable open source, or Fivetran / Peliqan — managed). Configure Convex as a source and/or destination connector, run incremental syncs with automatic schema detection, and use **writeback** to push enriched data back from Convex to Postgres when needed. Combine with other sources to build unified datasets for BI/ML.

**Use when:** the requirement is analytics, dashboards, or feeding a client's existing data warehouse — not live application reads.

**Trade-offs:** data is eventually-consistent (sync latency), not real-time; adds a pipeline to monitor; managed tools carry their own cost.

### Pattern C — Self-hosted Convex on Postgres
**What:** Postgres isn't parallel — it becomes the **storage engine underneath Convex**. You keep the Convex developer experience and dashboard, but the data physically lives in a Postgres instance you control.

**How:** Run the **self-hosted Convex** backend (Docker) configured against a managed Postgres (e.g., Neon, RDS, Cloud SQL) via a connection string. Follow Convex's self-hosting docs. For production, co-locate the Postgres instance and the Convex backend in the **same region** to keep query latency low (Convex's cloud is fast precisely because DB and backend are co-located).

**Use when:** a client has a hard mandate to own/host the database, meet data-residency rules, or avoid a proprietary datastore.

**Trade-offs:** you now run and maintain the backend infrastructure (containers, Postgres, backups, scaling, region placement) instead of using Convex Cloud — meaningfully more ops. Reserve for clients who require it.

---

## Decision guide

| Driver | Pattern | Real-time? | Ops burden |
|---|---|---|---|
| Default — no special need | Convex only | Yes | Lowest |
| Live second relational system | A — parallel Postgres via actions | Yes (eventual on PG side) | Medium |
| Analytics / BI / warehouse | B — ELT sync (Airbyte/Fivetran/Peliqan) | No (scheduled) | Medium |
| Compliance / data ownership / residency | C — self-hosted Convex on Postgres | Yes | Highest |

---

## Implementation starting points

- **Pattern A:** add a Node-runtime action module; install `pg`; set `DATABASE_URL` as a Convex env secret; wrap Postgres reads/writes behind internal functions so the rest of the app stays storage-agnostic.
- **Pattern B:** stand up Airbyte (self-host) or sign up for a managed connector; configure Convex source/destination; schedule incremental syncs; enable writeback if Convex-enriched data must return to Postgres.
- **Pattern C:** deploy self-hosted Convex via Docker with a managed Postgres connection string; verify the backend is using Postgres (check container logs); co-locate regions; set up backups and monitoring.

---

## Portability note

Convex provides data export, and because Convex itself runs on Postgres internally, exporting the document model into SQL is feasible if a client ever needs a full exit. This keeps the default Convex-only path low-risk: adopting Postgres later (any pattern) does not require re-platforming the app.

---

## Recommended default

Ship on **Convex only**. Introduce Postgres through the matching pattern **per client, only when a driver above is present.** Keep the app's data access behind internal functions so any future Postgres integration is additive rather than a rewrite.
