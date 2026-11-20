/**
 * Turning a failure into a sentence a person can act on.
 *
 * The backend refuses with a code (`{ code: "NO_CAPACITY" }`), and the sign-in
 * functions answer with `{ error: "INVALID_CREDENTIALS" }`. Both are looked up in
 * the translation catalogue under `err_<CODE>`; anything unknown gets a generic
 * sentence rather than a raw code.
 */
import { ConvexError } from "convex/values";
import type { Catalogue } from "@rebound/i18n";

type Translate = (key: keyof Catalogue, vars?: Record<string, string | number>) => string;

/** What a sign-in function returns when it refuses. */
export type UserError = { error: string; retryAfterMs?: number; cause?: unknown };

/** The backend's error code for a thrown error, if it has one. */
export function errorCode(error: unknown): string | null {
  if (error instanceof ConvexError) {
    const data = error.data as unknown;
    if (typeof data === "string") {
      try {
        return errorCode({ data: JSON.parse(data) });
      } catch {
        return null;
      }
    }
    if (data !== null && typeof data === "object" && typeof (data as { code?: unknown }).code === "string") {
      return (data as { code: string }).code;
    }
    return null;
  }
  const data = (error as { data?: { code?: unknown } } | null)?.data;
  return data !== null && typeof data === "object" && typeof data.code === "string" ? data.code : null;
}

/** Extra detail the backend attached to a refusal (e.g. `retryAfterMs`). */
function errorData(error: unknown): Record<string, unknown> {
  const data = (error as { data?: unknown } | null)?.data;
  return data !== null && typeof data === "object" ? (data as Record<string, unknown>) : {};
}

function looksOffline(error: unknown): boolean {
  const message = error instanceof Error ? error.message : "";
  return /network|failed to fetch|websocket|timed? ?out|offline/i.test(message);
}

function lookup(tr: Translate, code: string, vars?: Record<string, string | number>): string | null {
  const key = `err_${code}` as keyof Catalogue;
  const text = tr(key, vars);
  return text === key ? null : text;
}

const minutes = (ms: unknown) => Math.max(1, Math.ceil((typeof ms === "number" ? ms : 60_000) / 60_000));

/** A sentence for an error that was thrown (a refused mutation, a dropped connection). */
export function errorMessage(tr: Translate, error: unknown): string {
  const code = errorCode(error);
  if (code !== null) {
    const text = lookup(tr, code, { minutes: minutes(errorData(error).retryAfterMs) });
    if (text !== null) return text;
  }
  return looksOffline(error) ? tr("err_NETWORK") : tr("err_GENERIC");
}

/** A sentence for the `userError` of a sign-in function. */
export function userErrorMessage(tr: Translate, userError: UserError): string {
  // The hooks fold a thrown error into OTHER_ERROR and keep the original as `cause`.
  if (userError.error === "OTHER_ERROR") return errorMessage(tr, userError.cause);
  return lookup(tr, userError.error, { minutes: minutes(userError.retryAfterMs) }) ?? tr("err_GENERIC");
}
