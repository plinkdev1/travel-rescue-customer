/**
 * Encryption at rest for the Integrations key store (Admin → Integrations).
 *
 * AES-256-GCM with a key that lives only in the deployment's environment
 * (`SECRETS_KEY`: 32 random bytes, base64 — `openssl rand -base64 32`). A stored
 * value is `v2.<nonce>.<ciphertext+tag>` (base64url). Each value is bound to the
 * row it belongs to (`context`, e.g. `<tenantId>:<service>`), so a ciphertext
 * copied onto another row does not decrypt.
 *
 * There is deliberately no fallback key: saving a secret without `SECRETS_KEY`
 * fails with `SECRETS_KEY_MISSING` rather than storing something guessable.
 * Secrets are never returned to a client — only `maskSecret()`.
 */
import { ConvexError } from "convex/values";
import { secretsKey } from "./env";

const PREFIX = "v2.";
const LEGACY_PREFIX = "enc:";

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

function keyBytes(): Uint8Array<ArrayBuffer> {
  const raw = secretsKey();
  if (raw === undefined) {
    throw new ConvexError({
      code: "SECRETS_KEY_MISSING",
      message: "This deployment has no SECRETS_KEY, so API keys cannot be stored. Set it (openssl rand -base64 32) and try again.",
    });
  }
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = /^[0-9a-fA-F]{64}$/.test(raw)
      ? Uint8Array.from(raw.match(/../g)!, (h) => parseInt(h, 16))
      : fromBase64(raw);
  } catch {
    bytes = new Uint8Array(0);
  }
  if (bytes.length !== 32) {
    throw new ConvexError({
      code: "SECRETS_KEY_INVALID",
      message: "SECRETS_KEY must be 32 random bytes, base64 encoded (openssl rand -base64 32).",
    });
  }
  return bytes;
}

async function importKey(): Promise<CryptoKey> {
  return await crypto.subtle.importKey("raw", keyBytes(), "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** True when a secrets key is present and well formed (never throws). */
export function secretsKeyReady(): boolean {
  try {
    keyBytes();
    return true;
  } catch {
    return false;
  }
}

/** Encrypt `plain` for the row identified by `context`. */
export async function encryptSecret(plain: string, context: string): Promise<string> {
  const key = await importKey();
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: nonce, additionalData: new TextEncoder().encode(context) },
      key,
      new TextEncoder().encode(plain),
    ),
  );
  return `${PREFIX}${toBase64Url(nonce)}.${toBase64Url(sealed)}`;
}

/** Decrypt a value written by {@link encryptSecret} for the same `context`. */
export async function decryptSecret(stored: string, context: string): Promise<string> {
  if (!stored.startsWith(PREFIX)) {
    throw new ConvexError({ code: "SECRET_FORMAT_UNSUPPORTED", message: "This stored key predates encryption and must be re-entered." });
  }
  const [nonce, sealed] = stored.slice(PREFIX.length).split(".");
  if (!nonce || !sealed) throw new ConvexError({ code: "SECRET_CORRUPT" });
  const key = await importKey();
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(nonce), additionalData: new TextEncoder().encode(context) },
      key,
      fromBase64(sealed),
    );
    return new TextDecoder().decode(plain);
  } catch {
    // Wrong key, wrong row, or tampered value — AES-GCM cannot tell these apart.
    throw new ConvexError({ code: "SECRET_UNREADABLE", message: "This stored key cannot be read with the current SECRETS_KEY. Re-enter it." });
  }
}

/** A value written by the retired obfuscation (`enc:…`), which must be migrated. */
export function isLegacySecret(stored: string): boolean {
  return stored.startsWith(LEGACY_PREFIX);
}

/**
 * Read a value written by the retired obfuscation so it can be re-encrypted
 * (`integrations:migrateSecrets`). Not used for anything else.
 */
export function readLegacySecret(stored: string, legacyKey: string): string {
  const hex = stored.slice(LEGACY_PREFIX.length);
  let out = "";
  for (let i = 0; i < hex.length; i += 2) {
    out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ legacyKey.charCodeAt((i / 2) % legacyKey.length));
  }
  return out;
}

/** Client-safe presence indicator — never the value. */
export function maskSecret(stored?: string | null): string | null {
  return stored ? "••••••••" : null;
}

/** The binding between a stored key and its row. */
export function integrationContext(tenantId: string, service: string): string {
  return `${tenantId}:${service}`;
}
