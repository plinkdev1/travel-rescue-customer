/**
 * Invitations — the only way an account gains a staff or provider role.
 */
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Doc, Id, TableNames } from "./_generated/dataModel";
import { as, asDemo, DAY_MS, lastEmailTo, newUser, registerAccount, secondTenant, seeded, type Backend } from "./test.setup";

afterEach(() => vi.useRealTimers());

const rows = <T extends TableNames>(t: Backend, table: T) => t.run(async (ctx) => (await ctx.db.query(table).collect()) as Doc<T>[]);
const get = <T extends TableNames>(t: Backend, id: Id<T>) => t.run(async (ctx) => (await ctx.db.get(id)) as Doc<T>);

/** A real owner of the seeded tenant (the shared demo accounts cannot send e-mail). */
async function realOwner(t: Backend) {
  const user = await newUser(t, { roles: ["owner"], name: "Olivia Owner" });
  return { user, client: await as(t, user._id) };
}

const driverProfile = { type: "driver" as const, capabilities: ["delivery" as const, "pickup" as const], vehicle: "e-bike", ratingAvg: 0, ratingCount: 0, status: "active" as const };

describe("invitations", () => {
  test("an administrator invites a driver; the driver creates their own account, accepts, and can work", async () => {
    const t = await seeded();
    const owner = await realOwner(t);
    const { invitationId } = await owner.client.mutation(api.invitations.create, { email: "Dana.Driver@Example.com", name: "Dana", roles: ["driver"], providerProfile: driverProfile });

    // The e-mail says who invited them to what, and leads to the driver app's sign-in.
    const mail = (await lastEmailTo(t, "dana.driver@example.com"))!;
    expect(mail.subject).toBe("You're invited to join Travel Rescue");
    expect(mail.text).toContain("Olivia Owner");
    expect(mail.text).toContain("as a driver");
    expect(mail.text).toContain("http://localhost:8084/signin?invited=1&email=dana.driver%40example.com");
    expect((await owner.client.query(api.invitations.list, {})).find((i) => i._id === invitationId)).toMatchObject({ email: "dana.driver@example.com", status: "pending", roles: ["driver"], invitedBy: "Olivia Owner", sentCount: 1 });
    // Nothing exists yet: no account, no role.
    expect((await rows(t, "users")).some((u) => u.email === "dana.driver@example.com")).toBe(false);

    // Dana signs up with that address. Until she accepts she is a customer like any other.
    const dana = await registerAccount(t, "dana.driver@example.com", "driver");
    const before = await dana.client.query(api.users.me, {});
    expect(before).toMatchObject({ roles: ["customer"], permissions: [], pendingInvitations: 1 });
    const open = (await rows(t, "reservations")).find((r) => r.status === "confirmed" && r.fulfillmentMode === "delivery")!;
    await expect(dana.client.mutation(api.driver.acceptLeg, { reservationId: open._id })).rejects.toThrow(/FORBIDDEN/);

    const [mine] = await dana.client.query(api.invitations.mine, {});
    expect(mine).toMatchObject({ _id: invitationId, tenantName: "Travel Rescue", roles: ["driver"], invitedBy: "Olivia Owner", app: "driver", blocked: null });
    expect(await dana.client.mutation(api.invitations.accept, { invitationId })).toEqual({ ok: true, app: "driver" });

    const after = await get(t, dana.userId);
    expect(after.roles).toEqual(["customer", "driver"]);
    expect(after.name).toBe("Dana");
    expect(after.providerProfile).toMatchObject({ type: "driver", status: "active", capabilities: ["delivery", "pickup"] });
    expect((await dana.client.query(api.users.me, {}))?.pendingInvitations).toBe(0);
    expect(await dana.client.query(api.invitations.mine, {})).toEqual([]);
    // She can now do a driver's work.
    expect(await dana.client.mutation(api.driver.acceptLeg, { reservationId: open._id })).toEqual({ ok: true, legType: "delivery" });

    // Both steps are on the audit trail, each under the person who took it.
    expect((await owner.client.query(api.invitations.list, {})).find((i) => i._id === invitationId)).toMatchObject({ status: "accepted" });
    const trail = (await rows(t, "auditLogs")).filter((a) => a.entityId === invitationId).map((a) => [a.action, a.actorUserId]);
    expect(trail).toEqual([["invitation.create", owner.user._id], ["invitation.accept", dana.userId]]);
    // Accepting is once only.
    await expect(dana.client.mutation(api.invitations.accept, { invitationId })).rejects.toThrow(/INVITATION_EXPIRED/);
  });

  test("nobody becomes staff by signing up, whichever app they sign up in", async () => {
    const t = await seeded();
    for (const app of ["admin", "ops", "partner", "driver", "servicer"] as const) {
      const account = await registerAccount(t, `eager.${app}@example.com`, app);
      expect((await account.client.query(api.users.me, {}))?.roles).toEqual(["customer"]);
      await expect(account.client.query(api.admin.overview, {})).rejects.toThrow(/FORBIDDEN/);
      await expect(account.client.query(api.metrics.opsSnapshot, {})).rejects.toThrow(/FORBIDDEN/);
      // There is nothing to accept, and no invitation can be conjured for oneself.
      expect(await account.client.query(api.invitations.mine, {})).toEqual([]);
      await expect(account.client.mutation(api.invitations.create, { email: `eager.${app}@example.com`, roles: ["admin"] })).rejects.toThrow(/FORBIDDEN/);
    }
  });

  test("it can be re-sent a limited number of times, revoked, declined — and it expires", async () => {
    const t = await seeded();
    const owner = await realOwner(t);
    const invite = (email: string) => owner.client.mutation(api.invitations.create, { email, roles: ["agent"] });

    // Re-sending renews it; inviting the same address again replaces the open invitation rather than stacking.
    const first = await invite("ana@example.com");
    await owner.client.mutation(api.invitations.resend, { invitationId: first.invitationId });
    expect((await invite("ana@example.com")).invitationId).toBe(first.invitationId);
    expect((await get(t, first.invitationId)).sentCount).toBe(3);
    await owner.client.mutation(api.invitations.resend, { invitationId: first.invitationId });
    await owner.client.mutation(api.invitations.resend, { invitationId: first.invitationId });
    // Five e-mails to one address is where it stops.
    await expect(owner.client.mutation(api.invitations.resend, { invitationId: first.invitationId })).rejects.toThrow(/INVITATION_SEND_LIMIT/);
    await expect(invite("ana@example.com")).rejects.toThrow(/INVITATION_SEND_LIMIT/);
    expect((await rows(t, "emailOutbox")).filter((m) => m.to.includes("ana@example.com"))).toHaveLength(5);

    // Revoked: gone for the invited person.
    const ana = await registerAccount(t, "ana@example.com", "partner");
    expect(await ana.client.query(api.invitations.mine, {})).toHaveLength(1);
    await owner.client.mutation(api.invitations.revoke, { invitationId: first.invitationId });
    expect(await ana.client.query(api.invitations.mine, {})).toEqual([]);
    await expect(ana.client.mutation(api.invitations.accept, { invitationId: first.invitationId })).rejects.toThrow(/INVITATION_EXPIRED/);
    await expect(owner.client.mutation(api.invitations.revoke, { invitationId: first.invitationId })).rejects.toThrow(/INVITATION_NOT_PENDING/);
    await expect(owner.client.mutation(api.invitations.resend, { invitationId: first.invitationId })).rejects.toThrow(/INVITATION_NOT_PENDING/);

    // Declined by the invited person.
    const second = await invite("ben@example.com");
    const ben = await registerAccount(t, "ben@example.com", "partner");
    await ben.client.mutation(api.invitations.decline, { invitationId: second.invitationId });
    expect((await get(t, second.invitationId)).status).toBe("revoked");
    expect((await get(t, ben.userId)).roles).toEqual(["customer"]);

    // Expired after fourteen days.
    const third = await invite("cy@example.com");
    const cy = await registerAccount(t, "cy@example.com", "partner");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 14 * DAY_MS + 60_000);
    expect(await cy.client.query(api.invitations.mine, {})).toEqual([]);
    await expect(cy.client.mutation(api.invitations.accept, { invitationId: third.invitationId })).rejects.toThrow(/INVITATION_EXPIRED/);
    expect((await owner.client.query(api.invitations.list, {})).find((i) => i._id === third.invitationId)?.status).toBe("expired");
    expect((await get(t, cy.userId)).roles).toEqual(["customer"]);
  });

  test("inviting is bounded by the inviter's own authority and tenant", async () => {
    const t = await seeded();
    const owner = await realOwner(t);
    const admin = await as(t, (await newUser(t, { roles: ["admin"], name: "Adam Admin" }))._id);
    const other = await secondTenant(t);
    const foreign = await t.run(async (ctx) => {
      const region = (await ctx.db.query("serviceRegions").first())!;
      const { _id, _creationTime, ...spot } = (await ctx.db.query("spots").first())!;
      const { _id: _n, _creationTime: _c, ...node } = (await ctx.db.query("nodes").first())!;
      return {
        spotId: await ctx.db.insert("spots", { ...spot, tenantId: other.tenantId, serviceRegionId: region._id }),
        nodeId: await ctx.db.insert("nodes", { ...node, tenantId: other.tenantId, legacySpotId: undefined, ownerUserId: undefined }),
        brandId: await ctx.db.insert("brands", { tenantId: other.tenantId, name: "Their Brand", partnershipType: "paid_placement", tierLevelsAllowed: [1], status: "active", analyticsOptIn: false }),
      };
    });

    // Who may invite at all.
    await expect(t.mutation(api.invitations.create, { email: "x@example.com", roles: ["agent"] })).rejects.toThrow(/UNAUTHENTICATED/);
    await expect((await asDemo(t, "customer")).mutation(api.invitations.create, { email: "x@example.com", roles: ["agent"] })).rejects.toThrow(/FORBIDDEN/);
    // The shared demo administrator cannot make the platform send e-mail to arbitrary addresses.
    await expect((await asDemo(t, "admin")).mutation(api.invitations.create, { email: "x@example.com", roles: ["agent"] })).rejects.toThrow(/DEMO_ACCOUNT_RESTRICTED/);

    // Up to the inviter's own level: an admin invites admins and below; only an owner invites an owner; nobody invites platform staff.
    await expect(admin.mutation(api.invitations.create, { email: "x@example.com", roles: ["owner"] })).rejects.toThrow(/ROLE_NOT_GRANTABLE/);
    await expect(owner.client.mutation(api.invitations.create, { email: "x@example.com", roles: ["platform_admin"] })).rejects.toThrow(/ROLE_NOT_GRANTABLE/);
    expect((await admin.mutation(api.invitations.create, { email: "second.admin@example.com", roles: ["admin"] })).invitationId).toBeDefined();
    expect((await owner.client.mutation(api.invitations.create, { email: "co.owner@example.com", roles: ["owner"] })).invitationId).toBeDefined();

    // Only records of the inviter's own tenant can be handed over.
    await expect(owner.client.mutation(api.invitations.create, { email: "x@example.com", roles: ["spot_owner"], ownsSpotIds: [foreign.spotId] })).rejects.toThrow(/NOT_FOUND/);
    await expect(owner.client.mutation(api.invitations.create, { email: "x@example.com", roles: ["spot_owner"], ownsNodeIds: [foreign.nodeId] })).rejects.toThrow(/NOT_FOUND/);
    await expect(owner.client.mutation(api.invitations.create, { email: "x@example.com", roles: ["merchant"], brandId: foreign.brandId })).rejects.toThrow(/NOT_FOUND/);
    await expect(owner.client.mutation(api.invitations.create, { email: "x@example.com", roles: ["agent"], providerProfile: { type: "agent", capabilities: [], ratingAvg: 0, ratingCount: 0, status: "active", homeNodeId: foreign.nodeId } })).rejects.toThrow(/NOT_FOUND/);

    // Input.
    await expect(owner.client.mutation(api.invitations.create, { email: "not an address", roles: ["agent"] })).rejects.toThrow(/INVALID_INPUT/);
    await expect(owner.client.mutation(api.invitations.create, { email: "x@example.com", roles: [] })).rejects.toThrow(/ROLE_REQUIRED/);
    await expect(owner.client.mutation(api.invitations.create, { email: "x@example.com", roles: ["agent"], customRoleKeys: ["no_such_role"] })).rejects.toThrow(/ROLE_NOT_FOUND/);
    await expect(owner.client.mutation(api.invitations.create, { email: "x@example.com", roles: ["agent"], customRoleKeys: ["owner"] })).rejects.toThrow(/ROLE_NOT_FOUND/);

    // An administrator of another tenant sees and touches none of these invitations.
    const outsider = await as(t, other.adminId);
    expect(await outsider.query(api.invitations.list, {})).toEqual([]);
    const ours = (await owner.client.query(api.invitations.list, {}))[0];
    await expect(outsider.mutation(api.invitations.revoke, { invitationId: ours._id })).rejects.toThrow(/NOT_FOUND/);
    await expect(outsider.mutation(api.invitations.resend, { invitationId: ours._id })).rejects.toThrow(/NOT_FOUND/);
  });

  test("accepting hands over the spot, node and brand the invitation names — and a custom role", async () => {
    const t = await seeded();
    const owner = await realOwner(t);
    await owner.client.mutation(api.admin.saveRole, { key: "night_shift", name: "Night shift", permissions: ["orders:fulfil"] });
    const spot = (await rows(t, "spots")).find((s) => s.tenantId === owner.user.tenantId)!;
    const node = (await rows(t, "nodes")).find((n) => n.legacySpotId === spot._id)!;
    const brand = (await rows(t, "brands")).find((b) => b.ownerUserId === undefined)!;

    const { invitationId } = await owner.client.mutation(api.invitations.create, {
      email: "pat@example.com", roles: ["spot_owner", "merchant"], customRoleKeys: ["night_shift"], ownsSpotIds: [spot._id], ownsNodeIds: [node._id], brandId: brand._id,
    });
    expect((await lastEmailTo(t, "pat@example.com"))!.text).toContain("Night shift");
    // A merchant's home is the admin console.
    expect((await lastEmailTo(t, "pat@example.com"))!.text).toContain("http://localhost:3000/signin?invited=1");
    const pat = await registerAccount(t, "pat@example.com", "admin");
    await pat.client.mutation(api.invitations.accept, { invitationId });

    expect((await get(t, pat.userId)).customRoleKeys).toEqual(["night_shift"]);
    expect((await get(t, spot._id)).ownerUserId).toBe(pat.userId);
    expect((await get(t, node._id)).ownerUserId).toBe(pat.userId);
    expect((await get(t, brand._id)).ownerUserId).toBe(pat.userId);
    expect((await pat.client.query(api.admin.brandPortal, {})).brands.map((b) => b._id)).toEqual([brand._id]);
    await pat.client.mutation(api.nodes.update, { nodeId: node._id, name: "Pat's place" });
  });

  test("an existing customer keeps their account and history; an account with history elsewhere cannot be moved", async () => {
    const t = await seeded();
    const owner = await realOwner(t);
    // A customer who already rents from this brand is invited as a host: same account, same bookings, one more role.
    const regular = await registerAccount(t, "regular@example.com");
    await t.run(async (ctx) => ctx.db.patch(regular.userId, { walletCreditMinor: 700, name: "Regular Rita" }));
    const hostInvite = await owner.client.mutation(api.invitations.create, { email: "regular@example.com", name: "Someone Else", roles: ["host"] });
    await regular.client.mutation(api.invitations.accept, { invitationId: hostInvite.invitationId });
    expect(await get(t, regular.userId)).toMatchObject({ roles: ["customer", "host"], walletCreditMinor: 700, name: "Regular Rita" });

    // Someone with credit at another brand is not silently carried across to this one.
    const other = await secondTenant(t);
    const elsewhere = await registerAccount(t, "elsewhere@example.com");
    await t.run(async (ctx) => ctx.db.patch(elsewhere.userId, { tenantId: other.tenantId, walletCreditMinor: 500 }));
    const crossing = await owner.client.mutation(api.invitations.create, { email: "elsewhere@example.com", roles: ["agent"] });
    expect((await elsewhere.client.query(api.invitations.mine, {}))[0]).toMatchObject({ blocked: "ACCOUNT_BELONGS_TO_ANOTHER_TENANT" });
    await expect(elsewhere.client.mutation(api.invitations.accept, { invitationId: crossing.invitationId })).rejects.toThrow(/ACCOUNT_BELONGS_TO_ANOTHER_TENANT/);
    expect((await get(t, elsewhere.userId)).tenantId).toBe(other.tenantId);
    // A brand-new account, with nothing in it, simply joins the tenant that invited it.
    await t.run(async (ctx) => ctx.db.patch(elsewhere.userId, { walletCreditMinor: 0 }));
    await elsewhere.client.mutation(api.invitations.accept, { invitationId: crossing.invitationId });
    expect(await get(t, elsewhere.userId)).toMatchObject({ tenantId: owner.user.tenantId, roles: ["customer", "agent"] });
  });

  test("platform staff are invited from the command line only", async () => {
    const t = await seeded();
    const invited = await t.mutation(internal.bootstrap.invitePlatformStaff, { email: "ops@example.com", name: "Opal Ops" });
    expect(invited.signInUrl).toBe("http://localhost:8087/signin?invited=1&email=ops%40example.com");
    const ops = await registerAccount(t, "ops@example.com", "ops");
    await expect(ops.client.query(api.metrics.opsSnapshot, {})).rejects.toThrow(/FORBIDDEN/);
    const [mine] = await ops.client.query(api.invitations.mine, {});
    expect(await ops.client.mutation(api.invitations.accept, { invitationId: mine._id })).toEqual({ ok: true, app: "ops" });
    expect((await ops.client.query(api.users.me, {}))?.isPlatformStaff).toBe(true);
    expect((await ops.client.query(api.metrics.opsSnapshot, {})).tenants.length).toBeGreaterThan(0);
    // Not even an owner can take the platform role away or hand it on from an app.
    const owner = await realOwner(t);
    await expect(owner.client.mutation(api.admin.setUserRoles, { userId: ops.userId, roles: ["customer"] })).rejects.toThrow(/ROLE_NOT_GRANTABLE/);
  });
});
