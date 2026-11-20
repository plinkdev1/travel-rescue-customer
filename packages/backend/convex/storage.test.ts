/**
 * File uploads — every file has an owner, a checked type and size, and is
 * removed when it is replaced.
 */
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { as, asDemo, newUser, seeded, type Backend, type Role } from "./test.setup";

/** A real account with the given roles (the shared demo accounts cannot upload). */
async function account(t: Backend, ...roles: Role[]) {
  const user = await newUser(t, { roles: roles.length > 0 ? roles : ["customer"] });
  return { user, client: await as(t, user._id) };
}

const store = (t: Backend, type: string, bytes = "image-bytes") =>
  t.run(async (ctx) => (await ctx.storage.store(new Blob([bytes], { type }))) as Id<"_storage">);

describe("file storage", () => {
  test("upload → register → attach → show; replacing an avatar deletes the old file", async () => {
    const t = await seeded();
    const { user, client: customer } = await account(t);

    const upload = await customer.mutation(api.storage.generateUploadUrl, { purpose: "avatar" });
    expect(typeof upload.url).toBe("string");
    expect(upload.contentTypes).toEqual(["image/jpeg", "image/png", "image/webp"]);

    const first = await store(t, "image/png");
    expect(await customer.mutation(api.storage.register, { storageId: first, purpose: "avatar" })).toMatchObject({ contentType: "image/png" });
    await customer.mutation(api.users.setAvatar, { storageId: first });
    expect((await t.run(async (ctx) => (await ctx.db.get(user._id))!)).avatarStorageId).toBe(first);
    expect(typeof (await customer.query(api.users.me, {}))?.avatarUrl).toBe("string");
    // An avatar is public: anyone can be shown it.
    expect(typeof (await t.query(api.storage.url, { storageId: first }))).toBe("string");

    const second = await store(t, "image/webp");
    await customer.mutation(api.storage.register, { storageId: second, purpose: "avatar" });
    await customer.mutation(api.users.setAvatar, { storageId: second });
    expect(await t.query(api.storage.url, { storageId: first })).toBeNull();
    expect(await t.run(async (ctx) => ctx.db.system.get(first))).toBeNull(); // gone from storage, not just unlinked

    await customer.mutation(api.users.removeAvatar, {});
    expect(await t.run(async (ctx) => ctx.db.system.get(second))).toBeNull();
  });

  test("only a signed-in caller can upload, and only what the purpose allows", async () => {
    const t = await seeded();
    await expect(t.mutation(api.storage.generateUploadUrl, { purpose: "avatar" })).rejects.toThrow(/UNAUTHENTICATED/);
    const { client: customer } = await account(t);
    // Brand and theme assets are for staff who manage them.
    await expect(customer.mutation(api.storage.generateUploadUrl, { purpose: "theme_asset" })).rejects.toThrow(/FORBIDDEN/);
    expect(typeof (await (await account(t, "admin")).client.mutation(api.storage.generateUploadUrl, { purpose: "theme_asset" })).url).toBe("string");
    // The shared demo accounts cannot upload at all — not even the demo administrator.
    await expect((await asDemo(t, "admin")).mutation(api.storage.generateUploadUrl, { purpose: "theme_asset" })).rejects.toThrow(/DEMO_ACCOUNT_RESTRICTED/);

    // The wrong type is refused — and the upload is deleted, not left lying around.
    for (const type of ["text/html", "image/svg+xml", "application/javascript"]) {
      const storageId = await store(t, type, "<script>alert(1)</script>");
      await expect(customer.mutation(api.storage.register, { storageId, purpose: "avatar" })).rejects.toThrow(/FILE_TYPE_NOT_ALLOWED/);
      // convex-test rolls a throwing mutation back, so check the rule where it holds: nothing was registered.
      expect(await t.run(async (ctx) => ctx.db.query("files").withIndex("by_storage", (q) => q.eq("storageId", storageId)).unique())).toBeNull();
    }
    const huge = await store(t, "image/png", "x".repeat(5 * 1024 * 1024 + 1));
    await expect(customer.mutation(api.storage.register, { storageId: huge, purpose: "avatar" })).rejects.toThrow(/FILE_TOO_LARGE/);
  });

  test("a file can only be used by the account that registered it, for what it was registered as", async () => {
    const t = await seeded();
    const { client: customer } = await account(t);
    const { client: driver } = await account(t, "driver");

    const unregistered = await store(t, "image/png");
    await expect(customer.mutation(api.users.setAvatar, { storageId: unregistered })).rejects.toThrow(/FILE_NOT_FOUND/);
    expect(await t.query(api.storage.url, { storageId: unregistered })).toBeNull();

    const theirs = await store(t, "image/png");
    await driver.mutation(api.storage.register, { storageId: theirs, purpose: "avatar" });
    await expect(customer.mutation(api.users.setAvatar, { storageId: theirs })).rejects.toThrow(/FILE_NOT_FOUND/);
    await expect(customer.mutation(api.storage.register, { storageId: theirs, purpose: "avatar" })).rejects.toThrow(/FILE_NOT_FOUND/);

    const claim = await store(t, "image/png");
    await customer.mutation(api.storage.register, { storageId: claim, purpose: "claim_photo" });
    await expect(customer.mutation(api.users.setAvatar, { storageId: claim })).rejects.toThrow(/FILE_NOT_FOUND/);
    // A private file is shown to its owner and the back office — not to the public or to other customers.
    expect(typeof (await customer.query(api.storage.url, { storageId: claim }))).toBe("string");
    expect(typeof (await (await asDemo(t, "admin")).query(api.storage.url, { storageId: claim }))).toBe("string");
    expect(await t.query(api.storage.url, { storageId: claim })).toBeNull();
    expect(await (await asDemo(t, "merchant")).query(api.storage.url, { storageId: claim })).toBeNull();
  });

  test("the daily clean-up removes uploads nobody registered, and leaves attached files alone", async () => {
    const t = await seeded();
    const { client: customer } = await account(t);
    const avatar = await store(t, "image/png");
    await customer.mutation(api.storage.register, { storageId: avatar, purpose: "avatar" });
    await customer.mutation(api.users.setAvatar, { storageId: avatar });
    const abandoned = await store(t, "image/png");

    // Nothing is old enough yet.
    expect((await t.mutation(internal.storage.removeOrphans, {})).removed).toBe(0);
    // A day later the abandoned upload goes; the avatar stays.
    await t.run(async (ctx) => {
      const marker = (await ctx.db.query("migrations").collect()).find((m) => m.name === "files.adoptExisting")!;
      await ctx.db.patch(marker._id, { completedAt: 0 });
    });
    const realNow = Date.now;
    Date.now = () => realNow() + 25 * 60 * 60 * 1000;
    try {
      expect((await t.mutation(internal.storage.removeOrphans, {})).removed).toBe(1);
    } finally {
      Date.now = realNow;
    }
    expect(await t.run(async (ctx) => ctx.db.system.get(abandoned))).toBeNull();
    expect(await t.run(async (ctx) => ctx.db.system.get(avatar))).not.toBeNull();
  });
});
