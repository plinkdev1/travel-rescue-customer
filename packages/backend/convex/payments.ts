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
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { getInTenant, requireReservation } from "./lib/access";
import { staffMutation, userQuery } from "./lib/functions";
import { runPaymentOp, type PaymentOp } from "./lib/paymentAdapter";
import type { PaymentProvider } from "./lib/payments";
import { PERMISSIONS } from "./lib/rbac";
import { minorAmount } from "./lib/validators";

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
export async function providerContext(ctx: QueryCtx, tenant: Doc<"tenants">): Promise<ProviderContext> {
  const provider = tenant.paymentConfig.activeProvider as PaymentProvider;
  const integration = await ctx.db
    .query("integrations")
    .withIndex("by_tenant_service", (q) => q.eq("tenantId", tenant._id).eq("service", provider))
    .unique();
  const live = integration !== null && integration.secretCiphertext !== undefined && integration.enabled && integration.mode === "live";
  return {
    provider,
    live,
    mode: live ? "live" : "test",
    merchantOfRecord: tenant.paymentConfig.merchantOfRecord,
  };
}

/** Record one provider op into the payments ledger (idempotency-keyed by ref). */
async function recordOp(
  ctx: MutationCtx,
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
    type: result.ledgerType as Doc<"payments">["type"],
    provider: result.provider,
    amountMinor,
    currency: reservation.currency,
    providerRef: result.providerRef,
    status: result.status,
    createdAt: Date.now(),
  });
  return { id, result };
}

/**
 * Provider + deposit state + ledger for a reservation: its customer (their own
 * money) or back-office staff. Providers on the job do not see the ledger.
 */
export const lifecycle = userQuery({
  args: { reservationId: v.id("reservations") },
  handler: async (ctx, { reservationId }) => {
    const { reservation: r } = await requireReservation(ctx, ctx.user, reservationId, ["customer", "staff"]);
    const tenant = (await ctx.db.get(r.tenantId))!;
    const pctx = await providerContext(ctx, tenant);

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
export const captureDeposit = staffMutation({
  permission: PERMISSIONS.DEPOSIT_MANAGE,
  audit: "deposit.capture",
  args: { reservationId: v.id("reservations"), amountMinor: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const r = await getInTenant(ctx, ctx.user.tenantId, args.reservationId);
    const existing = await ctx.db
      .query("payments")
      .withIndex("by_reservation", (q) => q.eq("reservationId", r._id))
      .collect();
    const hold = existing.find((p) => p.type === "deposit_hold");
    if (hold === undefined) throw new ConvexError({ code: "NO_DEPOSIT_HOLD" });
    if (existing.some((p) => p.type === "deposit_capture" || p.type === "deposit_release")) {
      throw new ConvexError({ code: "DEPOSIT_ALREADY_SETTLED" });
    }
    const amount =
      args.amountMinor === undefined ? hold.amountMinor : minorAmount(args.amountMinor, { field: "amountMinor", min: 1, max: hold.amountMinor });
    const tenant = (await ctx.db.get(r.tenantId))!;
    const pctx = await providerContext(ctx, tenant);
    const { result } = await recordOp(ctx, r, pctx, "capture_deposit", amount);
    await ctx.db.patch(hold._id, { status: "captured" });
    await ctx.audit({
      entityType: "reservations",
      entityId: r._id,
      metadata: { amountMinor: amount, currency: r.currency, provider: result.provider, mode: result.mode },
    });
    return { ok: true, amountMinor: amount, provider: result.provider, mode: result.mode };
  },
});
