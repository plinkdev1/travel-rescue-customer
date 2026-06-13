import { describe, expect, it } from "vitest";
import { distanceMeters, encodeGeohash, walkMinutes } from "./geo";

describe("geo", () => {
  it("encodes the canonical geohash example", () => {
    expect(encodeGeohash(57.64911, 10.40744, 7)).toBe("u4pruyd");
  });

  it("encodes Lisbon and London deterministically to distinct prefixes", () => {
    const lisbon = encodeGeohash(38.7223, -9.1393, 7);
    const london = encodeGeohash(51.5074, -0.1278, 7);
    expect(lisbon).toHaveLength(7);
    expect(london).toHaveLength(7);
    expect(lisbon).not.toBe(london);
    // Deterministic: same input → same output.
    expect(encodeGeohash(38.7223, -9.1393, 7)).toBe(lisbon);
  });

  it("measures distance and walking time sensibly", () => {
    // ~1.6 km between two central Lisbon points.
    const d = distanceMeters({ lat: 38.7223, lng: -9.1393 }, { lat: 38.7100, lng: -9.1500 });
    expect(d).toBeGreaterThan(1400);
    expect(d).toBeLessThan(1900);
    expect(walkMinutes(800)).toBe(10);
    expect(walkMinutes(10)).toBe(1);
  });
});
