// Generates an ADMIN_PASSWORD_HASH value for the admin login (Phase 5),
// using Node's `node:crypto` `pbkdf2Sync`. The algorithm, iteration count,
// salt length, and derived-key length here are IDENTICAL to the Web Crypto
// implementation in `src/lib/auth.ts`'s `hashPassword`, and both encode the
// salt/hash as plain (non-URL-safe) base64 - so a hash produced by this
// script verifies correctly via `verifyPassword` at runtime in the Worker.
//
// Usage:
//   node scripts/gen-admin-hash.mjs ["password"]
// Prints ONLY the resulting `pbkdf2$<iterations>$<saltB64>$<hashB64>` line.
// That string is a one-way hash (safe to share/paste) - set it as the
// `ADMIN_PASSWORD_HASH` Wrangler secret. This script never generates or
// prints a SESSION_SECRET.
import { randomBytes, pbkdf2Sync } from "node:crypto";

const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const DERIVED_KEY_BYTES = 32;

const password = process.argv[2] || "mehul@9978193069";

const salt = randomBytes(SALT_BYTES);
const derived = pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, DERIVED_KEY_BYTES, "sha256");

console.log(`pbkdf2$${PBKDF2_ITERATIONS}$${salt.toString("base64")}$${derived.toString("base64")}`);
