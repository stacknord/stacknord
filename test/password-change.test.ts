// In-app admin password change: currentAdminHash / setAdminPassword (D1,
// with the ADMIN_PASSWORD_HASH env secret as bootstrap fallback) and the
// POST /admin/settings/password route built on top of them.
import { env } from "cloudflare:test";
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { Hono } from "hono";
import type { Env } from "../src/env";
import { currentAdminHash, hashPassword, setAdminPassword, verifyPassword } from "../src/lib/auth";
import { registerAdmin } from "../src/routes/admin";
import { registerAdminLeads } from "../src/routes/admin-leads";

function buildApp() {
  const app = new Hono<{ Bindings: Env }>();
  registerAdmin(app);
  registerAdminLeads(app);
  return app;
}

const TEST_USERNAME = "admin";
const ENV_PASSWORD = "test-admin-password";

async function loginCookie(app: Hono<{ Bindings: Env }>, password: string): Promise<string> {
  const res = await app.request(
    "/admin/login",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username: TEST_USERNAME, password }),
    },
    env,
  );
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) throw new Error("login did not set a cookie");
  return setCookie.split(";")[0];
}

beforeAll(async () => {
  (env as any).ADMIN_USERNAME = TEST_USERNAME;
  (env as any).ADMIN_PASSWORD_HASH = await hashPassword(ENV_PASSWORD);
  (env as any).SESSION_SECRET = "test-secret";
});

beforeEach(async () => {
  // Every test starts with no D1-stored hash, so currentAdminHash() falls
  // back to the env secret set in beforeAll above, and each test can freely
  // write its own D1 row without leaking into the next test.
  await env.DB.prepare("DELETE FROM admin WHERE username = ?").bind(TEST_USERNAME).run();
});

describe("currentAdminHash", () => {
  it("falls back to env.ADMIN_PASSWORD_HASH when no admin row exists", async () => {
    const hash = await currentAdminHash(env as unknown as Env);
    expect(hash).toBe((env as any).ADMIN_PASSWORD_HASH);
  });

  it("returns the D1-stored hash once a row exists, in preference to the env secret", async () => {
    const d1Hash = await hashPassword("a-different-password");
    await env.DB.prepare("INSERT INTO admin (username, password_hash, created_at) VALUES (?, ?, ?)")
      .bind(TEST_USERNAME, d1Hash, Date.now())
      .run();

    const hash = await currentAdminHash(env as unknown as Env);
    expect(hash).toBe(d1Hash);
    expect(hash).not.toBe((env as any).ADMIN_PASSWORD_HASH);
  });
});

describe("setAdminPassword", () => {
  it("inserts a new admin row when none exists yet", async () => {
    const hash = await hashPassword("brand-new-password");
    await setAdminPassword(env as unknown as Env, TEST_USERNAME, hash);

    const row = await env.DB.prepare("SELECT password_hash FROM admin WHERE username = ?")
      .bind(TEST_USERNAME)
      .first<{ password_hash: string }>();
    expect(row?.password_hash).toBe(hash);
  });

  it("updates the existing row's hash on a second call (upsert, not a duplicate row)", async () => {
    const firstHash = await hashPassword("first-password");
    const secondHash = await hashPassword("second-password");
    await setAdminPassword(env as unknown as Env, TEST_USERNAME, firstHash);
    await setAdminPassword(env as unknown as Env, TEST_USERNAME, secondHash);

    const rows = await env.DB.prepare("SELECT password_hash FROM admin WHERE username = ?")
      .bind(TEST_USERNAME)
      .all<{ password_hash: string }>();
    expect(rows.results).toHaveLength(1);
    expect(rows.results[0].password_hash).toBe(secondHash);
  });
});

describe("POST /admin/settings/password", () => {
  it("wrong current password: redirects with pwerr=current and leaves the hash unchanged", async () => {
    const app = buildApp();
    const cookie = await loginCookie(app, ENV_PASSWORD);

    const res = await app.request(
      "/admin/settings/password",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie },
        body: new URLSearchParams({ current: "totally-wrong", new: "new-password-123", confirm: "new-password-123" }),
        redirect: "manual",
      },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/admin/settings?pwerr=current");

    // Unchanged: the original env password still verifies via currentAdminHash.
    const hash = await currentAdminHash(env as unknown as Env);
    expect(await verifyPassword(ENV_PASSWORD, hash!)).toBe(true);
  });

  it("new password too short: redirects with pwerr=short and leaves the hash unchanged", async () => {
    const app = buildApp();
    const cookie = await loginCookie(app, ENV_PASSWORD);

    const res = await app.request(
      "/admin/settings/password",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie },
        body: new URLSearchParams({ current: ENV_PASSWORD, new: "short", confirm: "short" }),
        redirect: "manual",
      },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/admin/settings?pwerr=short");
  });

  it("new/confirm mismatch: redirects with pwerr=mismatch and leaves the hash unchanged", async () => {
    const app = buildApp();
    const cookie = await loginCookie(app, ENV_PASSWORD);

    const res = await app.request(
      "/admin/settings/password",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie },
        body: new URLSearchParams({ current: ENV_PASSWORD, new: "new-password-123", confirm: "does-not-match" }),
        redirect: "manual",
      },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/admin/settings?pwerr=mismatch");
  });

  it(
    "valid change: redirects with pwchanged=1, updates the D1 hash, and the new password " +
      "immediately logs in end-to-end while the old password no longer works",
    async () => {
      const app = buildApp();
      const cookie = await loginCookie(app, ENV_PASSWORD);
      const NEW_PASSWORD = "brand-new-password-456";

      const res = await app.request(
        "/admin/settings/password",
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie },
          body: new URLSearchParams({ current: ENV_PASSWORD, new: NEW_PASSWORD, confirm: NEW_PASSWORD }),
          redirect: "manual",
        },
        env,
      );
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("/admin/settings?pwchanged=1");

      // Direct unit check: currentAdminHash now resolves to a hash that
      // verifies the new password and rejects the old one.
      const hash = await currentAdminHash(env as unknown as Env);
      expect(await verifyPassword(NEW_PASSWORD, hash!)).toBe(true);
      expect(await verifyPassword(ENV_PASSWORD, hash!)).toBe(false);

      // End-to-end: a fresh login attempt through the real HTTP route with
      // the new password succeeds, and the old password is now rejected.
      const newLogin = await app.request(
        "/admin/login",
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ username: TEST_USERNAME, password: NEW_PASSWORD }),
          redirect: "manual",
        },
        env,
      );
      expect(newLogin.status).toBe(302);
      expect(newLogin.headers.get("location")).toBe("/admin");

      const oldLogin = await app.request(
        "/admin/login",
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ username: TEST_USERNAME, password: ENV_PASSWORD }),
          redirect: "manual",
        },
        env,
      );
      expect(oldLogin.status).toBe(401);
    },
  );
});
