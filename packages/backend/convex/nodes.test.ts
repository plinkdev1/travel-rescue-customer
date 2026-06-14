import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

describe("nodes — spots→nodes migration + reads (R1)", () => {
  test("migration mirrors every spot as a sealed_only node, idempotently", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.seed.run, {});

    const spots = await t.run(async (ctx) => ctx.db.query("spots").collect());
    expect(spots.length).toBeGreaterThan(0);

    const first = await t.mutation(internal.nodes.migrateFromSpots, {});
    expect(first.created).toBe(spots.length);

    const nodes = await t.run(async (ctx) => ctx.db.query("nodes").collect());
    expect(nodes.length).toBe(spots.length);
    // Every migrated node is sealed_only and never holds an opening role.
    for (const n of nodes) {
      expect(n.trustTier).toBe("sealed_only");
      expect(n.roles.every((r) => ["dispense_point", "return_point", "locker"].includes(r))).toBe(true);
      expect(n.legacySpotId).toBeTruthy();
    }
    // A locker spot (if seeded) becomes a locker-role node.
    const lockerSpot = spots.find((s) => s.type === "locker");
    if (lockerSpot) {
      const lockerNode = nodes.find((n) => n.legacySpotId === lockerSpot._id)!;
      expect(lockerNode.roles).toContain("locker");
    }

    // Idempotent: re-running creates nothing.
    const second = await t.mutation(internal.nodes.migrateFromSpots, {});
    expect(second.created).toBe(0);
  });

  test("nearby returns dispense-capable nodes; list filters by trust tier", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.seed.run, {});
    await t.mutation(internal.nodes.migrateFromSpots, {});

    const near = await t.query(api.nodes.nearby, { origin: { lat: 38.71, lng: -9.14 } });
    expect(near.length).toBeGreaterThan(0);
    expect(near.every((n) => n.canDispense)).toBe(true);
    // distance present + sorted ascending when an origin is given
    for (let i = 1; i < near.length; i++) {
      expect((near[i].distanceMeters ?? 0)).toBeGreaterThanOrEqual(near[i - 1].distanceMeters ?? 0);
    }

    const sealed = await t.query(api.nodes.list, { trustTier: "sealed_only" });
    expect(sealed.length).toBeGreaterThan(0);
    const trusted = await t.query(api.nodes.list, { trustTier: "trusted" });
    expect(trusted.length).toBe(0); // none until hubs are introduced (R3/R7)
  });
});
