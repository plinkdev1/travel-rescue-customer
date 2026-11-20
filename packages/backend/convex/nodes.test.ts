import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import { asDemo, seeded } from "./test.setup";

describe("nodes — seed migration + reads (R1/R7)", () => {
  test("seed mirrors every spot as a sealed_only node + adds a trusted hub; migration is idempotent", async () => {
    const t = await seeded(); // R7 seed already migrates spots → nodes + adds a hub

    const { spots, nodes } = await t.run(async (ctx) => ({
      spots: await ctx.db.query("spots").collect(),
      nodes: await ctx.db.query("nodes").collect(),
    }));
    expect(spots.length).toBeGreaterThan(0);
    // one node per spot (sealed_only) + at least the trusted hub
    expect(nodes.length).toBeGreaterThan(spots.length);

    const migrated = nodes.filter((n) => n.legacySpotId);
    expect(migrated.length).toBe(spots.length);
    for (const n of migrated) {
      expect(n.trustTier).toBe("sealed_only");
      expect(n.roles.every((r) => ["dispense_point", "return_point", "locker"].includes(r))).toBe(true);
    }
    const lockerSpot = spots.find((s) => s.type === "locker");
    if (lockerSpot) {
      expect(nodes.find((n) => n.legacySpotId === lockerSpot._id)!.roles).toContain("locker");
    }

    // re-running the migration creates nothing (idempotent — seed already did it)
    const mig = await t.mutation(internal.nodes.migrateFromSpots, {});
    expect(mig.created).toBe(0);
  });

  test("nearby returns dispense-capable nodes; list filters by trust tier (sealed + the trusted hub)", async () => {
    const t = await seeded();

    const near = await t.query(api.nodes.nearby, { origin: { lat: 38.71, lng: -9.14 } });
    expect(near.length).toBeGreaterThan(0);
    expect(near.every((n) => n.canDispense)).toBe(true);
    for (let i = 1; i < near.length; i++) {
      expect(near[i].distanceMeters ?? 0).toBeGreaterThanOrEqual(near[i - 1].distanceMeters ?? 0);
    }

    // The full node list (every status) is a staff view.
    await expect(t.query(api.nodes.list, {})).rejects.toThrow(/UNAUTHENTICATED/);
    await expect((await asDemo(t, "customer")).query(api.nodes.list, {})).rejects.toThrow(/FORBIDDEN/);
    const admin = await asDemo(t, "admin");
    const sealed = await admin.query(api.nodes.list, { trustTier: "sealed_only" });
    expect(sealed.length).toBeGreaterThan(0);
    const trusted = await admin.query(api.nodes.list, { trustTier: "trusted" });
    expect(trusted.length).toBeGreaterThanOrEqual(1); // the seeded Lisbon Rescue Hub
    // A spot owner sees their own nodes, not the tenant's.
    const mine = await (await asDemo(t, "spot_owner")).query(api.nodes.list, {});
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.length).toBeLessThan(sealed.length + trusted.length);
  });
});
