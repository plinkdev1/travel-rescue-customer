# Scaling data fetching

How reads stay cheap as data grows. Principles, what's implemented, and what to extend next.

## Principles
- **One backend, indexed reads.** Every `withIndex` lookup has a matching index in `schema.ts`; never
  scan a whole table for a filtered read.
- **Bound every read** by a key (tenant, user, region) **and** by count (cursor/`take`) — don't
  `.collect()` an unbounded, growing table.
- **No cheap COUNT.** Totals require loading rows, so prefer cursor pages + windowed reads over
  "count everything".

## Pagination (cursor) — implemented
High-volume tenant-wide lists use Convex cursor pagination (`paginationOptsValidator` → `.paginate()`):
- **`admin.listReservationsPaged`** — `by_tenant` (or `by_tenant_status` when filtered) + `order("desc")`.
- **`admin.listAuditLogsPaged`** — `by_tenant`.

Client usage:
```ts
let cursor = null, isDone = false;
while (!isDone) {
  const { page, continueCursor, isDone: done } =
    await client.query(api.admin.listReservationsPaged, { actorUserId, paginationOpts: { numItems: 50, cursor } });
  render(page); cursor = continueCursor; isDone = done;
}
```
**Extend the same pattern** to the other admin lists as their tables grow: `listPayouts`,
`listReviews`, `listUsers`, and the custody/audit feeds. The non-paged versions remain for small
tenants + back-compat.

## Geo at scale — implemented
- **`spots.searchByRadius`** does a **bounding-box scan over the `by_geohash` index** (centre cell +
  8 neighbours via `lib/geo.geohashesForRadius`), then haversine-filters + sorts. It scans only the
  cells around the user, not a whole region — use it when supply is large or spans regions.
- **`spots.nearby`** stays region-scoped (`by_region_status` + `.collect()`), which is fine while a
  region holds tens–hundreds of spots. Switch the customer map to `searchByRadius` when regions get dense.
- For heavy multi-tenant geo, add a **`by_tenant_geohash`** index (`["tenantId","geohash"]`) so the
  range scan is tenant-scoped at the index level (today it filters tenant in memory after the scan).

## Windowed reads (recommended next)
For unbounded, ever-growing tables (`reservations`, `custodyEvents`, `auditLogs`, `payouts`), prefer
**time-windowed** reads via the built-in `by_creation_time` index (e.g. "last 24h / 30d") for
dashboards and metrics, instead of `.collect()` + count. The pattern is in the reference standard
(`docs/TECHNICAL-REFERENCE.md` §2); apply it to the metrics/insights endpoints as volume grows.

## Status
| Area | State |
|---|---|
| Cursor pagination (reservations, audit) | ✅ implemented |
| Geohash bbox radius search (`searchByRadius`) | ✅ implemented |
| Remaining admin lists → paginate | ⏳ extend as tables grow |
| `by_tenant_geohash` index | ⏳ when multi-tenant geo is heavy |
| Windowed reads for metrics | ⏳ apply to insights/metrics |
