/**
 * Scaling — geohash cover (pure), the by_geohash radius scan, and cursor pagination.
 */
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { encodeGeohash, geohashNeighbors, geohashesForRadius } from "./lib/geo";
import { as, seeded } from "./test.setup";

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
    const all = await (await as(t, adminId)).query(api.admin.listReservations, {});

    let cursor: string | null = null;
    let seen = 0;
    let pages = 0;
    while (pages < 50) {
      const res: any = await (await as(t, adminId)).query(api.admin.listReservationsPaged, { paginationOpts: { numItems: 2, cursor } });
      expect(res.page.length).toBeLessThanOrEqual(2);
      seen += res.page.length;
      cursor = res.continueCursor;
      pages++;
      if (res.isDone) break;
    }
    expect(seen).toBe(all.length);
  });

  test("payouts / reviews / users paged lists each walk all rows", async () => {
    const t = await seeded();
    const adminId = await t.run(async (ctx: any) => (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("admin"))._id);
    const walk = async (fn: any, total: number) => {
      let cursor: string | null = null, seen = 0, pages = 0;
      while (pages < 80) {
        const r: any = await (await as(t, adminId)).query(fn, { paginationOpts: { numItems: 3, cursor } });
        expect(r.page.length).toBeLessThanOrEqual(3);
        seen += r.page.length; cursor = r.continueCursor; pages++;
        if (r.isDone) break;
      }
      expect(seen).toBe(total);
    };
    await walk(api.admin.listPayoutsPaged, (await (await as(t, adminId)).query(api.admin.listPayouts, {})).payouts.length);
    await walk(api.admin.listReviewsPaged, (await (await as(t, adminId)).query(api.admin.listReviews, {})).length);
    await walk(api.admin.listUsersPaged, (await (await as(t, adminId)).query(api.admin.listUsers, {})).length);
  });
});

describe("windowed metrics", () => {
  test("metricsWindowed reads recent activity via by_creation_time", async () => {
    const t = await seeded();
    const adminId = await t.run(async (ctx: any) => (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("admin"))._id);
    const m = await (await as(t, adminId)).query(api.admin.metricsWindowed, { windowDays: 30 });
    expect(m.windowDays).toBe(30);
    expect(m.reservations).toBeGreaterThan(0); // seeded reservations are recent
    // Revenue is reported per currency: amounts in different currencies are never added together.
    expect(m.revenueByCurrency.length).toBeGreaterThan(0);
    expect(m.revenueByCurrency.every((line) => /^[A-Z]{3}$/.test(line.currency) && line.amountMinor > 0)).toBe(true);
    expect(new Set(m.revenueByCurrency.map((line) => line.currency)).size).toBe(m.revenueByCurrency.length);
    for (const bad of [0, -1, 366, 1.5, Number.NaN]) {
      await expect((await as(t, adminId)).query(api.admin.metricsWindowed, { windowDays: bad })).rejects.toThrow(/INVALID_INPUT/);
    }
  });

  test("a page size or search radius outside its bounds is refused", async () => {
    const t = await seeded();
    const center = await t.run(async (ctx) => (await ctx.db.query("spots").collect()).find((x) => x.status === "active")!.geo);
    for (const radiusMeters of [0, -10, Number.POSITIVE_INFINITY, Number.NaN, 60_000]) {
      await expect(t.query(api.spots.searchByRadius, { center, radiusMeters })).rejects.toThrow(/INVALID_INPUT/);
    }
    await expect(t.query(api.spots.searchByRadius, { center: { lat: 123, lng: 500 }, radiusMeters: 1000 })).rejects.toThrow(/INVALID_INPUT/);
    await expect(t.query(api.spots.searchByRadius, { center, radiusMeters: 1000, limit: 100_000 })).rejects.toThrow(/INVALID_INPUT/);
  });
});
