/**
 * Payout settlement (epic E11, Phase 7 completion). When a reservation reaches a
 * terminal/served state, the "static" parties — the **handler** (dispensed the
 * sealed bag), the **returner** (took the used bag back, usually another city) and
 * the **storage** provider — are paid out of the rental via the pure fee engine
 * (`lib/fees.ts`). The mobile legs (delivery / pickup) and the servicer job settle
 * at their own completion points (driver.completeLeg / servicer.completeJob); this
 * module covers the rest and is **idempotent** (re-running never double-pays a role).
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { computePayouts, applyRule, computeDeliveryPay, DEFAULT_FEE_CONFIG, type FeeRule } from "./lib/fees";
import { requireActor } from "./lib/adminAuth";
import { PERMISSIONS } from "./lib/rbac";

const DAY = 24 * 60 * 60 * 1000;

/**
 * Generate the handler / returner / storage payouts for a reservation, skipping
 * any role that already has a payout row. Returns the lines it created. Safe to
 * call repeatedly (on completion, or from the Admin "settle" action).
 */
export async function settleReservationParties(
  ctx: { db: any },
  r: Doc<"reservations">,
): Promise<{ role: string; amountMinor: number }[]> {
  const tenant = await ctx.db.get(r.tenantId);
  const existing = await ctx.db
    .query("payouts")
    .withIndex("by_reservation", (q: any) => q.eq("reservationId", r._id))
    .collect();
  const paidRoles = new Set(existing.map((p: Doc<"payouts">) => p.payeeRole));

  // Resolve payees from the reservation's recorded parties (fall back to spot owners).
  const handlerSpot = r.handlerSpotId ? await ctx.db.get(r.handlerSpotId) : null;
  const returnSpot = r.returnSpotId ? await ctx.db.get(r.returnSpotId) : null;
  const handlerUserId = r.handlerUserId ?? handlerSpot?.ownerUserId ?? undefined;
  const returnerUserId = r.returnerUserId ?? returnSpot?.ownerUserId ?? undefined;

  const days = Math.max(1, Math.ceil((r.endAt - r.startAt) / DAY));
  const parties = {
    handler: !!handlerUserId && !paidRoles.has("handler"),
    returner: !!returnerUserId && !paidRoles.has("returner"),
    storageDays: handlerUserId && !paidRoles.has("storage") ? days : 0,
  };

  const bd = computePayouts({
    rentalMinor: r.rentalMinor,
    currency: r.currency,
    config: tenant?.feeConfig,
    parties,
  });

  const payeeFor = (role: string) =>
    role === "returner" ? returnerUserId : handlerUserId; // handler + storage → handler payee

  const created: { role: string; amountMinor: number }[] = [];
  for (const line of bd.lines) {
    if (paidRoles.has(line.role)) continue;
    await ctx.db.insert("payouts", {
      tenantId: r.tenantId,
      reservationId: r._id,
      payeeUserId: payeeFor(line.role),
      payeeRole: line.role,
      amountMinor: line.amountMinor,
      currency: r.currency,
      status: "paid",
      createdAt: Date.now(),
    });
    created.push({ role: line.role, amountMinor: line.amountMinor });
  }
  return created;
}

/** Admin/ops trigger to settle the static parties of a reservation (RBAC: payouts:manage). */
export const settle = mutation({
  args: { actorUserId: v.id("users"), reservationId: v.id("reservations") },
  handler: async (ctx, args) => {
    await requireActor(ctx, args.actorUserId, PERMISSIONS.PAYOUTS_MANAGE);
    const r = await ctx.db.get(args.reservationId);
    if (!r) throw new ConvexError({ code: "RESERVATION_NOT_FOUND" });
    if (!["returned", "completed", "disputed"].includes(r.status)) {
      throw new ConvexError({ code: "NOT_SETTLEABLE", status: r.status });
    }
    const created = await settleReservationParties(ctx, r);
    return { ok: true, created };
  },
});

/** The payout ledger for one reservation (Admin detail + customer transparency). */
export const listForReservation = query({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, { reservationId }) => {
    const rows = await ctx.db
      .query("payouts")
      .withIndex("by_reservation", (q) => q.eq("reservationId", reservationId))
      .collect();
    const out = [];
    for (const p of rows) {
      const payee = p.payeeUserId ? await ctx.db.get(p.payeeUserId) : null;
      out.push({
        _id: p._id,
        role: p.payeeRole,
        payeeName: payee?.name ?? null,
        amountMinor: p.amountMinor,
        currency: p.currency,
        status: p.status,
        createdAt: p.createdAt,
      });
    }
    return out;
  },
});

/**
 * Per-capability earnings preview for a provider (partner / driver / servicer / host).
 * Maps the provider's capabilities + type to the tenant's `feeConfig` rules and shows
 * an example amount on a sample rental — read from the single fee config, so what a
 * provider is told they earn always matches admin settings + settlement.
 */
export const ratePreview = query({
  args: { providerUserId: v.id("users"), sampleRentalMinor: v.optional(v.number()) },
  handler: async (ctx, { providerUserId, sampleRentalMinor }) => {
    const user = await ctx.db.get(providerUserId);
    if (!user) throw new ConvexError({ code: "USER_NOT_FOUND" });
    const tenant = await ctx.db.get(user.tenantId);
    const config = { ...DEFAULT_FEE_CONFIG, ...(tenant?.feeConfig ?? {}) };
    const sample = sampleRentalMinor ?? 5000;
    const caps = new Set(user.providerProfile?.capabilities ?? []);
    const type = user.providerProfile?.type;

    const rates: { role: string; basis: string; rule: FeeRule; exampleMinor: number }[] = [];
    const add = (role: string, rule: FeeRule, basis: string) =>
      rates.push({ role, basis, rule, exampleMinor: applyRule(rule, sample) });

    if (caps.has("handover") || caps.has("dispenser")) add("handler", config.handlerFee, "per rental");
    if (caps.has("intake") || caps.has("receiver")) add("returner", config.returnerFee, "per rental");
    if (caps.has("delivery") || caps.has("courier")) add("delivery", config.deliveryFee, "per delivery leg");
    if (caps.has("pickup")) add("pickup", config.pickupFee, "per pickup leg");
    if (caps.has("storage")) add("storage", config.storageFeePerDay, "per day");
    if (type === "servicer" || caps.has("qc_inspector")) add("servicer", config.servicerFee, "per job");

    // Full gig-pay illustration for delivery-capable providers (base + distance + surge, floored).
    const sampleDistanceKm = 3;
    const deliveryGig =
      caps.has("delivery") || caps.has("courier")
        ? computeDeliveryPay({ rentalMinor: sample, legType: "delivery", distanceKm: sampleDistanceKm, config: tenant?.feeConfig })
        : null;

    return {
      currency: tenant?.defaultCurrency ?? "EUR",
      sampleRentalMinor: sample,
      providerType: type ?? null,
      capabilities: [...caps],
      rates,
      sampleDistanceKm,
      deliveryGig,
    };
  },
});
