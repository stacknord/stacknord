import { env } from "cloudflare:test";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { Hono } from "hono";
import type { Env } from "../src/env";
import { hashPassword } from "../src/lib/auth";
import { registerAdmin } from "../src/routes/admin";
import { registerAdminInstagram } from "../src/routes/admin-instagram";
import { getAuth, saveToken, loadAllPosts, upsertPosts } from "../src/lib/instagram";

function buildApp() {
  const app = new Hono<{ Bindings: Env }>();
  registerAdmin(app);
  registerAdminInstagram(app);
  return app;
}

const TEST_USERNAME = "admin";
const TEST_PASSWORD = "test-admin-password";

async function loginCookie(app: Hono<{ Bindings: Env }>): Promise<string> {
  const res = await app.request(
    "/admin/login",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username: TEST_USERNAME, password: TEST_PASSWORD }),
    },
    env,
  );
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) throw new Error("login did not set a cookie");
  return setCookie.split(";")[0];
}

const form = (cookie: string, body: Record<string, string>) => ({
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded", cookie },
  body: new URLSearchParams(body),
  redirect: "manual" as const,
});

const node = (id: string) => ({
  id,
  media_type: "IMAGE",
  media_url: `https://cdn.example/${id}.jpg`,
  permalink: `https://www.instagram.com/p/${id}/`,
  caption: `caption ${id}`,
  timestamp: "2026-08-01T10:00:00+0000",
});

beforeAll(async () => {
  (env as any).ADMIN_USERNAME = TEST_USERNAME;
  (env as any).ADMIN_PASSWORD_HASH = await hashPassword(TEST_PASSWORD);
  (env as any).SESSION_SECRET = "test-secret";
});

beforeEach(async () => {
  await env.DB.prepare("DELETE FROM instagram_posts").run();
  await env.DB.prepare("DELETE FROM instagram_auth").run();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("auth guard", () => {
  it("redirects to login without a session", async () => {
    const res = await buildApp().request("/admin/instagram", { redirect: "manual" }, env);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/admin/login");
  });

  it("guards the write routes too, not just the page", async () => {
    const app = buildApp();
    for (const path of ["/admin/instagram/sync", "/admin/instagram/connect", "/admin/instagram/disconnect"]) {
      const res = await app.request(path, { method: "POST", redirect: "manual" }, env);
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("/admin/login");
    }
  });
});

describe("GET /admin/instagram", () => {
  it("shows the connect instructions when not connected", async () => {
    const app = buildApp();
    const cookie = await loginCookie(app);
    const res = await app.request("/admin/instagram", { headers: { cookie } }, env);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Connect Instagram");
    expect(html).toContain("Generate token");
  });

  it("shows the account and never echoes the token back into the page", async () => {
    await saveToken(env, "super-secret-token", 60 * 86400, { ig_user_id: "77", username: "stacknord" });
    const app = buildApp();
    const cookie = await loginCookie(app);
    const html = await (await app.request("/admin/instagram", { headers: { cookie } }, env)).text();
    expect(html).toContain("@stacknord");
    expect(html).toContain("Sync now");
    // The live credential must never reach the browser.
    expect(html).not.toContain("super-secret-token");
  });

  it("warns when the token is close to expiring", async () => {
    await saveToken(env, "tok", 3 * 86400, { ig_user_id: "77", username: "stacknord" });
    const app = buildApp();
    const cookie = await loginCookie(app);
    const html = await (await app.request("/admin/instagram", { headers: { cookie } }, env)).text();
    expect(html).toMatch(/renewal may have failed/i);
  });

  it("escapes a hostile caption in the posts table", async () => {
    await saveToken(env, "tok", 3600, { ig_user_id: "77", username: "s" });
    await upsertPosts(env, [{ ...node("x"), caption: `<script>alert(1)</script>` }]);
    const app = buildApp();
    const cookie = await loginCookie(app);
    const html = await (await app.request("/admin/instagram", { headers: { cookie } }, env)).text();
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("POST /admin/instagram/connect", () => {
  it("rejects a token Instagram refuses, and stores nothing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: { message: "Invalid OAuth access token" } }), { status: 400 }),
      ),
    );
    const app = buildApp();
    const cookie = await loginCookie(app);
    const res = await app.request("/admin/instagram/connect", form(cookie, { token: "bogus" }), env);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toMatch(/error=/);
    expect(await getAuth(env)).toBeNull();
  });

  it("stores a valid token and immediately pulls posts", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: any) => {
        const url = String(input);
        if (url.includes("/me?")) return new Response(JSON.stringify({ user_id: "77", username: "stacknord" }));
        return new Response(JSON.stringify({ data: [node("a"), node("b")] }));
      }),
    );
    const app = buildApp();
    const cookie = await loginCookie(app);
    const res = await app.request("/admin/instagram/connect", form(cookie, { token: "good-token" }), env);
    expect(res.headers.get("location")).toBe("/admin/instagram?connected=1");
    expect((await getAuth(env))?.username).toBe("stacknord");
    expect(await loadAllPosts(env)).toHaveLength(2);
  });
});

describe("POST /admin/instagram/sync", () => {
  it("refuses when not connected", async () => {
    const app = buildApp();
    const cookie = await loginCookie(app);
    const res = await app.request("/admin/instagram/sync", form(cookie, {}), env);
    expect(res.headers.get("location")).toMatch(/error=Not\+connected/);
  });

  it("blocks a second press inside the cooldown window", async () => {
    await saveToken(env, "tok", 3600, { ig_user_id: "77", username: "s" });
    await env.DB.prepare("UPDATE instagram_auth SET last_sync_at=datetime('now') WHERE id=1").run();
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ data: [] })));
    vi.stubGlobal("fetch", fetchSpy);
    const app = buildApp();
    const cookie = await loginCookie(app);
    const res = await app.request("/admin/instagram/sync", form(cookie, {}), env);
    expect(res.headers.get("location")).toBe("/admin/instagram?cooldown=1");
    // The point of the cooldown: no API call was made.
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("POST /admin/instagram/toggle", () => {
  it("hides then re-shows a post", async () => {
    await saveToken(env, "tok", 3600, { ig_user_id: "77", username: "s" });
    await upsertPosts(env, [node("a")]);
    const app = buildApp();
    const cookie = await loginCookie(app);

    await app.request("/admin/instagram/toggle", form(cookie, { id: "a" }), env);
    expect((await loadAllPosts(env))[0].hidden).toBe(1);

    await app.request("/admin/instagram/toggle", form(cookie, { id: "a" }), env);
    expect((await loadAllPosts(env))[0].hidden).toBe(0);
  });
});

describe("POST /admin/instagram/disconnect", () => {
  it("drops the credential but keeps the posts", async () => {
    await saveToken(env, "tok", 3600, { ig_user_id: "77", username: "s" });
    await upsertPosts(env, [node("a")]);
    const app = buildApp();
    const cookie = await loginCookie(app);
    await app.request("/admin/instagram/disconnect", form(cookie, {}), env);
    expect(await getAuth(env)).toBeNull();
    expect(await loadAllPosts(env)).toHaveLength(1);
  });
});
