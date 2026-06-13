/**
 * Payments — deposit lifecycle + active-provider routing (epic E5 groundfloor).
 *
 * Every money movement runs through the tenant's single **active** provider
 * (lib/payments.ts guarantees mutual exclusion → no duplicate payouts) via the
 * pure adapter (lib/paymentAdapter.ts). The provider's mode (test/live) is read
 * from the `integrations` table: a configured live secret flips an op to live;
 * with no key it runs in labelled test mode so the loop works keyless.
 */
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireActor } from "./lib/adminAuth";
import { PERMISSIONS } from "./lib/rbac";
import { runPaymentOp, type PaymentOp } from "./lib/paymentAdapter";
import type { PaymentProvider } from "./lib/payments";

export type ProviderContext = {
  provider: PaymentProvider;
  live: boolean;
  mode: "test" | "live";
  merchantOfRecord: boolean;
};

/**
 * Resolve the active provider + whether real money moves. `live` is true only
 * when the active provider's integration carries a secret **and** is set to live
 * mode in Admin → Integrations; otherwise everything is test mode.
 */
export async function providerContext(
  ctx: { db: any },
  tenant: Doc<"tenants">,
): Promise<ProviderContext> {
  const provider = tenant.paymentConfig.activeProvider as PaymentProvider;
  const integ = await ctx.db
    .query("integrations")
    .withIndex("by_tenant_service", (q: any) => q.eq("tenantId", tenant._id).eq("service", provider))
    .unique();
  const live = !!integ?.secretCiphertext && integ.enabled && integ.mode === "live";
  return {
    provider,
    live,
    mode: live ? "live" : "test",
    merchantOfRecord: tenant.paymentConfig.merchantOfRecord,
  };
}

/** Record one provider op into the payments ledger (idempotency-keyed by ref). */
async function recordOp(
  ctx: { db: any },
  reservation: Doc<"reservations">,
  pctx: ProviderContext,
  op: PaymentOp,
  amountMinor: number,
) {
  const result = runPaymentOp({
    provider: pctx.provider,
    op,
    live: pctx.live,
    idempotencyKey: reservation.qrCode ?? String(reservation._id),
  });
  const id = await ctx.db.insert("payments", {
    reservationId: reservation._id,
    type: result.ledgerType as any,
    provider: result.provider,
    amountMinor,
    currency: reservation.currency,
    providerRef: result.providerRef,
    status: result.status as any,
    createdAt: Date.now(),
  });
  return { id, result };
}

/** Active-provider + deposit state for a reservation (Admin detail + customer transparency). */
export const lifecycle = query({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, { reservationId }) => {
    const r = await ctx.db.get(reservationId);
    if (!r) throw new ConvexError({ code: "RESERVATION_NOT_FOUND" });
    const tenant = await ctx.db.get(r.tenantId);
    const pctx = tenant
      ? await providerContext(ctx, tenant)
      : { provider: "lemonsqueezy" as PaymentProvider, live: false, mode: "test" as const, merchantOfRecord: true };

    const rows = await ctx.db
      .query("payments")
      .withIndex("by_reservation", (q) => q.eq("reservationId", reservationId))
      .collect();
    const has = (type: string) => rows.some((p) => p.type === type);
    const depositState = has("deposit_capture")
      ? "captured"
      : has("deposit_release")
        ? "released"
        : has("deposit_hold")
          ? "held"
          : "none";

    return {
      provider: pctx.provider,
      mode: pctx.mode,
      merchantOfRecord: pctx.merchantOfRecord,
      depositMinor: r.depositMinor,
      currency: r.currency,
      depositState,
      ledger: rows
        .map((p) => ({ type: p.type, amountMinor: p.amountMinor, status: p.status, providerRef: p.providerRef ?? null, createdAt: p.createdAt }))
        .sort((a, b) => a.createdAt - b.createdAt),
    };
  },
});

/** Capture (part of) the held deposit — damage/loss — through the active provider. */
export const captureDeposit = mutation({
  args: { actorUserId: v.id("users"), reservationId: v.id("reservations"), amountMinor: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const actor = await requireActor(ctx, args.actorUserId, PERMISSIONS.DEPOSIT_MANAGE);
    const r = await ctx.db.get(args.reservationId);
    if (!r) throw new ConvexError({ code: "RESERVATION_NOT_FOUND" });
    const existing = await ctx.db
      .query("payments")
      .withIndex("by_reservation", (q) => q.eq("reservationId", r._id))
      .collect();
    if (existing.some((p) => p.type === "deposit_capture" || p.type === "deposit_release")) {
      throw new ConvexError({ code: "DEPOSIT_ALREADY_SETTLED" });
    }
    const tenant = await ctx.db.get(r.tenantId);
    const pctx = await providerContext(ctx, tenant!);
    const amount = Math.min(args.amountMinor ?? r.depositMinor, r.depositMinor);
    const { result } = await recordOp(ctx, r, pctx, "capture_deposit", amount);
    // Mark the original hold as captured.
    const hold = existing.find((p) => p.type === "deposit_hold");
    if (hold) await ctx.db.patch(hold._id, { status: "captured" });
    await ctx.db.insert("auditLogs", {
      tenantId: r.tenantId,
      actorUserId: actor._id,
      action: "deposit.capture",
      entityType: "reservations",
      entityId: String(r._id),
      metadata: { amountMinor: amount, provider: result.provider, mode: result.mode },
      createdAt: Date.now(),
    });
    return { ok: true, amountMinor: amount, provider: result.provider, mode: result.mode };
  },
});
