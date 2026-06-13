import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);

test("healthcheck records and reads back via the in-memory backend", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(api.healthcheck.record, { ok: true });
  const res = await t.query(api.healthcheck.ping, {});
  expect(res).toEqual({ ok: true, count: 1 });
});
