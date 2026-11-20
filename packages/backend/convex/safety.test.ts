/**
 * Trust & safety — user blocking + chat block-guard + auth rate-throttle.
 */
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { as, codeFrom, demoUser, lastEmailTo, seeded, type Backend } from "./test.setup";

describe("safety — block-guard", () => {
  async function sharedBooking(t: Backend) {
    // A booking of the demo customer with the demo agent assigned to it.
    return await t.run(async (ctx) => {
      const users = await ctx.db.query("users").collect();
      const customer = users.find((u) => u.isDemo && u.roles.includes("customer"))!;
      const other = users.find((u) => u.roles.includes("agent"))!;
      const res = (await ctx.db.query("reservations").withIndex("by_user", (q) => q.eq("userId", customer._id)).collect())[0];
      await ctx.db.patch(res._id, { agentId: other._id, status: "confirmed" });
      return { customerId: customer._id, otherId: other._id, reservationId: res._id };
    });
  }

  test("a block (either direction) stops chat; unblock restores it", async () => {
    const t = await seeded();
    const { customerId, otherId, reservationId } = await sharedBooking(t);
    const customer = await as(t, customerId);
    const other = await as(t, otherId);

    // Baseline: messaging works.
    expect((await customer.mutation(api.chat.send, { reservationId, body: "hi" })).ok).toBe(true);

    // Customer blocks the other party → both directions are stopped.
    await customer.mutation(api.safety.block, { reservationId, targetUserId: otherId });
    await expect(customer.mutation(api.chat.send, { reservationId, body: "x" })).rejects.toThrow(/BLOCKED/);
    await expect(other.mutation(api.chat.send, { reservationId, body: "y" })).rejects.toThrow(/BLOCKED/);

    // myBlocks lists it — for the blocker only.
    expect((await customer.query(api.safety.myBlocks, {})).some((b) => b.blockedId === otherId)).toBe(true);
    expect(await other.query(api.safety.myBlocks, {})).toEqual([]);

    // Unblock restores messaging.
    await customer.mutation(api.safety.unblock, { targetUserId: otherId });
    expect((await customer.mutation(api.chat.send, { reservationId, body: "ok" })).ok).toBe(true);
  });

  test("a block is made from a shared booking: not on yourself, not on a stranger, not through someone else's booking", async () => {
    const t = await seeded();
    const { customerId, otherId, reservationId } = await sharedBooking(t);
    const customer = await as(t, customerId);
    await expect(customer.mutation(api.safety.block, { reservationId, targetUserId: customerId })).rejects.toThrow(/CANNOT_BLOCK_SELF/);
    // Someone who is not on this booking cannot be blocked through it (and their name is not revealed).
    const driver = await demoUser(t, "driver");
    await expect(customer.mutation(api.safety.block, { reservationId, targetUserId: driver._id })).rejects.toThrow(/NOT_FOUND/);
    // Someone who is not on this booking cannot use it to block its people.
    await expect((await as(t, driver._id)).mutation(api.safety.block, { reservationId, targetUserId: otherId })).rejects.toThrow(/NOT_FOUND/);
    await expect(t.mutation(api.safety.block, { reservationId, targetUserId: otherId })).rejects.toThrow(/UNAUTHENTICATED/);
  });
});

describe("safety — sign-in throttles", () => {
  test("repeated wrong passwords for one account are slowed, then refused", async () => {
    const t = await seeded();
    const email = "throttle@example.com";
    const password = "correct horse battery staple 42";
    const started = await t.mutation(api.auth.customer.signUpWithEmailPassword, { email, password });
    if (!started.success) throw new Error("sign-up refused");
    await t.mutation(api.auth.customer.completeSignUpWithEmailPassword, {
      emailCode: codeFrom((await lastEmailTo(t, email))!.text),
      browserSecret: started.browserSecret,
    });
    let limited = false;
    for (let i = 0; i < 40 && !limited; i++) {
      const attempt = await t.mutation(api.auth.customer.signInWithEmailPassword, { email, password: `wrong password ${i} 12345` });
      limited = attempt.status === "error" && attempt.userError.error === "RATE_LIMITED";
    }
    expect(limited).toBe(true);
    // While throttled, even the right password does not get in.
    const right = await t.mutation(api.auth.customer.signInWithEmailPassword, { email, password });
    expect(right).toMatchObject({ status: "error", userError: { error: "RATE_LIMITED" } });
  });

  test("demo sign-in is limited per network address", async () => {
    const t = await seeded();
    let limited = false;
    for (let i = 0; i < 30 && !limited; i++) {
      const result = await t.mutation(api.auth.signInDemo, { role: "customer" });
      limited = result.status === "error" && result.userError.error === "RATE_LIMITED";
    }
    expect(limited).toBe(true);
    // Another address is not affected.
    const elsewhere = t.withRequestMetadata({ ip: "198.51.100.9" });
    expect((await elsewhere.mutation(api.auth.signInDemo, { role: "customer" })).status).toBe("complete");
  });
});
