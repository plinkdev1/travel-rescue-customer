/**
 * Privacy / GDPR — self-service data export + account erasure (token-authenticated).
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

async function seeded() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.run, {});
  return t;
}

describe("privacy (GDPR)", () => {
  test("export returns the caller's data; erasure removes PII but keeps the financial ledger", async () => {
    const t = await seeded();
    const { token, user } = await t.mutation(api.auth.signInDemo, {});
    const uid = user._id;

    // Give the account some personal rows to erase.
    await t.run(async (ctx: any) => {
      await ctx.db.insert("addresses", { userId: uid, label: "Home", formatted: "1 Demo St", geo: { lat: 38.7, lng: -9.1 }, isDefault: true });
      await ctx.db.insert("favorites", { userId: uid, subjectType: "spot", subjectId: "x" });
      await ctx.db.insert("notifications", { userId: uid, type: "test", title: "t", body: "b", channels: ["inapp"], createdAt: Date.now() });
    });

    // Export reflects the data.
    const exp = await t.query(api.privacy.exportMyData, { token });
    expect(exp.user.email).toBeTruthy();
    expect(exp.addresses.length).toBeGreaterThanOrEqual(1);
    const reservationCount = exp.reservations.length;
    expect(reservationCount).toBeGreaterThanOrEqual(1); // demo customer has seeded bookings

    // Erase.
    const del = await t.mutation(api.privacy.deleteMyAccount, { token });
    expect(del.ok).toBe(true);
    expect(del.anonymizedUser).toBe(true);
    expect(del.deleted.addresses).toBeGreaterThanOrEqual(1);
    expect(del.retainedForLedger).toBe(reservationCount);

    // PII gone + tombstoned; reservations retained for the ledger.
    await t.run(async (ctx: any) => {
      const u = await ctx.db.get(uid);
      expect(u.name).toBe("Deleted user");
      expect(u.email).toBeUndefined();
      expect(u.deletedAt).toBeTruthy();
      const addrs = await ctx.db.query("addresses").withIndex("by_user", (q: any) => q.eq("userId", uid)).collect();
      expect(addrs.length).toBe(0);
      const res = await ctx.db.query("reservations").withIndex("by_user", (q: any) => q.eq("userId", uid)).collect();
      expect(res.length).toBe(reservationCount);
    });

    // The session was revoked → the token no longer works.
    await expect(t.query(api.privacy.exportMyData, { token })).rejects.toThrow();
  });

  test("a bad token is rejected", async () => {
    const t = await seeded();
    await expect(t.query(api.privacy.exportMyData, { token: "sess_bogus" })).rejects.toThrow();
  });
});
