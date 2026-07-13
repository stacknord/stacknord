// Covers the 3 inline-editor upgrades: (A) icon glyph swap, (B) counter
// numbers via existing AttrHandler, (C) hide-instead-of-delete + inline-save
// UPSERT for brand-new hide.* keys.
import { SELF, env } from "cloudflare:test";
import { describe, it, expect } from "vitest";
import { injectContent as inject } from "../src/lib/inject";
import { hashPassword } from "../src/lib/auth";

function res(html: string) {
  return new Response(html, { headers: { "content-type": "text/html" } });
}
const map = (o: Record<string, { value: string; type?: string }>) =>
  new Map(Object.entries(o).map(([k, v]) => [k, { value: v.value, type: v.type ?? "text" }]));

describe("IconHandler (data-cms-icon)", () => {
  it("swaps the element's class to the stored icon class string", async () => {
    const out = await inject(
      res(`<i class="logis logis-truck" data-cms-icon="home.feature1.icon"></i>`),
      map({ "home.feature1.icon": { value: "logis logis-airplane-flying", type: "icon" } }),
    ).text();
    expect(out).toContain('class="logis logis-airplane-flying"');
  });

  it("falls back to the theme's class when the key is missing", async () => {
    const out = await inject(
      res(`<i class="logis logis-truck" data-cms-icon="home.feature1.icon"></i>`),
      map({}),
    ).text();
    expect(out).toContain('class="logis logis-truck"');
  });

  it("falls back when the value is empty string", async () => {
    const out = await inject(
      res(`<i class="logis logis-truck" data-cms-icon="home.feature1.icon"></i>`),
      map({ "home.feature1.icon": { value: "", type: "icon" } }),
    ).text();
    expect(out).toContain('class="logis logis-truck"');
  });
});

describe("AttrHandler applies data-count (counter numbers)", () => {
  it("sets the data-count attribute from data-cms-attr key:data-count", async () => {
    const out = await inject(
      res(`<span class="odometer" data-count="250" data-cms-attr="home.stats.counter1.value:data-count">250</span>`),
      map({ "home.stats.counter1.value": { value: "500" } }),
    ).text();
    expect(out).toContain('data-count="500"');
  });
});

describe("HideHandler", () => {
  it("adds visibility:hidden and data-cms-hidden when hide.<key> is '1'", async () => {
    const out = await inject(
      res(`<h1 data-cms="home.hero.title">Title</h1>`),
      map({ "hide.home.hero.title": { value: "1" } }),
    ).text();
    expect(out).toContain('data-cms-hidden="1"');
    expect(out).toMatch(/visibility:\s*hidden\s*!important/);
  });

  it("leaves the element alone when the hide flag is absent", async () => {
    const out = await inject(res(`<h1 data-cms="home.hero.title">Title</h1>`), map({})).text();
    expect(out).not.toContain("data-cms-hidden");
    expect(out).not.toContain("visibility: hidden");
  });

  it("leaves the element alone when the hide flag is not exactly '1'", async () => {
    const out = await inject(
      res(`<h1 data-cms="home.hero.title">Title</h1>`),
      map({ "hide.home.hero.title": { value: "0" } }),
    ).text();
    expect(out).not.toContain("data-cms-hidden");
  });

  it("hides a data-cms-img element via its own key", async () => {
    const out = await inject(
      res(`<img data-cms-img="home.hero.img" src="/img/old.jpg">`),
      map({ "hide.home.hero.img": { value: "1" } }),
    ).text();
    expect(out).toContain('data-cms-hidden="1"');
    expect(out).toMatch(/visibility:\s*hidden\s*!important/);
  });

  it("hides a data-cms-icon element via its own key", async () => {
    const out = await inject(
      res(`<i class="logis logis-truck" data-cms-icon="home.feature1.icon"></i>`),
      map({ "hide.home.feature1.icon": { value: "1" } }),
    ).text();
    expect(out).toContain('data-cms-hidden="1"');
  });
});

describe("POST /admin/inline-save upserts brand-new hide.* keys", () => {
  const TEST_USERNAME = "admin";
  const TEST_PASSWORD = "editor-upgrades-test-password";
  const TEST_SECRET = "editor-upgrades-test-secret";

  async function loginCookie(): Promise<string> {
    const loginRes = await SELF.fetch("https://x.com/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username: TEST_USERNAME, password: TEST_PASSWORD }),
      redirect: "manual",
    });
    const setCookie = loginRes.headers.get("set-cookie");
    if (!setCookie) throw new Error("login did not set a cookie");
    return setCookie.split(";")[0];
  }

  it("inserts a new hide.<key> row that never existed in content", async () => {
    (env as any).ADMIN_USERNAME = TEST_USERNAME;
    (env as any).ADMIN_PASSWORD_HASH = await hashPassword(TEST_PASSWORD);
    (env as any).SESSION_SECRET = TEST_SECRET;

    const key = "hide.home.feature1.icon";
    await env.DB.prepare("DELETE FROM content WHERE key=?").bind(key).run();

    const cookie = await loginCookie();
    const saveRes = await SELF.fetch("https://x.com/admin/inline-save", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ edits: [{ key, value: "1" }] }),
    });
    expect(saveRes.status).toBe(200);
    const body = (await saveRes.json()) as { ok: boolean; count: number };
    expect(body.ok).toBe(true);
    expect(body.count).toBe(1);

    const row = await env.DB.prepare("SELECT value FROM content WHERE key=?").bind(key).first<{ value: string }>();
    expect(row?.value).toBe("1");
  });

  it("still updates an existing row's value (upsert path, not insert-only)", async () => {
    (env as any).ADMIN_USERNAME = TEST_USERNAME;
    (env as any).ADMIN_PASSWORD_HASH = await hashPassword(TEST_PASSWORD);
    (env as any).SESSION_SECRET = TEST_SECRET;

    const key = "home.hero.title";
    const now = Date.now();
    await env.DB.prepare(
      "INSERT INTO content (key, value, type, updated_at) VALUES (?, 'Old Title', 'text', ?) " +
        "ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
    )
      .bind(key, now)
      .run();

    const cookie = await loginCookie();
    const saveRes = await SELF.fetch("https://x.com/admin/inline-save", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ edits: [{ key, value: "New Title" }] }),
    });
    const body = (await saveRes.json()) as { ok: boolean; count: number };
    expect(body.ok).toBe(true);
    expect(body.count).toBe(1);

    const row = await env.DB.prepare("SELECT value FROM content WHERE key=?").bind(key).first<{ value: string }>();
    expect(row?.value).toBe("New Title");
  });
});
