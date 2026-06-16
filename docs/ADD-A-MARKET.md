# Adding a market (city / country) — operator runbook

How to launch Travel Rescue in a new city or country. The tenant's **catalogue, tiers, SKUs,
component pricing and `feeConfig` are tenant-level and apply to every market automatically** — so a
new market is really: **enable the country → create the region → stand up supply (nodes/spots) →
add stock → enable.**

There are two ways: a one-call **fast path**, and the **manual path** (full control).

---

## Fast path — `markets.scaffoldMarket` (one call)

Stands up a region + a starter node topology in a single mutation. RBAC: `regions:manage`.

```ts
api.markets.scaffoldMarket({
  actorUserId,                 // an admin/owner
  country: "FR",               // ISO 3166-1 alpha-2 (enabled if not already)
  countryName: "France",
  regionName: "Paris",
  currency: "EUR",
  center: { lat: 48.8566, lng: 2.3522 },
  bounds: { ne: { lat: 48.91, lng: 2.46 }, sw: { lat: 48.81, lng: 2.22 } },
  locales: ["fr", "en"],
  dispensePoints: 4,           // sealed-only points to seed (1..10, default 3)
})
```

It creates:
- the **country** (enabled),
- the **service region**,
- **one trusted hub** (`assembly_hub` + `qc_hub` + `dispense_point` + `return_point`) — the only node
  allowed to open/assemble/QC kits, and
- **N sealed-only points** (`dispense_point` + `return_point`) around the centre.

Returns `{ regionId, hubId, pointIds, nodesCreated }`. Then add stock and real geofence/addresses
(below), and you're live.

---

## Manual path (full control)

1. **Enable the country** — `admin.setCountry({ actorUserId, code, name, currency, defaultLocale, enabled: true })`.
2. **Create the region** — `admin.createRegion({ actorUserId, name, country, currency, centerGeo, bounds, geofence?, locales? })`.
   Pass a polygonal `geofence` (ordered `{lat,lng}` ring) for precise coverage.
3. **Stand up supply** — at least one **trusted** node (assembly/QC hub) plus dispense/return points:
   - bulk: paste a spreadsheet into the **operator-toolkit → Data Importer** (`name, type, region, lat, lng, address`) → import-ready JSON for the Admin console;
   - or create nodes individually (Admin → Nodes).
4. **Add stock** — set each spot/node's per-tier `capacity` (or per-SKU `capacityBySku`). Bookings
   decrement it with an over-allocation guard (`lib/inventory`), so stock must be real.
5. **Enable** — set the region `active` (`admin.setRegionActive`).

---

## Per-market data checklist
- ISO **country** code + **currency** + **default locale(s)**.
- Region **centre** + **bounds** (and ideally a **geofence** polygon).
- At least one **trusted hub** (assembly + QC) — only trusted nodes may open kit contents.
- **Stock** per tier/SKU at the dispense points.
- (Catalogue / tiers / pricing / `feeConfig` are inherited from the tenant — no per-market setup.)

## Verify
- `regions.list` shows the new region; `spots.nearby` / `spots.searchByRadius` return its points.
- Place a test booking → confirm stock decrements and the custody chain runs end-to-end.

> Admin UI: the **Markets** page (`admin/app/markets`) drives the country/region calls; node + stock
> management lives under **Nodes**.
