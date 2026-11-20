/**
 * Input bounds — the checks a Convex `v.*` validator cannot express.
 *
 * `v.number()` accepts NaN, Infinity, -1 and 1e308; `v.string()` accepts ten
 * megabytes of anything. Every value a client supplies passes through one of
 * these before it is stored or used in arithmetic. They return the cleaned value
 * or throw `INVALID_INPUT` naming the field, so a caller can show the message
 * next to the right control.
 */
import { ConvexError } from "convex/values";

function invalid(field: string, reason: string, detail: Record<string, unknown> = {}): never {
  throw new ConvexError({ code: "INVALID_INPUT", field, reason, ...detail });
}

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

/** Trimmed text within `[min, max]` characters, without control characters. */
export function boundedText(
  value: string,
  options: { field: string; min?: number; max: number; multiline?: boolean },
): string {
  const text = value.normalize("NFC").trim();
  if (CONTROL_CHARS.test(text)) invalid(options.field, "CONTROL_CHARACTERS");
  if (!options.multiline && /[\r\n]/.test(text)) invalid(options.field, "SINGLE_LINE");
  const length = [...text].length;
  if (length < (options.min ?? 0)) invalid(options.field, "TOO_SHORT", { min: options.min ?? 0 });
  if (length > options.max) invalid(options.field, "TOO_LONG", { max: options.max });
  return text;
}

/** Like {@link boundedText}; empty, `null` and `undefined` become `undefined`. */
export function optionalText(
  value: string | null | undefined,
  options: { field: string; max: number; multiline?: boolean },
): string | undefined {
  if (value === null || value === undefined) return undefined;
  const text = boundedText(value, { ...options, min: 0 });
  return text === "" ? undefined : text;
}

/** A finite number within `[min, max]`. */
export function boundedNumber(
  value: number,
  options: { field: string; min: number; max: number; integer?: boolean },
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) invalid(options.field, "NOT_FINITE");
  if (options.integer && !Number.isInteger(value)) invalid(options.field, "NOT_INTEGER");
  if (value < options.min) invalid(options.field, "TOO_SMALL", { min: options.min });
  if (value > options.max) invalid(options.field, "TOO_LARGE", { max: options.max });
  return value;
}

/** The largest single amount the platform will handle: 1,000,000.00 in any currency. */
export const MAX_MINOR = 100_000_000;

/** Money in integer minor units, `0 … max` (never negative, never fractional). */
export function minorAmount(value: number, options: { field: string; min?: number; max?: number }): number {
  return boundedNumber(value, { field: options.field, min: options.min ?? 0, max: options.max ?? MAX_MINOR, integer: true });
}

/** Basis points, `0 … 10000`. */
export function basisPoints(value: number, field: string): number {
  return boundedNumber(value, { field, min: 0, max: 10_000, integer: true });
}

/** A whole count, `min … max`. */
export function count(value: number, options: { field: string; min?: number; max: number }): number {
  return boundedNumber(value, { field: options.field, min: options.min ?? 0, max: options.max, integer: true });
}

/** Epoch milliseconds between 2020 and 2100 (or the given window). */
export function timestamp(value: number, options: { field: string; min?: number; max?: number }): number {
  return boundedNumber(value, {
    field: options.field,
    min: options.min ?? 1_577_836_800_000,
    max: options.max ?? 4_102_444_800_000,
    integer: true,
  });
}

export function latLng(value: { lat: number; lng: number }, field: string): { lat: number; lng: number } {
  return {
    lat: boundedNumber(value.lat, { field: `${field}.lat`, min: -90, max: 90 }),
    lng: boundedNumber(value.lng, { field: `${field}.lng`, min: -180, max: 180 }),
  };
}

/** A rating, 1–5 in whole stars. */
export function rating(value: number, field: string): number {
  return boundedNumber(value, { field, min: 1, max: 5, integer: true });
}

const EMAIL = /^[^\s@]+@[^\s@[\]]+\.[^\s@]+$/;

/** A deliverable-looking address, lower-cased. Ownership is proven separately. */
export function emailAddress(value: string, field = "email"): string {
  const email = value.trim().toLowerCase().normalize("NFC");
  // eslint-disable-next-line no-control-regex
  if (email.length > 254 || !/^[\x21-\x7E]+$/.test(email) || !EMAIL.test(email)) invalid(field, "INVALID_EMAIL");
  return email;
}

/** E.164, e.g. +351912345678. `null`/empty removes the number. */
export function optionalPhone(value: string | null | undefined, field = "phone"): string | undefined {
  if (value === null || value === undefined) return undefined;
  const phone = value.replace(/[\s().-]/g, "");
  if (phone === "") return undefined;
  if (!/^\+[1-9]\d{6,14}$/.test(phone)) invalid(field, "INVALID_PHONE");
  return phone;
}

/** ISO 4217, e.g. EUR. */
export function currencyCode(value: string, field = "currency"): string {
  if (!/^[A-Z]{3}$/.test(value)) invalid(field, "INVALID_CURRENCY");
  return value;
}

/** ISO 3166-1 alpha-2, e.g. PT. */
export function countryCode(value: string, field = "country"): string {
  if (!/^[A-Z]{2}$/.test(value)) invalid(field, "INVALID_COUNTRY");
  return value;
}

/** BCP 47 as we use it: `en`, `pt-PT`. */
export function localeCode(value: string, field = "locale"): string {
  if (!/^[a-z]{2,3}(-[A-Z]{2})?$/.test(value)) invalid(field, "INVALID_LOCALE");
  return value;
}

/** A URL-safe identifier: lower-case letters, digits and hyphens. */
export function slug(value: string, options: { field: string; max?: number }): string {
  const text = value.trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(text) || text.length > (options.max ?? 48)) invalid(options.field, "INVALID_SLUG");
  return text;
}

/** An absolute https URL (http is allowed only for localhost), at most 2,000 characters. */
export function webUrl(value: string, field: string): string {
  const text = value.trim();
  if (text.length > 2000) invalid(field, "TOO_LONG", { max: 2000 });
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return invalid(field, "INVALID_URL");
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) invalid(field, "INVALID_URL");
  return url.toString();
}

/** `#RRGGBB`. */
export function hexColor(value: string, field: string): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(value)) invalid(field, "INVALID_COLOR");
  return value.toUpperCase();
}

/** An array with at most `max` items (and at least `min`). */
export function boundedList<T>(value: T[], options: { field: string; min?: number; max: number }): T[] {
  if (value.length < (options.min ?? 0)) invalid(options.field, "TOO_FEW", { min: options.min ?? 0 });
  if (value.length > options.max) invalid(options.field, "TOO_MANY", { max: options.max });
  return value;
}

/** Page size for list queries: a whole number, 1 … max (default 50). */
export function pageSize(value: number | undefined, max = 100, fallback = 50): number {
  if (value === undefined) return Math.min(fallback, max);
  return boundedNumber(value, { field: "limit", min: 1, max, integer: true });
}
