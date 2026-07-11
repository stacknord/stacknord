import { SELF, env } from "cloudflare:test";
import { describe, it, expect, beforeAll } from "vitest";
import { hashPassword, verifyPassword, signSession, verifySession } from "../src/lib/auth";

// Two hashes generated with `node scripts/gen-admin-hash.mjs "<password>"` -
// i.e. Node's node:crypto pbkdf2Sync, not this Worker's Web Crypto code.
// Pinning them here (rather than shelling out to Node at test time) proves
// Node <-> Web Crypto byte-compatibility while keeping this test file
// type-checkable against the Workers-only tsconfig (no @types/node/Buffer).
const NODE_GENERATED_HASH = "pbkdf2$100000$WwwRQXTFCukLp3qdZj6XLQ==$VmLG0CLQUTVIAiz+OOLJ2QcC/cVDCE7YIXrbA0jrwuE=";
const NODE_GENERATED_PASSWORD = "node-generated-password";

const FIXED_KNOWN_GOOD_HASH = "pbkdf2$100000$/GaI6dNW8siLFPZYEHZrNA==$RCVrms+7aH/yZ8MQchxUO44SZ0Y/MU13+IzO0iTQuq8=";
const FIXED_KNOWN_GOOD_PASSWORD = "fixed-test-password";

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(b64url: string): Uint8Array {
  let b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4 !== 0) b64 += "=";
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

describe("hashPassword / verifyPassword", () => {
  it("correct password verifies true", async () => {
    const hash = await hashPassword("correct-horse-battery-staple");
    expect(await verifyPassword("correct-horse-battery-staple", hash)).toBe(true);
  });

  it("wrong password verifies false", async () => {
    const hash = await hashPassword("correct-horse-battery-staple");
    expect(await verifyPassword("wrong-password", hash)).toBe(false);
  });

  it("a hash generated in Node (node:crypto pbkdf2Sync, via gen-admin-hash.mjs) verifies true in the Worker's verifyPassword", async () => {
    expect(await verifyPassword(NODE_GENERATED_PASSWORD, NODE_GENERATED_HASH)).toBe(true);
    expect(await verifyPassword("wrong-password", NODE_GENERATED_HASH)).toBe(false);
  });

  it("a fixed known-good pbkdf2$... string verifies true", async () => {
    expect(await verifyPassword(FIXED_KNOWN_GOOD_PASSWORD, FIXED_KNOWN_GOOD_HASH)).toBe(true);
    expect(await verifyPassword("not-the-password", FIXED_KNOWN_GOOD_HASH)).toBe(false);
  });

  it("rejects a malformed stored hash instead of throwing", async () => {
    await expect(verifyPassword("anything", "not-a-valid-hash")).resolves.toBe(false);
    await expect(verifyPassword("anything", "pbkdf2$abc$x$y")).resolves.toBe(false);
  });
});

describe("signSession / verifySession", () => {
  const SECRET = "unit-test-secret";

  it("a freshly-signed, unexpired token verifies and returns the payload", async () => {
    const token = await signSession({ u: "admin", exp: Date.now() + 60_000 }, SECRET);
    const payload = await verifySession(token, SECRET);
    expect(payload).toEqual({ u: "admin", exp: expect.any(Number) });
  });

  it("a tampered payload (value) fails verification", async () => {
    const token = await signSession({ u: "admin", exp: Date.now() + 60_000 }, SECRET);
    const dotIndex = token.lastIndexOf(".");
    const value = token.slice(0, dotIndex);
    const sig = token.slice(dotIndex + 1);

    const decoded = JSON.parse(new TextDecoder().decode(base64UrlDecode(value)));
    decoded.u = "attacker";
    const tamperedValue = base64UrlEncode(new TextEncoder().encode(JSON.stringify(decoded)));
    const tampered = `${tamperedValue}.${sig}`;

    expect(await verifySession(tampered, SECRET)).toBeNull();
  });

  it("a tampered signature fails verification", async () => {
    const token = await signSession({ u: "admin", exp: Date.now() + 60_000 }, SECRET);
    const dotIndex = token.lastIndexOf(".");
    const value = token.slice(0, dotIndex);
    const sig = token.slice(dotIndex + 1);
    const flippedChar = sig[0] === "A" ? "B" : "A";
    const tampered = `${value}.${flippedChar}${sig.slice(1)}`;

    expect(await verifySession(tampered, SECRET)).toBeNull();
  });

  it("an expired token (exp in the past) fails verification", async () => {
    const token = await signSession({ u: "admin", exp: Date.now() - 1000 }, SECRET);
    expect(await verifySession(token, SECRET)).toBeNull();
  });

  it("a token signed with a different secret fails verification", async () => {
    const token = await signSession({ u: "admin", exp: Date.now() + 60_000 }, SECRET);
    expect(await verifySession(token, "wrong-secret")).toBeNull();
  });

  it("garbage input fails verification instead of throwing", async () => {
    await expect(verifySession("not-a-token", SECRET)).resolves.toBeNull();
    await expect(verifySession("", SECRET)).resolves.toBeNull();
  });
});

describe("admin routes", () => {
  const TEST_USERNAME = "admin";
  const TEST_PASSWORD = "test-admin-password";

  beforeAll(async () => {
    (env as any).ADMIN_USERNAME = TEST_USERNAME;
    (env as any).ADMIN_PASSWORD_HASH = await hashPassword(TEST_PASSWORD);
    (env as any).SESSION_SECRET = "test-secret";
  });

  it("GET /admin without a cookie redirects (302) to /admin/login", async () => {
    const res = await SELF.fetch("https://x.com/admin", { redirect: "manual" });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/admin/login");
  });

  it("POST /admin/login with wrong credentials returns 401", async () => {
    const res = await SELF.fetch("https://x.com/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username: TEST_USERNAME, password: "wrong-password" }),
      redirect: "manual",
    });
    expect(res.status).toBe(401);
    expect(await res.text()).toContain("Invalid credentials");
  });

  it(
    "POST /admin/login with correct credentials redirects (302) and sets sn_admin cookie, " +
      "then GET /admin with that cookie returns 200 containing 'Admin'",
    async () => {
      const loginRes = await SELF.fetch("https://x.com/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ username: TEST_USERNAME, password: TEST_PASSWORD }),
        redirect: "manual",
      });
      expect(loginRes.status).toBe(302);
      expect(loginRes.headers.get("location")).toBe("/admin");

      const setCookie = loginRes.headers.get("set-cookie");
      expect(setCookie).toBeTruthy();
      expect(setCookie).toMatch(/^sn_admin=/);
      expect(setCookie).toMatch(/HttpOnly/i);
      expect(setCookie).toMatch(/Secure/i);
      expect(setCookie).toMatch(/SameSite=Lax/i);

      const cookieValue = setCookie!.split(";")[0];
      const dashboardRes = await SELF.fetch("https://x.com/admin", {
        headers: { Cookie: cookieValue },
      });
      expect(dashboardRes.status).toBe(200);
      const body = await dashboardRes.text();
      expect(body).toContain("Admin");
    },
  );

  it("POST /admin/logout clears the cookie and redirects to /admin/login", async () => {
    const res = await SELF.fetch("https://x.com/admin/logout", { method: "POST", redirect: "manual" });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/admin/login");
    const setCookie = res.headers.get("set-cookie");
    expect(setCookie).toMatch(/^sn_admin=;/);
  });
});
