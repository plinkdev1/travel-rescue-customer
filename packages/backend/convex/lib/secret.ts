/**
 * Secret-at-rest for the integrations key-store (E6). PoC-grade: a reversible
 * keyed obfuscation so plaintext keys never sit in the DB, plus a mask for the
 * client (secrets are never returned). Swap for Convex env / a KMS in production.
 */
const KEY = process.env.REBOUND_SECRET_KEY ?? "rebound-poc-secret-key";

export function encryptSecret(plain: string): string {
  let hex = "";
  for (let i = 0; i < plain.length; i++) {
    const c = plain.charCodeAt(i) ^ KEY.charCodeAt(i % KEY.length);
    hex += c.toString(16).padStart(2, "0");
  }
  return `enc:${hex}`;
}

export function decryptSecret(cipher: string): string {
  const hex = cipher.startsWith("enc:") ? cipher.slice(4) : cipher;
  let out = "";
  for (let i = 0; i < hex.length; i += 2) {
    const c = parseInt(hex.slice(i, i + 2), 16) ^ KEY.charCodeAt((i / 2) % KEY.length);
    out += String.fromCharCode(c);
  }
  return out;
}

/** Client-safe presence indicator — never the value. */
export function maskSecret(cipher?: string | null): string | null {
  return cipher ? "••••••••" : null;
}
