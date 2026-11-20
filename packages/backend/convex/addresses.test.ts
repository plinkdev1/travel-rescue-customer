/**
 * Saved addresses, and booking a delivery to one.
 */
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Doc, Id, TableNames } from "./_generated/dataModel";
import { pointInPolygon, regionCovers, withinBounds } from "./lib/geo";
import { as, asDemo, day, demoUser, newUser, secondTenant, seeded, type Backend } from "./test.setup";

const rows = <T extends TableNames>(t: Backend, table: T) => t.run(async (ctx) => (await ctx.db.query(table).collect()) as Doc<T>[]);
const get = <T extends TableNames>(t: Backend, id: Id<T>) => t.run(async (ctx) => (await ctx.db.get(id)) as Doc<T> | null);

const LISBON_HOTEL = { lat: 38.7139, lng: -9.1394 };
const LONDON_FLAT = { lat: 51.5136, lng: -0.1365 };
const MADRID = { lat: 40.4168, lng: -3.7038 }; // not served

describe("coverage (pure)", () => {
  const box = { ne: { lat: 2, lng: 2 }, sw: { lat: 0, lng: 0 } };
  test("a box covers what is inside it, edges included", () => {
    expect(withinBounds({ lat: 1, lng: 1 }, box)).toBe(true);
    expect(withinBounds({ lat: 2, lng: 0 }, box)).toBe(true);
    expect(withinBounds({ lat: 2.01, lng: 1 }, box)).toBe(false);
    expect(withinBounds({ lat: 1, lng: -0.01 }, box)).toBe(false);
  });
  test("a polygon covers its inside; a geofence overrides the box", () => {
    const triangle = [{ lat: 0, lng: 0 }, { lat: 2, lng: 0 }, { lat: 0, lng: 2 }];
    expect(pointInPolygon({ lat: 0.5, lng: 0.5 }, triangle)).toBe(true);
    expect(pointInPolygon({ lat: 1.5, lng: 1.5 }, triangle)).toBe(false);
    expect(pointInPolygon({ lat: 1, lng: 1 }, [{ lat: 0, lng: 0 }, { lat: 2, lng: 2 }])).toBe(false); // not an area
    // Inside the box but outside the fence: not covered.
    expect(regionCovers({ bounds: box, geofence: triangle }, { lat: 1.5, lng: 1.5 })).toBe(false);
    expect(regionCovers({ bounds: box }, { lat: 1.5, lng: 1.5 })).toBe(true);
    expect(regionCovers({ bounds: box, geofence: [] }, { lat: 1.5, lng: 1.5 })).toBe(true);
  });
});

describe("address book", () => {
  test("a person keeps their own addresses: add, list, edit, set the default, remove", async () => {
    const t = await seeded();
    const me = await as(t, (await newUser(t))._id);
    expect(await me.query(api.addresses.list, {})).toEqual([]);

    const hotel = await me.mutation(api.addresses.add, { label: " Hotel ", formatted: "Rua Augusta 100, 1100-053 Lisboa", geo: LISBON_HOTEL });
    expect(hotel.servedBy?.name).toBe("Lisbon");
    const home = await me.mutation(api.addresses.add, { label: "Home", formatted: "12 Example Street, Madrid", geo: MADRID });
    expect(home.servedBy).toBeNull(); // saved all the same: an address book is not a delivery order

    let list = await me.query(api.addresses.list, {});
    expect(list.map((a) => [a.label, a.isDefault, a.servedBy?.name ?? null])).toEqual([["Hotel", true, "Lisbon"], ["Home", false, null]]);

    await me.mutation(api.addresses.setDefault, { addressId: home.addressId });
    await me.mutation(api.addresses.update, { addressId: hotel.addressId, label: "Hotel Baixa" });
    list = await me.query(api.addresses.list, {});
    expect(list.map((a) => [a.label, a.isDefault])).toEqual([["Home", true], ["Hotel Baixa", false]]);

    // Removing the default hands the default to another.
    await me.mutation(api.addresses.remove, { addressId: home.addressId });
    expect((await me.query(api.addresses.list, {})).map((a) => [a.label, a.isDefault])).toEqual([["Hotel Baixa", true]]);
  });

  test("input is bounded, and so is the number of addresses", async () => {
    const t = await seeded();
    const me = await as(t, (await newUser(t))._id);
    const good = { label: "Hotel", formatted: "Rua Augusta 100, Lisboa", geo: LISBON_HOTEL };
    await expect(me.mutation(api.addresses.add, { ...good, label: "" })).rejects.toThrow(/INVALID_INPUT/);
    await expect(me.mutation(api.addresses.add, { ...good, label: "L".repeat(41) })).rejects.toThrow(/INVALID_INPUT/);
    await expect(me.mutation(api.addresses.add, { ...good, formatted: "x" })).rejects.toThrow(/INVALID_INPUT/);
    await expect(me.mutation(api.addresses.add, { ...good, formatted: "A".repeat(201) })).rejects.toThrow(/INVALID_INPUT/);
    for (const geo of [{ lat: 91, lng: 0 }, { lat: 0, lng: 181 }, { lat: Number.NaN, lng: 0 }, { lat: 0, lng: Number.POSITIVE_INFINITY }]) {
      await expect(me.mutation(api.addresses.add, { ...good, geo })).rejects.toThrow(/INVALID_INPUT/);
    }
    for (let i = 0; i < 20; i++) await me.mutation(api.addresses.add, { ...good, label: `Place ${i}` });
    await expect(me.mutation(api.addresses.add, good)).rejects.toThrow(/TOO_MANY_ADDRESSES/);
    expect((await me.query(api.addresses.list, {})).filter((a) => a.isDefault)).toHaveLength(1);
  });

  test("nobody sees, edits, removes or delivers to another person's address", async () => {
    const t = await seeded();
    const victim = await demoUser(t, "customer");
    const theirs = (await rows(t, "addresses")).find((a) => a.userId === victim._id)!;
    const eve = await as(t, (await newUser(t))._id);

    await expect(t.query(api.addresses.list, {})).rejects.toThrow(/UNAUTHENTICATED/);
    await expect(t.mutation(api.addresses.add, { label: "x", formatted: "somewhere nice", geo: LISBON_HOTEL })).rejects.toThrow(/UNAUTHENTICATED/);
    expect(await eve.query(api.addresses.list, {})).toEqual([]);
    await expect(eve.mutation(api.addresses.update, { addressId: theirs._id, label: "Mine now" })).rejects.toThrow(/NOT_FOUND/);
    await expect(eve.mutation(api.addresses.setDefault, { addressId: theirs._id })).rejects.toThrow(/NOT_FOUND/);
    await expect(eve.mutation(api.addresses.remove, { addressId: theirs._id })).rejects.toThrow(/NOT_FOUND/);
    // There is no "for this user" argument anywhere.
    await expect(eve.query(api.addresses.list, { userId: victim._id } as never)).rejects.toThrow();
    // A quote or a booking that names it finds nothing.
    const tier = (await t.query(api.catalogue.listTiers, {}))[0];
    const order = { tierId: tier._id, startAt: day(3), endAt: day(4), fulfillmentMode: "delivery" as const, deliveryAddressId: theirs._id };
    await expect(eve.query(api.reservations.priceQuote, order)).rejects.toThrow(/NOT_FOUND/);
    await expect(t.query(api.reservations.priceQuote, order)).rejects.toThrow(/NOT_FOUND/);
    await expect(eve.mutation(api.reservations.createReservation, order)).rejects.toThrow(/NOT_FOUND/);
    expect(await get(t, theirs._id)).toMatchObject({ label: theirs.label, userId: victim._id });
  });
});

describe("booking a delivery", () => {
  test("it needs an address, and the address decides the city, the currency and where the driver goes", async () => {
    const t = await seeded();
    const user = await newUser(t);
    const me = await as(t, user._id);
    const tier = (await t.query(api.catalogue.listTiers, {}))[0];
    const dates = { tierId: tier._id, startAt: day(3), endAt: day(5), fulfillmentMode: "delivery" as const };

    await expect(me.mutation(api.reservations.createReservation, dates)).rejects.toThrow(/ADDRESS_REQUIRED/);

    const lisbon = await me.mutation(api.addresses.add, { label: "Hotel", formatted: "Rua Augusta 100, 1100-053 Lisboa", geo: LISBON_HOTEL });
    const london = await me.mutation(api.addresses.add, { label: "Flat", formatted: "1 Soho Square, London W1D 3QB", geo: LONDON_FLAT });
    const madrid = await me.mutation(api.addresses.add, { label: "Home", formatted: "Gran Vía 1, 28013 Madrid", geo: MADRID });

    // The same kit and dates are priced in the currency of the city it is delivered in.
    expect((await me.query(api.reservations.priceQuote, { ...dates, deliveryAddressId: lisbon.addressId })).currency).toBe("EUR");
    expect((await me.query(api.reservations.priceQuote, { ...dates, deliveryAddressId: london.addressId })).currency).toBe("GBP");
    // Outside every served area: no quote, no booking.
    await expect(me.query(api.reservations.priceQuote, { ...dates, deliveryAddressId: madrid.addressId })).rejects.toThrow(/ADDRESS_OUTSIDE_SERVICE_AREA/);
    await expect(me.mutation(api.reservations.createReservation, { ...dates, deliveryAddressId: madrid.addressId })).rejects.toThrow(/ADDRESS_OUTSIDE_SERVICE_AREA/);
    // A spot in one city cannot be combined with an address in another.
    const lisbonSpot = (await rows(t, "spots")).find((s) => s.status === "active" && s.addressFormatted.includes("Lisbo"))
      ?? (await rows(t, "spots")).find((s) => s.status === "active")!;
    const lisbonRegion = (await rows(t, "serviceRegions")).find((r) => r._id === lisbonSpot.serviceRegionId)!;
    const elsewhere = lisbonRegion.name === "Lisbon" ? london.addressId : lisbon.addressId;
    await expect(me.query(api.reservations.priceQuote, { ...dates, spotId: lisbonSpot._id, deliveryAddressId: elsewhere })).rejects.toThrow(/ADDRESS_OUTSIDE_SERVICE_AREA/);

    const booked = await me.mutation(api.reservations.createReservation, { ...dates, deliveryAddressId: london.addressId });
    expect(booked.currency).toBe("GBP");
    const stored = (await get(t, booked.reservationId))!;
    const londonRegion = (await rows(t, "serviceRegions")).find((r) => r.name === "London")!;
    expect(stored).toMatchObject({ fulfillmentMode: "delivery", deliveryAddressId: london.addressId, serviceRegionId: londonRegion._id, userId: user._id });
    expect((await me.query(api.reservations.tracking, { reservationId: booked.reservationId })).addressFormatted).toBe("1 Soho Square, London W1D 3QB");

    // While the booking is on its way, its address cannot be moved or removed…
    await expect(me.mutation(api.addresses.update, { addressId: london.addressId, formatted: "Somewhere else entirely" })).rejects.toThrow(/ADDRESS_IN_USE/);
    await expect(me.mutation(api.addresses.remove, { addressId: london.addressId })).rejects.toThrow(/ADDRESS_IN_USE/);
    await me.mutation(api.addresses.update, { addressId: london.addressId, label: "Soho flat" }); // a label is only a label
    // …and once it is over, removing the address leaves the booking intact.
    await me.mutation(api.reservations.cancel, { reservationId: booked.reservationId });
    await me.mutation(api.addresses.remove, { addressId: london.addressId });
    const after = (await get(t, booked.reservationId))!;
    expect(after.status).toBe("cancelled");
    expect(after.deliveryAddressId).toBeUndefined();
  });

  test("an address is judged against the caller's own tenant's areas", async () => {
    const t = await seeded();
    const other = await secondTenant(t); // a brand with no service regions of its own
    const outsider = await as(t, other.customerId);
    const added = await outsider.mutation(api.addresses.add, { label: "Hotel", formatted: "Rua Augusta 100, Lisboa", geo: LISBON_HOTEL });
    expect(added.servedBy).toBeNull();
    expect((await outsider.query(api.addresses.list, {}))[0].servedBy).toBeNull();
    // The seeded brand's own customer, same spot on the map: served.
    const local = await asDemo(t, "customer");
    expect((await local.mutation(api.addresses.add, { label: "Second hotel", formatted: "Rua Augusta 102, Lisboa", geo: LISBON_HOTEL })).servedBy?.name).toBe("Lisbon");
  });
});
