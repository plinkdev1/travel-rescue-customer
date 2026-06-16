/**
 * Scaling — geohash cover (pure), the by_geohash radius scan, and cursor pagination.
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import { encodeGeohash, geohashNeighbors, geohashesForRadius } from "./lib/geo";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

async function seeded() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.run, {});
  return t;
}

describe("geo — geohash cover (pure)", () => {
  test("8 distinct neighbours; radius cover is centre + 8", () => {
    const h = encodeGeohash(38.71, -9.14, 6);
    const nb = geohashNeighbors(h);
    expect(nb.length).toBe(8);
    expect(new Set(nb).size).toBe(8);
    expect(nb).not.toContain(h);
    const cover = geohashesForRadius(38.71, -9.14, 1500);
    expect(cover.length).toBe(9);
    expect(cover[0]).toBe(encodeGeohash(38.71, -9.14, 5)); // 1500m → precision 5
  });
});

describe("spots.searchByRadius (geohash bbox scan)", () => {
  test("returns active spots within the radius (nearest first); excludes far points", async () => {
    const t = await seeded();
    const center = await t.run(async (ctx: any) => (await ctx.db.query("spots").collect()).find((x: any) => x.status === "active").geo);

    const near = await t.query(api.spots.searchByRadius, { center, radiusMeters: 3000 });
    expect(near.length).toBeGreaterThan(0);
    expect(near.every((s: any) => s.distanceMeters <= 3000)).toBe(true);
    for (let i = 1; i < near.length; i++) expect(near[i].distanceMeters).toBeGreaterThanOrEqual(near[i - 1].distanceMeters);

    const far = await t.query(api.spots.searchByRadius, { center: { lat: center.lat + 20, lng: center.lng + 20 }, radiusMeters: 1000 });
    expect(far.length).toBe(0);
  });
});

describe("admin pagination", () => {
  test("listReservationsPaged walks every reservation via the cursor", async () => {
    const t = await seeded();
    const adminId = await t.run(async (ctx: any) => (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("admin"))._id);
    const all = await t.query(api.admin.listReservations, {});

    let cursor: string | null = null;
    let seen = 0;
    let pages = 0;
    while (pages < 50) {
      const res: any = await t.query(api.admin.listReservationsPaged, { actorUserId: adminId, paginationOpts: { numItems: 2, cursor } });
      expect(res.page.length).toBeLessThanOrEqual(2);
      seen += res.page.length;
      cursor = res.continueCursor;
      pages++;
      if (res.isDone) break;
    }
    expect(seen).toBe(all.length);
  });
});
