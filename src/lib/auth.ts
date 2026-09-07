// Password hashing and signed-session helpers for the admin login (Phase 5).
//
// SECURITY-CRITICAL: this file is written in plain, unambiguous prose on
// purpose. It runs inside the Cloudflare Workers runtime, which only exposes
// the Web Crypto API (globalThis.crypto.subtle) - there is no Node "crypto"
// module here. A typo in a primitive name or a skipped constant-time check
// is a silent security bug, not a compile error, so every step below spells
// out exactly what it does and why.
//
// Companion script `scripts/gen-admin-hash.mjs` reproduces `hashPassword`'s
// output using Node's `node:crypto` (`pbkdf2Sync`) with the identical
// algorithm, iteration count, salt length, and key length, so a hash
// generated on the command line verifies correctly here at runtime.
//
// `currentAdminHash` / `setAdminPassword` below let the in-app "Change
// password" flow (POST /admin/settings/password) rewrite the admin's
// password hash at runtime by storing it in the D1 `admin` table - a
// Worker can read/write D1 but cannot rewrite its own `ADMIN_PASSWORD_HASH`
// secret, so the env secret is kept only as a bootstrap fallback for a
// fresh deploy that has never had its password changed in-app.
import type { Env } from "../env";

const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const DERIVED_KEY_BYTES = 32; // 256-bit derived key
const PBKDF2_HASH = "SHA-256";
const HMAC_HASH = "SHA-256";

// ---- base64 helpers ---------------------------------------------------
//
// Plain (non-URL-safe) base64 is used for the password-hash string
// (`pbkdf2$iterations$salt$hash`) since it is stored as an opaque secret
// value (a Wrangler secret / env var), never placed in a URL or cookie.
// Base64url (no padding, `-`/`_` instead of `+`/`/`) is used for the signed
// session token below, since that value travels inside a cookie.

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(b64url: string): Uint8Array {
  let b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4 !== 0) b64 += "=";
  return base64ToBytes(b64);
}

// ---- constant-time comparison ------------------------------------------

// Compares two byte arrays without ever exiting the loop early, so the time
// taken does not depend on *where* the first differing byte is - only on
// whether the arrays are equal at all. Requires equal length: a length
// mismatch is not itself a secret-dependent timing oracle here (PBKDF2
// output length is fixed by the caller before this runs; HMAC-SHA256 output
// is always 32 bytes), so returning immediately on a length mismatch does
// not weaken the comparison.
function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

// ---- PBKDF2 password hashing -------------------------------------------

async function pbkdf2(password: string, salt: Uint8Array, iterations: number, keyLengthBytes: number): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const derivedBits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: PBKDF2_HASH },
    keyMaterial,
    keyLengthBytes * 8,
  );
  return new Uint8Array(derivedBits);
}

/**
 * Hashes a plaintext password with PBKDF2-HMAC-SHA256 (100,000 iterations,
 * a fresh random 16-byte salt, 32-byte derived key) and returns it encoded
 * as `pbkdf2$<iterations>$<saltBase64>$<hashBase64>` - a single string safe
 * to store as the `ADMIN_PASSWORD_HASH` secret.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const derived = await pbkdf2(password, salt, PBKDF2_ITERATIONS, DERIVED_KEY_BYTES);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToBase64(salt)}$${bytesToBase64(derived)}`;
}

/**
 * Verifies a plaintext password against a hash produced by `hashPassword`
 * (or by the byte-compatible Node script). Re-derives a key using the same
 * salt, iteration count, and output length recorded in `stored`, then
 * compares the two derived keys in constant time. Returns `false` (never
 * throws) for any malformed `stored` value.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;

  const iterations = Number.parseInt(parts[1], 10);
  if (!Number.isInteger(iterations) || iterations <= 0) return false;

  let salt: Uint8Array;
  let expected: Uint8Array;
  try {
    salt = base64ToBytes(parts[2]);
    expected = base64ToBytes(parts[3]);
  } catch {
    return false;
  }
  if (expected.length === 0) return false;

  const derived = await pbkdf2(password, salt, iterations, expected.length);
  return constantTimeEqual(derived, expected);
}

// ---- runtime-changeable admin password (D1-backed, env-secret fallback) --

/**
 * Resolves the hash to verify a login/password-change attempt against:
 * the D1 `admin` row for the configured admin username if one exists and
 * carries a non-empty `password_hash`, otherwise the `ADMIN_PASSWORD_HASH`
 * bootstrap secret (the value `wrangler secret put` set at deploy time). A
 * fresh deploy has no `admin` row yet, so every login verifies against the
 * env secret until `setAdminPassword` writes the first D1 row - from then
 * on the D1 hash wins.
 *
 * Any D1 read failure (missing table in an unmigrated environment, network
 * error, etc.) is caught and treated identically to "no row yet": falls
 * back to the env secret rather than locking every admin out because of a
 * transient D1 problem.
 */
export async function currentAdminHash(env: Env): Promise<string | undefined> {
  const username = env.ADMIN_USERNAME ?? "stacknord@gmail.com";
  try {
    const row = await env.DB.prepare("SELECT password_hash FROM admin WHERE username = ?")
      .bind(username)
      .first<{ password_hash: string }>();
    if (row && typeof row.password_hash === "string" && row.password_hash.length > 0) {
      return row.password_hash;
    }
  } catch {
    // Fall through to the env fallback below.
  }
  return env.ADMIN_PASSWORD_HASH;
}

/**
 * Persists a new password hash for `username` to the D1 `admin` table, so
 * the next login (via `currentAdminHash` above) verifies against it instead
 * of the env secret. Upserts rather than blindly inserting: the row may
 * already exist (a previous password change) or may not (first-ever change
 * since deploy, bootstrapping off the env secret) - either way this call
 * must succeed exactly once. `created_at` is only meaningful on first
 * insert; `ON CONFLICT` intentionally leaves an existing row's
 * `created_at` untouched.
 *
 * NOTE: the current `admin` table schema (migrations/0001_init.sql) has no
 * `email` column, so this upsert only ever writes `username`,
 * `password_hash`, and `created_at`.
 */
export async function setAdminPassword(env: Env, username: string, newHash: string): Promise<void> {
  await env.DB.prepare(
    "INSERT INTO admin (username, password_hash, created_at) VALUES (?, ?, ?) " +
      "ON CONFLICT(username) DO UPDATE SET password_hash = excluded.password_hash",
  )
    .bind(username, newHash, Date.now())
    .run();
}

// ---- signed session tokens ----------------------------------------------

async function hmacSha256(message: string, secret: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: HMAC_HASH },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return new Uint8Array(signature);
}

/**
 * Builds a stateless, tamper-evident session token: `value` is the
 * base64url-encoded JSON payload, `sig` is the base64url-encoded
 * HMAC-SHA256 of `value` keyed on `secret`. The returned string is
 * `${value}.${sig}` - safe to place directly in a cookie.
 *
 * There is no session store: the token itself carries the payload, and its
 * signature is what makes tampering with that payload detectable.
 */
export async function signSession(payload: object, secret: string): Promise<string> {
  const value = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const signature = await hmacSha256(value, secret);
  return `${value}.${bytesToBase64Url(signature)}`;
}

/**
 * Verifies a token produced by `signSession`. Returns the decoded payload
 * only if: the signature recomputed from `value` matches the token's
 * signature (constant-time compare), the payload decodes as JSON, and
 * `payload.exp` is a number greater than the current time. Returns `null`
 * for anything else (bad format, tampered value, tampered signature, bad
 * JSON, or an expired token) - never throws.
 */
export async function verifySession(token: string, secret: string): Promise<Record<string, unknown> | null> {
  const dotIndex = token.lastIndexOf(".");
  if (dotIndex === -1) return null;

  const value = token.slice(0, dotIndex);
  const providedSigB64 = token.slice(dotIndex + 1);

  let providedSig: Uint8Array;
  try {
    providedSig = base64UrlToBytes(providedSigB64);
  } catch {
    return null;
  }

  const expectedSig = await hmacSha256(value, secret);
  if (!constantTimeEqual(expectedSig, providedSig)) return null;

  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(value)));
  } catch {
    return null;
  }
  if (typeof payload !== "object" || payload === null) return null;

  const exp = (payload as Record<string, unknown>).exp;
  if (typeof exp !== "number" || exp <= Date.now()) return null;

  return payload as Record<string, unknown>;
}
