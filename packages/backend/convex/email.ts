/**
 * The one door every e-mail leaves through.
 *
 * `deliver()` either queues the message with Resend (durable queue, retries,
 * batching — the `resend` component) or, when the deployment says
 * `EMAIL_DELIVERY=outbox`, writes it to the `emailOutbox` table so local
 * development and the demo work without a mail provider. With neither a key nor
 * the outbox switch it throws: a production deployment must never silently drop
 * a sign-in link.
 *
 * The mail key is the tenant's `resend` entry in Admin → Integrations (stored
 * encrypted). Until an owner can sign in to enter it, `RESEND_API_KEY` /
 * `EMAIL_FROM` in the deployment's environment are used.
 *
 * Nothing here is callable by a client. The outbox can hold sign-in and
 * password-reset links, so it is readable only from the command line
 * (`npx convex run email:outbox`) or the Convex dashboard.
 */
import { ConvexError, v } from "convex/values";
import { components } from "./_generated/api";
import { internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { appUrl, emailDelivery, fallbackEmailFrom, fallbackResendKey } from "./lib/env";
import { decryptSecret, integrationContext } from "./lib/secret";
import { resolveTenant } from "./lib/tenant";
import { renderAuthEmail, type EmailBrand, type RenderedEmail } from "./lib/emailTemplates";

const RESEND_SERVICE = "resend";

/** The brand a tenant's e-mails carry: its name, colour and logo — never hard-coded. */
export function emailBrand(tenant: Doc<"tenants">): EmailBrand {
  return {
    name: tenant.name,
    primaryColor: tenant.theme?.tokens?.["brand/primary"] ?? "#4F46E5",
    logoUrl: tenant.theme?.logos?.wordmarkUrl,
    siteUrl: appUrl("customer"),
  };
}

type Sender = { apiKey: string; from: string };

/** The tenant's mail key and From address, or the deployment's bootstrap values. */
async function resolveSender(ctx: QueryCtx, tenant: Doc<"tenants">): Promise<Sender | null> {
  const row = await ctx.db
    .query("integrations")
    .withIndex("by_tenant_service", (q) => q.eq("tenantId", tenant._id).eq("service", RESEND_SERVICE))
    .unique();
  if (row !== null && row.enabled && row.secretCiphertext !== undefined) {
    const from = row.config?.from ?? fallbackEmailFrom();
    if (from !== undefined) {
      return { apiKey: await decryptSecret(row.secretCiphertext, integrationContext(tenant._id, RESEND_SERVICE)), from };
    }
  }
  const apiKey = fallbackResendKey();
  const from = fallbackEmailFrom();
  return apiKey !== undefined && from !== undefined ? { apiKey, from } : null;
}

/**
 * Send (or capture) one message on behalf of `tenant`. Runs inside the caller's
 * transaction: if the caller fails, the message is not sent.
 */
export async function deliver(
  ctx: MutationCtx,
  tenant: Doc<"tenants">,
  message: { to: string; email: RenderedEmail },
): Promise<void> {
  if (emailDelivery() === "outbox") {
    await ctx.db.insert("emailOutbox", {
      to: [message.to],
      from: `${tenant.name} <outbox@localhost>`,
      subject: message.email.subject,
      text: message.email.text,
      html: message.email.html,
      createdAt: Date.now(),
    });
    return;
  }
  const sender = await resolveSender(ctx, tenant);
  if (sender === null) {
    throw new ConvexError({
      code: "EMAIL_NOT_CONFIGURED",
      message:
        "E-mail is not set up for this deployment. Add a Resend key and a From address in Admin → Integrations " +
        "(or set RESEND_API_KEY and EMAIL_FROM), or set EMAIL_DELIVERY=outbox for local development.",
    });
  }
  await ctx.runMutation(components.resend.lib.sendEmail, {
    options: { apiKey: sender.apiKey, initialBackoffMs: 30_000, retryAttempts: 5, testMode: false },
    from: sender.from,
    to: [message.to],
    subject: message.email.subject,
    text: message.email.text,
    html: message.email.html,
  });
}

/** The locale to write to an address in: the account's, else the tenant's default. */
async function localeFor(ctx: QueryCtx, tenant: Doc<"tenants">, email: string): Promise<string> {
  const user = await ctx.db
    .query("users")
    .withIndex("by_email", (q) => q.eq("email", email.toLowerCase().normalize("NFC")))
    .first();
  return user?.locale ?? tenant.defaultLocale;
}

/**
 * The sender the sign-in components call. It has the argument shape of the
 * Resend component's `lib.sendEmail` (that is what the library expects to be
 * handed), but it ignores the key and From address it is given — those are
 * placeholders — and re-renders the library's fixed English text in the brand's
 * layout before handing the message to `deliver()`.
 *
 * Sign-in e-mails are sent by the deployment's primary tenant: the person is not
 * signed in yet, so their tenant is not known.
 */
export const sendFromAuth = internalMutation({
  args: {
    options: v.any(),
    from: v.string(),
    to: v.array(v.string()),
    subject: v.optional(v.string()),
    text: v.optional(v.string()),
    html: v.optional(v.string()),
  },
  returns: v.string(),
  handler: async (ctx, args) => {
    const tenant = await resolveTenant(ctx);
    const brand = emailBrand(tenant);
    for (const to of args.to) {
      const locale = await localeFor(ctx, tenant, to);
      await deliver(ctx, tenant, { to, email: renderAuthEmail(brand, { subject: args.subject, text: args.text }, locale) });
    }
    // The library ignores the returned id; Resend's own id stays inside its component.
    return "queued";
  },
});

/**
 * Captured e-mails, newest first — for local development and end-to-end tests
 * (`npx convex run email:outbox '{"to":"someone@example.com"}'`). Internal: a row
 * can hold a sign-in link.
 */
export const outbox = internalQuery({
  args: { to: v.optional(v.string()), limit: v.optional(v.number()) },
  handler: async (ctx, { to, limit }) => {
    const rows = await ctx.db
      .query("emailOutbox")
      .withIndex("by_created")
      .order("desc")
      .take(Math.min(Math.max(limit ?? 20, 1), 100));
    const wanted = to?.toLowerCase();
    return rows
      .filter((r) => wanted === undefined || r.to.some((address) => address.toLowerCase() === wanted))
      .map((r) => ({ to: r.to, subject: r.subject, text: r.text ?? "", createdAt: r.createdAt }));
  },
});

/** Empty the outbox (development). */
export const clearOutbox = internalMutation({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("emailOutbox").take(500);
    for (const row of rows) await ctx.db.delete(row._id);
    return { deleted: rows.length };
  },
});
