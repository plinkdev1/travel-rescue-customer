/**
 * File storage — upload-url minting + attach (avatar) + resolve.
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

describe("file storage (avatars)", () => {
  test("upload URL mints; attach + resolve works", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.seed.run, {});
    const customer = (await t.query(api.users.getDemoCustomer, {}))!;

    const uploadUrl = await t.mutation(api.storage.generateUploadUrl, {});
    expect(typeof uploadUrl).toBe("string");

    const storageId = await t.run(async (ctx: any) => await ctx.storage.store(new Blob(["png-bytes"], { type: "image/png" })));
    await t.mutation(api.users.setAvatar, { userId: customer._id, storageId });

    const me = (await t.query(api.users.getDemoCustomer, {}))!;
    expect(me.avatarStorageId).toBe(storageId);
    expect(typeof (await t.query(api.storage.url, { storageId }))).toBe("string");
  });
});
