/**
 * Getting the first people in — command line only.
 *
 *   npx convex run bootstrap:inviteOwner '{"email":"you@example.com"}'
 *   npx convex run bootstrap:invitePlatformStaff '{"email":"you@example.com"}'
 *
 * Both create an invitation (invitations.ts). The person then creates their
 * account in the Admin console (owner) or the internal-ops console (platform
 * staff) with that e-mail address — which proves it is theirs — and accepts.
 * These are internal functions: only someone who can run commands against the
 * deployment can call them, so authority can never be self-granted from an app.
 */
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { resolveTenant } from "./lib/tenant";

type Invited = { invitationId: string; emailed: boolean; signInUrl: string };

function nextStep(result: Invited, email: string): string {
  return result.emailed
    ? `Invitation e-mailed to ${email}. They create their account at ${result.signInUrl} and accept.`
    : `E-mail is not set up, so nothing was sent. Ask ${email} to create their account at ${result.signInUrl} — the invitation is waiting for that address.`;
}

/** Invite a tenant's owner (the tenant with `slug`, or the deployment's primary tenant). */
export const inviteOwner = internalMutation({
  args: { email: v.string(), slug: v.optional(v.string()), name: v.optional(v.string()) },
  handler: async (ctx, args): Promise<Invited & { next: string }> => {
    const tenant = await resolveTenant(ctx, { slug: args.slug });
    if (args.slug !== undefined && tenant.slug !== args.slug) throw new ConvexError({ code: "TENANT_NOT_FOUND" });
    const result: Invited = await ctx.runMutation(internal.invitations.createFromCommandLine, {
      email: args.email,
      roles: ["owner"],
      tenantId: tenant._id,
      name: args.name,
    });
    return { ...result, next: nextStep(result, args.email) };
  },
});

/** Invite platform staff: the people who operate the deployment across every tenant. */
export const invitePlatformStaff = internalMutation({
  args: { email: v.string(), name: v.optional(v.string()) },
  handler: async (ctx, args): Promise<Invited & { next: string }> => {
    const tenant = await resolveTenant(ctx);
    const result: Invited = await ctx.runMutation(internal.invitations.createFromCommandLine, {
      email: args.email,
      roles: ["platform_admin"],
      tenantId: tenant._id,
      name: args.name,
    });
    return { ...result, next: nextStep(result, args.email) };
  },
});
