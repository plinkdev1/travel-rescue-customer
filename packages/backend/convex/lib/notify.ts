/**
 * Notification helper — insert an in-app notification (and mark push/email
 * channels, which deliver for real once Expo Push / Resend keys are set in
 * Admin → Integrations). Called from the mutations that drive the §13.3 loop so
 * the notification centre is **event-driven**, not just seeded.
 */
import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

export async function notify(
  ctx: MutationCtx,
  args: {
    userId: Id<"users">;
    type: string;
    title: string;
    body: string;
    channels?: ("push" | "email" | "inapp")[];
    data?: Record<string, unknown>;
  },
): Promise<void> {
  await ctx.db.insert("notifications", {
    userId: args.userId,
    type: args.type,
    title: args.title,
    body: args.body,
    data: args.data ?? {},
    channels: args.channels ?? ["push", "inapp"],
    createdAt: Date.now(),
  });
}
