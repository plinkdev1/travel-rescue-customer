/**
 * Geo utilities. Spots store `{ lat, lng }` + a `geohash` string so nearby
 * lookups can range-scan a geohash prefix index (PRD §6 notes).
 */

const BASE32 = "0123456789bcdefghjkmnpqrstuvwxyz";

export type LatLng = { lat: number; lng: number };

/** Standard geohash encoder. */
export function encodeGeohash(lat: number, lng: number, precision = 9): string {
  let idx = 0;
  let bit = 0;
  let evenBit = true;
  let geohash = "";
  let latMin = -90;
  let latMax = 90;
  let lonMin = -180;
  let lonMax = 180;

  while (geohash.length < precision) {
    if (evenBit) {
      const lonMid = (lonMin + lonMax) / 2;
      if (lng >= lonMid) {
        idx = idx * 2 + 1;
        lonMin = lonMid;
      } else {
        idx = idx * 2;
        lonMax = lonMid;
      }
    } else {
      const latMid = (latMin + latMax) / 2;
      if (lat >= latMid) {
        idx = idx * 2 + 1;
        latMin = latMid;
      } else {
        idx = idx * 2;
        latMax = latMid;
      }
    }
    evenBit = !evenBit;
    if (++bit === 5) {
      geohash += BASE32[idx];
      bit = 0;
      idx = 0;
    }
  }
  return geohash;
}

/** Great-circle distance between two points, in metres (haversine). */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/** Rough walking time in minutes (~80 m/min), floored at 1. */
export function walkMinutes(meters: number): number {
  return Math.max(1, Math.round(meters / 80));
}

// --- geohash neighbours + radius cover (for by_geohash range scans at scale) ---
// Standard geohash adjacency (davetroy/geohash-js algorithm).
const NEIGHBORS: Record<string, [string, string]> = {
  n: ["p0r21436x8zb9dcf5h7kjnmqesgutwvy", "bc01fg45238967deuvhjyznpkmstqrwx"],
  s: ["14365h7k9dcfesgujnmqp0r2twvyx8zb", "238967debc01fg45kmstqrwxuvhjyznp"],
  e: ["bc01fg45238967deuvhjyznpkmstqrwx", "p0r21436x8zb9dcf5h7kjnmqesgutwvy"],
  w: ["238967debc01fg45kmstqrwxuvhjyznp", "14365h7k9dcfesgujnmqp0r2twvyx8zb"],
};
const BORDERS: Record<string, [string, string]> = {
  n: ["prxz", "bcfguvyz"], s: ["028b", "0145hjnp"], e: ["bcfguvyz", "prxz"], w: ["0145hjnp", "028b"],
};

function adjacent(hash: string, dir: "n" | "s" | "e" | "w"): string {
  hash = hash.toLowerCase();
  const last = hash.charAt(hash.length - 1);
  let parent = hash.slice(0, -1);
  const type = hash.length % 2; // 1 = odd length
  if (BORDERS[dir][type].indexOf(last) !== -1 && parent !== "") parent = adjacent(parent, dir);
  return parent + BASE32.charAt(NEIGHBORS[dir][type].indexOf(last));
}

/** The 8 neighbouring geohash cells of `hash` (same precision). */
export function geohashNeighbors(hash: string): string[] {
  const n = adjacent(hash, "n"), s = adjacent(hash, "s"), e = adjacent(hash, "e"), w = adjacent(hash, "w");
  return [n, s, e, w, adjacent(n, "e"), adjacent(n, "w"), adjacent(s, "e"), adjacent(s, "w")];
}

function precisionForRadius(radiusMeters: number): number {
  if (radiusMeters <= 76) return 7;
  if (radiusMeters <= 610) return 6;
  if (radiusMeters <= 2400) return 5;
  if (radiusMeters <= 20000) return 4;
  return 3;
}

/** Center cell + its 8 neighbours covering a radius — the prefixes to range-scan
 *  on the `by_geohash` index for a bounding-box "spots near me" at scale. */
export function geohashesForRadius(lat: number, lng: number, radiusMeters: number): string[] {
  const center = encodeGeohash(lat, lng, precisionForRadius(radiusMeters));
  return [center, ...geohashNeighbors(center)];
}

/** [start, end) range selecting all geohashes beginning with `prefix` ("~" > all base32). */
export function geohashPrefixRange(prefix: string): { start: string; end: string } {
  return { start: prefix, end: prefix + "~" };
}

// ---------------------------------------------------------------------------
// Coverage — is a point inside a served area?
// ---------------------------------------------------------------------------

export type Bounds = { ne: LatLng; sw: LatLng };

/** Inside a north-east / south-west box (inclusive). Boxes do not cross the antimeridian. */
export function withinBounds(point: LatLng, bounds: Bounds): boolean {
  return point.lat <= bounds.ne.lat && point.lat >= bounds.sw.lat && point.lng <= bounds.ne.lng && point.lng >= bounds.sw.lng;
}

/**
 * Inside a polygon given as an ordered ring of points (ray casting). The ring
 * may be open or closed; fewer than three points cover nothing.
 */
export function pointInPolygon(point: LatLng, ring: readonly LatLng[]): boolean {
  if (ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    const crosses = a.lat > point.lat !== b.lat > point.lat;
    if (crosses && point.lng < ((b.lng - a.lng) * (point.lat - a.lat)) / (b.lat - a.lat) + a.lng) inside = !inside;
  }
  return inside;
}

/**
 * Does a service region cover a point? Its geofence decides when it has one;
 * otherwise its bounding box does.
 */
export function regionCovers(region: { bounds: Bounds; geofence?: readonly LatLng[] | null }, point: LatLng): boolean {
  if (region.geofence !== undefined && region.geofence !== null && region.geofence.length >= 3) {
    return pointInPolygon(point, region.geofence);
  }
  return withinBounds(point, region.bounds);
}
