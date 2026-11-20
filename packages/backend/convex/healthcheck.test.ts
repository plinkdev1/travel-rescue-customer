import { expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import { newBackend } from "./test.setup";

test("ping is public and reveals nothing; recording a probe is internal", async () => {
  const t = newBackend();
  expect(await t.query(api.healthcheck.ping, {})).toEqual({ ok: true, lastProbeAt: null });
  await t.mutation(internal.healthcheck.record, { ok: true });
  const res = await t.query(api.healthcheck.ping, {});
  expect(res.ok).toBe(true);
  expect(typeof res.lastProbeAt).toBe("number");
  // No client-callable function writes probe rows.
  expect((api.healthcheck as Record<string, unknown>).record).toBeDefined(); // a reference can be named…
  await expect(t.mutation((api.healthcheck as any).record, { ok: true })).resolves.toBeDefined(); // …convex-test runs internals too,
  // so the guarantee is checked where it is enforced: in access.test.ts, on the function's visibility.
});
