/**
 * TEMPORARY security-audit reproduction (deleted before the audit finishes).
 * Provider-side (agent / driver / host) assignment + self-dealing checks. Each
 * caller passes its OWN id (assume authentic identity).
 */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);
const DAY = 86_400_000;
const rows = (t: any, table: string) => t.run(async (ctx: any) => ctx.db.query(table).collect());

async function seeded() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.run, {});
  const pub = async (fn: any) => ((await t.query(fn, {})) as any)._id;
  const ids = {
    admin: await pub(api.admin.getDemoAdmin), customer: await pub(api.users.getDemoCustomer),
    agent: await pub(api.users.getDemoAgent), driver: await pub(api.users.getDemoDriver),
  };
  const host = await t.run(async (ctx: any) => (await ctx.db.query("users").collect()).find((u: any) => u.roles.includes("host"))._id);
  const list: any[] = await t.query(api.admin.listReservations, {});
  return { t, ...ids, host, list };
}

describe("AUDIT provider-1: no assignment checks on jobs / legs / live location", () => {
  test("a second driver takes over an assigned delivery (and its tips + chat seat); any agent re-assigns a job and spoofs the live location", async () => {
    const { t, admin, customer, agent, driver, list } = await seeded();
    const active = list.find((r) => r.status === "active")!; // seeded: delivered by `driver`, agent = `agent`
    const confirmed = list.find((r) => r.status === "confirmed")!;

    // A rival driver account (provisioned the normal way).
    const rival: any = await t.mutation(api.admin.createUser, { actorUserId: admin, email: "rival@x.test", name: "Rival Driver", roles: ["driver"] });

    // Seeded delivery leg is assigned to `driver`; give the confirmed one to him first.
    await t.mutation(api.driver.acceptLeg, { actorDriverId: driver, reservationId: confirmed._id });
    expect((await t.run(async (ctx: any) => ctx.db.get(confirmed._id))).deliveryDriverId).toBe(driver);
    // The rival simply accepts the same leg: assignment overwritten, no "already taken" guard, no capability check
    // (the rival has NO provider profile / capabilities at all).
    await t.mutation(api.driver.acceptLeg, { actorDriverId: rival.userId, reservationId: confirmed._id });
    expect((await t.run(async (ctx: any) => ctx.db.get(confirmed._id))).deliveryDriverId).toBe(rival.userId);
    // The customer's tip now goes to the rival, and the rival is a chat participant.
    await t.mutation(api.reservations.tipDriver, { userId: customer, reservationId: confirmed._id, amountMinor: 500 });
    expect((await rows(t, "payouts")).find((p: any) => p.payeeRole === "tip").payeeUserId).toBe(rival.userId);
    await t.mutation(api.chat.send, { actorUserId: rival.userId, reservationId: confirmed._id, body: "I'm your driver now" });

    // Agent side: a brand-new agent steals a job assigned to the seeded agent...
    const newAgent: any = await t.mutation(api.admin.createUser, { actorUserId: admin, email: "agent2@x.test", name: "Agent Two", roles: ["agent"] });
    expect((await t.run(async (ctx: any) => ctx.db.get(active._id))).agentId).toBe(agent);
    await t.mutation(api.partner.acceptJob, { actorAgentId: newAgent.userId, reservationId: active._id });
    expect((await t.run(async (ctx: any) => ctx.db.get(active._id))).agentId).toBe(newAgent.userId);
    // ...and overwrites the live position the customer is watching (any reservation, any coordinates).
    await t.mutation(api.partner.broadcastLocation, { actorAgentId: newAgent.userId, reservationId: active._id, geo: { lat: 999, lng: -999 }, heading: 12345 });
    const track: any = await t.query(api.reservations.tracking, { reservationId: active._id });
    expect(track.moverLocation.geo).toEqual({ lat: 999, lng: -999 });
    // the location row still claims to be the original agent's
    expect((await rows(t, "agentLocations"))[0].agentId).toBe(agent);
  });
});

describe("AUDIT provider-2: host walk-in self-dealing", () => {
  test("a host fabricates a 'cash' walk-in, walks it to completed alone, and is paid handler + storage from the platform ledger", async () => {
    const { t, host } = await seeded();
    const info: any = await t.query(api.host.myHostInfo, { hostId: host });
    const luxury = info.tiers[info.tiers.length - 1];
    const before = (await rows(t, "payouts")).filter((p: any) => p.payeeUserId === host).reduce((s: number, p: any) => s + p.amountMinor, 0);

    const walk: any = await t.mutation(api.host.createWalkInReservation, {
      actorHostId: host, tierId: luxury._id, startAt: Date.now(), endAt: Date.now() + 30 * DAY, quantity: 50, guestName: "Nobody",
    });
    // No customer, no payment processor, no second party: the host's ORDERS_FULFIL is enough for every hop.
    for (const to of ["active", "return_initiated", "returned", "completed"]) {
      await t.mutation(api.partner.advanceStatus, { actorAgentId: host, reservationId: walk.reservationId, to });
    }
    const mine = (await rows(t, "payouts")).filter((p: any) => p.payeeUserId === host && p.reservationId === walk.reservationId);
    const earned = mine.reduce((s: number, p: any) => s + p.amountMinor, 0);
    expect(mine.map((p: any) => p.payeeRole).sort()).toEqual(["handler", "storage"]);
    expect(mine.every((p: any) => p.status === "paid")).toBe(true);
    console.log(`[audit] host walk-in: recorded cash total ${walk.totalMinor} minor; host payouts ${earned} minor (before: ${before})`);
    expect(earned).toBeGreaterThan(1_000_000);
    // a guest "customer" user row is created on every call (unbounded user creation by a provider)
    expect((await rows(t, "users")).some((u: any) => u.name === "Nobody" && u.roles[0] === "customer")).toBe(true);
  });
});

describe("AUDIT provider-3: anonymous caller completes orders and triggers payouts", () => {
  test("ids from public queries are enough to push a stranger's order to completed and mint 'paid' payouts", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.seed.run, {});
    // everything below is the public API, no token
    const agent: any = await t.query(api.users.getDemoAgent, {});
    const q: any[] = await t.query(api.partner.queue, {});
    const job = q.find((j) => j.status === "active")!;
    const before = (await rows(t, "payouts")).filter((p: any) => p.reservationId === job._id && p.status === "paid").length;
    for (const to of ["return_initiated", "returned", "completed"]) {
      await t.mutation(api.partner.advanceStatus, { actorAgentId: agent._id, reservationId: job._id, to });
    }
    const after = (await rows(t, "payouts")).filter((p: any) => p.reservationId === job._id);
    console.log("[audit] payouts on the hijacked order:", JSON.stringify(after.map((p: any) => [p.payeeRole, p.amountMinor, p.status])), "paid before:", before);
    expect((await t.run(async (ctx: any) => ctx.db.get(job._id))).status).toBe("completed");
  });
});
