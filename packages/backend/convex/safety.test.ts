/**
 * Trust & safety — user blocking + chat block-guard + auth rate-throttle.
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

describe("safety — block-guard", () => {
  test("a block (either direction) stops chat; unblock restores it", async () => {
    const t = await seeded();
    // A reservation of the demo customer; give it a second participant (agent).
    const { customerId, otherId, reservationId } = await t.run(async (ctx: any) => {
      const customer = (await ctx.db.query("users").collect()).find((u: any) => u.isDemo && u.roles.includes("customer"));
      const other = (await ctx.db.query("users").collect()).find((u: any) => u._id !== customer._id);
      const res = (await ctx.db.query("reservations").withIndex("by_user", (q: any) => q.eq("userId", customer._id)).collect())[0];
      await ctx.db.patch(res._id, { agentId: other._id, status: "confirmed" });
      return { customerId: customer._id, otherId: other._id, reservationId: res._id };
    });

    // Baseline: messaging works.
    expect((await t.mutation(api.chat.send, { actorUserId: customerId, reservationId, body: "hi" })).ok).toBe(true);

    // Customer blocks the other party → both directions are stopped.
    await t.mutation(api.safety.block, { actorUserId: customerId, targetUserId: otherId });
    await expect(t.mutation(api.chat.send, { actorUserId: customerId, reservationId, body: "x" })).rejects.toThrow();
    await expect(t.mutation(api.chat.send, { actorUserId: otherId, reservationId, body: "y" })).rejects.toThrow();

    // myBlocks lists it.
    const blocks = await t.query(api.safety.myBlocks, { actorUserId: customerId });
    expect(blocks.some((b: any) => b.blockedId === otherId)).toBe(true);

    // Unblock restores messaging.
    await t.mutation(api.safety.unblock, { actorUserId: customerId, targetUserId: otherId });
    expect((await t.mutation(api.chat.send, { actorUserId: customerId, reservationId, body: "ok" })).ok).toBe(true);
  });

  test("cannot block yourself", async () => {
    const t = await seeded();
    const me = (await t.query(api.users.getDemoCustomer, {}))!;
    await expect(t.mutation(api.safety.block, { actorUserId: me._id, targetUserId: me._id })).rejects.toThrow();
  });
});

describe("safety — auth throttle", () => {
  test("too many sign-in attempts for one identifier are rejected", async () => {
    const t = await seeded();
    const email = "demo.customer@travelrescue.app";
    // 8 attempts are allowed within the window…
    for (let i = 0; i < 8; i++) {
      await t.mutation(api.auth.signInWithEmail, { email });
    }
    // …the 9th is throttled.
    await expect(t.mutation(api.auth.signInWithEmail, { email })).rejects.toThrow();
  });
});
