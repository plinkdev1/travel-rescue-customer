/**
 * Catalogue authoring + optional/seasonal add-ons (white-label). Operators build
 * their own catalogue (RBAC-guarded), and add-ons flow into the quote.
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

async function setup() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.run, {});
  const admin = (await t.query(api.admin.getDemoAdmin, {}))!;
  const customer = (await t.query(api.users.getDemoCustomer, {}))!;
  return { t, admin, customer };
}

describe("catalogue authoring", () => {
  test("an operator can create a tier; it appears in the public catalogue", async () => {
    const { t, admin } = await setup();
    const before = await t.query(api.catalogue.listTiers, {});
    const { tierId } = await t.mutation(api.catalogueAdmin.createTier, {
      actorUserId: admin._id,
      level: 5,
      name: "Platinum",
      summary: "Concierge everything.",
      dailyPriceMinor: 20000,
      depositMinor: 120000,
      brandPositioning: "luxury",
    });
    const after = await t.query(api.catalogue.listTiers, {});
    expect(after.length).toBe(before.length + 1);
    expect(after.some((x: any) => x._id === tierId && x.name === "Platinum")).toBe(true);
  });

  test("tier authoring is RBAC-guarded (a customer cannot)", async () => {
    const { t, customer } = await setup();
    await expect(
      t.mutation(api.catalogueAdmin.createTier, {
        actorUserId: customer._id,
        level: 9,
        name: "Nope",
        summary: "x",
        dailyPriceMinor: 1,
        depositMinor: 1,
        brandPositioning: "basic",
      }),
    ).rejects.toThrow();
  });

  test("updateTier edits price; deactivating removes it from the public list", async () => {
    const { t, admin } = await setup();
    const tiers = await t.query(api.catalogueAdmin.listTiersAdmin, { actorUserId: admin._id });
    const target = tiers[0];
    await t.mutation(api.catalogueAdmin.updateTier, {
      actorUserId: admin._id,
      tierId: target._id,
      patch: { dailyPriceMinor: 999 },
    });
    await t.mutation(api.catalogueAdmin.setTierActive, { actorUserId: admin._id, tierId: target._id, active: false });
    const pub = await t.query(api.catalogue.listTiers, {});
    expect(pub.some((x: any) => x._id === target._id)).toBe(false);
    const all = await t.query(api.catalogueAdmin.listTiersAdmin, { actorUserId: admin._id });
    expect(all.find((x: any) => x._id === target._id)?.dailyPriceMinor).toBe(999);
  });
});

describe("optional & seasonal add-ons", () => {
  test("seeded add-ons list publicly; an out-of-window seasonal one is hidden", async () => {
    const { t, admin } = await setup();
    const live = await t.query(api.catalogueAdmin.listAddOns, {});
    expect(live.some((a: any) => a.name === "Airport fast-track delivery")).toBe(true);

    await t.mutation(api.catalogueAdmin.createAddOn, {
      actorUserId: admin._id,
      name: "Summer festival pack",
      kind: "seasonal",
      priceMinor: 3000,
      availableFrom: Date.UTC(2000, 0, 1),
      availableUntil: Date.UTC(2000, 11, 31),
    });
    const live2 = await t.query(api.catalogueAdmin.listAddOns, {});
    expect(live2.some((a: any) => a.name === "Summer festival pack")).toBe(false); // out of window

    const adminList = await t.query(api.catalogueAdmin.listAddOnsAdmin, { actorUserId: admin._id });
    expect(adminList.some((a: any) => a.name === "Summer festival pack")).toBe(true); // visible to the operator
  });

  test("selecting an add-on adds its price to the quote", async () => {
    const { t } = await setup();
    const tiers = await t.query(api.catalogue.listTiers, {});
    const tier = tiers[0];
    const live = await t.query(api.catalogueAdmin.listAddOns, { tierLevel: tier.level });
    const addOn = live.find((a: any) => a.name === "Airport fast-track delivery")!;

    const win = { tierId: tier._id, startAt: Date.UTC(2026, 6, 10), endAt: Date.UTC(2026, 6, 12), quantity: 1 };
    const base = await t.query(api.reservations.priceQuote, win);
    const withAddOn = await t.query(api.reservations.priceQuote, { ...win, addOnIds: [addOn._id] });

    expect(withAddOn.addOnsMinor).toBe(addOn.priceMinor);
    expect(withAddOn.totalMinor).toBe(base.totalMinor + addOn.priceMinor);
  });
});
