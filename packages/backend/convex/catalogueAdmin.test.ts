/**
 * Catalogue authoring + optional/seasonal add-ons (white-label). Operators build
 * their own catalogue (RBAC-guarded), and add-ons flow into the quote.
 */
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { as, demoUser, seeded, day } from "./test.setup";

async function setup() {
  const t = await seeded();
  const admin = (await demoUser(t, "admin"));
  const customer = (await demoUser(t, "customer"));
  return { t, admin, customer };
}

describe("catalogue authoring", () => {
  test("an operator can create a tier; it appears in the public catalogue", async () => {
    const { t, admin } = await setup();
    const before = await t.query(api.catalogue.listTiers, {});
    const { tierId } = await (await as(t, admin._id)).mutation(api.catalogueAdmin.createTier, {
      level: 5,
      name: "Platinum",
      summary: "Concierge everything.",
      dailyPriceMinor: 20000,
      depositMinor: 120000,
      brandPositioning: "luxury" });
    const after = await t.query(api.catalogue.listTiers, {});
    expect(after.length).toBe(before.length + 1);
    expect(after.some((x: any) => x._id === tierId && x.name === "Platinum")).toBe(true);
  });

  test("tier authoring is RBAC-guarded (a customer cannot)", async () => {
    const { t, customer } = await setup();
    await expect(
      (await as(t, customer._id)).mutation(api.catalogueAdmin.createTier, {
        level: 9,
        name: "Nope",
        summary: "x",
        dailyPriceMinor: 1,
        depositMinor: 1,
        brandPositioning: "basic" }),
    ).rejects.toThrow();
  });

  test("updateTier edits price; deactivating removes it from the public list", async () => {
    const { t, admin } = await setup();
    const tiers = await (await as(t, admin._id)).query(api.catalogueAdmin.listTiersAdmin, {});
    const target = tiers[0];
    await (await as(t, admin._id)).mutation(api.catalogueAdmin.updateTier, {
      tierId: target._id,
      patch: { dailyPriceMinor: 999 } });
    await (await as(t, admin._id)).mutation(api.catalogueAdmin.setTierActive, { tierId: target._id, active: false });
    const pub = await t.query(api.catalogue.listTiers, {});
    expect(pub.some((x: any) => x._id === target._id)).toBe(false);
    const all = await (await as(t, admin._id)).query(api.catalogueAdmin.listTiersAdmin, {});
    expect(all.find((x: any) => x._id === target._id)?.dailyPriceMinor).toBe(999);
  });
});

describe("optional & seasonal add-ons", () => {
  test("seeded add-ons list publicly; an out-of-window seasonal one is hidden", async () => {
    const { t, admin } = await setup();
    const live = await t.query(api.catalogueAdmin.listAddOns, {});
    expect(live.some((a: any) => a.name === "Airport fast-track delivery")).toBe(true);

    await (await as(t, admin._id)).mutation(api.catalogueAdmin.createAddOn, {
      name: "Summer festival pack",
      kind: "seasonal",
      priceMinor: 3000,
      availableFrom: Date.UTC(2021, 0, 1),
      availableUntil: Date.UTC(2021, 11, 31) });
    const live2 = await t.query(api.catalogueAdmin.listAddOns, {});
    expect(live2.some((a: any) => a.name === "Summer festival pack")).toBe(false); // out of window

    const adminList = await (await as(t, admin._id)).query(api.catalogueAdmin.listAddOnsAdmin, {});
    expect(adminList.some((a: any) => a.name === "Summer festival pack")).toBe(true); // visible to the operator
  });

  test("selecting an add-on adds its price to the quote", async () => {
    const { t } = await setup();
    const tiers = await t.query(api.catalogue.listTiers, {});
    const tier = tiers[0];
    const live = await t.query(api.catalogueAdmin.listAddOns, { tierLevel: tier.level });
    const addOn = live.find((a: any) => a.name === "Airport fast-track delivery")!;

    const win = { tierId: tier._id, startAt: day(30), endAt: day(32), quantity: 1 };
    const base = await t.query(api.reservations.priceQuote, win);
    const withAddOn = await t.query(api.reservations.priceQuote, { ...win, addOnIds: [addOn._id] });

    expect(withAddOn.addOnsMinor).toBe(addOn.priceMinor);
    expect(withAddOn.totalMinor).toBe(base.totalMinor + addOn.priceMinor);
  });
});
