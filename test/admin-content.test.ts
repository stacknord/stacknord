// registerAdminContent isn't wired into src/index.ts yet (out of this file's
// scope - a later integration step adds `registerAdminContent(app)` there),
// so SELF.fetch (which dispatches through the real index.ts worker) can't
// reach these routes. Instead we compose a local Hono app from registerAdmin
// (for the real /admin/* auth guard + /admin/login) and registerAdminContent,
// then drive it with Hono's own `app.request(input, init, env)` test API -
// same handlers, same D1 binding, no index.ts edit required.
import { Hono } from "hono";
import { env } from "cloudflare:test";
import { describe, it, expect, beforeEach } from "vitest";
import type { Env } from "../src/env";
import { registerAdmin } from "../src/routes/admin";
import { registerAdminContent } from "../src/routes/admin-content";
import { hashPassword } from "../src/lib/auth";

function buildApp() {
  const app = new Hono<{ Bindings: Env }>();
  registerAdmin(app);
  registerAdminContent(app);
  return app;
}

async function login(app: Hono<{ Bindings: Env }>, username: string, password: string): Promise<string> {
  const res = await app.request(
    "https://x.com/admin/login",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username, password }),
    },
    env,
  );
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) throw new Error("login did not set a cookie");
  return setCookie.split(";")[0];
}

const TEST_USERNAME = "admin";
const TEST_PASSWORD = "test-admin-password";

describe("admin content routes", () => {
  beforeEach(async () => {
    await env.DB.prepare("DELETE FROM content").run();
    await env.DB.prepare(
      "INSERT INTO content (key,value,type,page,updated_at) VALUES " +
        "('home.hero.title','Original <Title>','text','home',0)," +
        "('home.hero.body','Some <b>rich</b> copy','richtext','home',0)," +
        "('global.header.logo','/assets/img/logo-old.png','image','global',0)",
    ).run();

    (env as any).ADMIN_USERNAME = TEST_USERNAME;
    (env as any).ADMIN_PASSWORD_HASH = await hashPassword(TEST_PASSWORD);
    (env as any).SESSION_SECRET = "test-secret";
  });

  it("GET /admin/content without a cookie redirects (302) to /admin/login", async () => {
    const app = buildApp();
    const res = await app.request("https://x.com/admin/content", {}, env);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/admin/login");
  });

  it("GET /admin/content with a valid cookie returns 200, lists seeded keys grouped by page, and HTML-escapes values", async () => {
    const app = buildApp();
    const cookie = await login(app, TEST_USERNAME, TEST_PASSWORD);
    const res = await app.request("https://x.com/admin/content", { headers: { Cookie: cookie } }, env);
    expect(res.status).toBe(200);
    const body = await res.text();

    // grouped sections + keys present
    expect(body).toContain("home.hero.title");
    expect(body).toContain("home.hero.body");
    expect(body).toContain("global.header.logo");

    // text/richtext -> textarea, value HTML-escaped (raw "<Title>" would break the markup)
    expect(body).toContain('name="f_home.hero.title"');
    expect(body).toContain("Original &lt;Title&gt;");
    expect(body).not.toContain("Original <Title>");

    // image -> <input type="url" data-upload> (upload button wired by admin-upload.js) with a hint
    expect(body).toContain(
      '<input type="url" id="f_global.header.logo" name="f_global.header.logo" value="/assets/img/logo-old.png" data-upload>',
    );
    expect(body).toContain("paste an image URL, or upload one");
  });

  it("POST /admin/content/save updates only the posted fields and redirects to ?saved=1", async () => {
    const app = buildApp();
    const cookie = await login(app, TEST_USERNAME, TEST_PASSWORD);

    const res = await app.request(
      "https://x.com/admin/content/save",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie },
        body: new URLSearchParams({ "f_home.hero.title": "Updated Title" }),
      },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/admin/content?saved=1");

    const updated = await env.DB.prepare("SELECT value, updated_at FROM content WHERE key='home.hero.title'").first<{
      value: string;
      updated_at: number;
    }>();
    expect(updated?.value).toBe("Updated Title");
    expect(updated?.updated_at).toBeGreaterThan(0);

    // untouched row keeps its original value
    const untouched = await env.DB.prepare("SELECT value FROM content WHERE key='home.hero.body'").first<{ value: string }>();
    expect(untouched?.value).toBe("Some <b>rich</b> copy");
  });

  it("GET /admin/content?saved=1 shows the Saved banner", async () => {
    const app = buildApp();
    const cookie = await login(app, TEST_USERNAME, TEST_PASSWORD);
    const res = await app.request("https://x.com/admin/content?saved=1", { headers: { Cookie: cookie } }, env);
    const body = await res.text();
    expect(body).toContain("Saved");
  });

  it("POST /admin/content/save without a cookie redirects to /admin/login and does not touch the row", async () => {
    const app = buildApp();
    const res = await app.request(
      "https://x.com/admin/content/save",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ "f_home.hero.title": "Hacked" }),
      },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/admin/login");

    const row = await env.DB.prepare("SELECT value FROM content WHERE key='home.hero.title'").first<{ value: string }>();
    expect(row?.value).toBe("Original <Title>");
  });
});
