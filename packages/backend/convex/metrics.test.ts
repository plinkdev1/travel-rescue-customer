/**
 * Platform metrics — the cross-tenant snapshot the internal-ops console reads.
 */
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { as, asDemo, newUser, secondTenant, seeded } from "./test.setup";

describe("metrics.opsSnapshot", () => {
  test("returns the Snapshot shape from live data, to platform staff", async () => {
    const t = await seeded();
    await secondTenant(t);
    const platform = await as(t, (await newUser(t, { roles: ["platform_admin"], name: "Platform Ops" }))._id);
    const snap = await platform.query(api.metrics.opsSnapshot, {});

    expect(typeof snap.generatedAt).toBe("string");
    expect(snap.tenants.length).toBe(2); // it reads across tenants — that is its job
    const t0: any = snap.tenants[0];
    for (const k of [
      "id", "name", "market", "currency", "provider", "gmvMinor", "takeRatePct",
      "activeReservations", "reservations30d", "fulfilmentSlaPct", "ratingAvg",
      "depositDisputes", "openIncidents", "supply", "liveSince",
    ]) {
      expect(t0).toHaveProperty(k);
    }
    expect(["lemonsqueezy", "stripe", "paypal"]).toContain(t0.provider);
    expect(t0.supply).toHaveProperty("agents");
    expect(t0.fulfilmentSlaPct).toBeLessThanOrEqual(100);
    // Aggregates only: no names, e-mail addresses or ids of people.
    expect(JSON.stringify(snap)).not.toMatch(/@|Demo Traveller|Demo Admin/);
  });

  test("nobody else: not the public, not a customer, not even a tenant's owner or administrator", async () => {
    const t = await seeded();
    await expect(t.query(api.metrics.opsSnapshot, {})).rejects.toThrow(/UNAUTHENTICATED/);
    await expect((await asDemo(t, "customer")).query(api.metrics.opsSnapshot, {})).rejects.toThrow(/FORBIDDEN/);
    await expect((await asDemo(t, "admin")).query(api.metrics.opsSnapshot, {})).rejects.toThrow(/FORBIDDEN/);
    const owner = await as(t, (await newUser(t, { roles: ["owner"] }))._id);
    await expect(owner.query(api.metrics.opsSnapshot, {})).rejects.toThrow(/FORBIDDEN/);
    // The old shared token is gone: there is no argument that opens it.
    await expect(t.query(api.metrics.opsSnapshot, { token: "anything" } as never)).rejects.toThrow();
    // A custom role cannot be given the platform role's reach either.
    const admin = await as(t, (await newUser(t, { roles: ["admin"] }))._id);
    await expect(admin.mutation(api.admin.saveRole, { key: "platform_admin", name: "Sneaky", permissions: ["analytics:read"] })).rejects.toThrow(/ROLE_KEY_NOT_ALLOWED/);
  });
});
