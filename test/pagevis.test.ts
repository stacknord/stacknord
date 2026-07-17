// Page Show/Hide: hiddenPages()/isHidden() reading the flag, the hidden-page
// 404 + nav-hide on the real public routes, and the guarded admin toggle.
//
// admin-pages.ts routes are exercised via a local Hono app (registerAdmin +
// registerAdminPages), same convention as admin-leads.test.ts /
// admin-collections.test.ts - registerAdmin's /admin/* guard middleware
// still applies exactly as it does in the real app. The public page routes
// (pages.ts) are already wired into src/index.ts, so those go through
// SELF.fetch, same convention as pages.test.ts / detail.test.ts.
import { SELF, env } from "cloudflare:test";
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { Hono } from "hono";
import type { Env } from "../src/env";
import { hashPassword } from "../src/lib/auth";
import { registerAdmin } from "../src/routes/admin";
import { registerAdminPages } from "../src/routes/admin-pages";
import { hiddenPages, isHidden } from "../src/lib/pagevis";
import { _resetContentCache } from "../src/lib/content";

function buildApp() {
  const app = new Hono<{ Bindings: Env }>();
  registerAdmin(app);
  registerAdminPages(app);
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

beforeAll(async () => {
  (env as any).ADMIN_USERNAME = TEST_USERNAME;
  (env as any).ADMIN_PASSWORD_HASH = await hashPassword(TEST_PASSWORD);
  (env as any).SESSION_SECRET = "test-secret";
});

beforeEach(async () => {
  _resetContentCache();
  await env.DB.prepare("DELETE FROM content WHERE key LIKE 'page.%.hidden'").run();
});

describe("hiddenPages() / isHidden()", () => {
  it("returns the empty set when no page is hidden", async () => {
    const hidden = await hiddenPages(env);
    expect(hidden.size).toBe(0);
  });

  it("reads a hidden flag row out of the content table", async () => {
    await env.DB.prepare(
      "INSERT INTO content (key,value,type,page,updated_at) VALUES ('page.about.hidden','1','flag','pages',0)",
    ).run();
    _resetContentCache();

    const hidden = await hiddenPages(env);
    expect(hidden.has("about")).toBe(true);
    expect(isHidden(hidden, "/about")).toBe(true);
    expect(isHidden(hidden, "/contact")).toBe(false);
    // Home is never hideable, even if a row somehow existed for it.
    expect(isHidden(hidden, "/")).toBe(false);
  });

  it("ignores a row whose value isn't exactly '1' (toggled back off to '')", async () => {
    await env.DB.prepare(
      "INSERT INTO content (key,value,type,page,updated_at) VALUES ('page.faq.hidden','','flag','pages',0)",
    ).run();
    _resetContentCache();

    const hidden = await hiddenPages(env);
    expect(hidden.has("faq")).toBe(false);
  });
});

describe("public page routes honor the hide flag", () => {
  it("a hidden page 404s", async () => {
    await env.DB.prepare(
      "INSERT INTO content (key,value,type,page,updated_at) VALUES ('page.faq.hidden','1','flag','pages',0)",
    ).run();
    _resetContentCache();

    const res = await SELF.fetch("https://x.com/faq");
    expect(res.status).toBe(404);
    expect(await res.text()).toContain("Page not found");
  });

  it("a visible page still 200s", async () => {
    const res = await SELF.fetch("https://x.com/faq");
    expect(res.status).toBe(200);
  });

  it("home never 404s from the hide flag", async () => {
    const res = await SELF.fetch("https://x.com/");
    expect(res.status).toBe(200);
  });
});

describe("POST /admin/pages/toggle", () => {
  it("without a session cookie redirects to /admin/login and does not touch the flag", async () => {
    const app = buildApp();
    const res = await app.request(
      "/admin/pages/toggle",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ slug: "about" }),
        redirect: "manual",
      },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/admin/login");

    const row = await env.DB.prepare("SELECT value FROM content WHERE key='page.about.hidden'").first();
    expect(row).toBeNull();
  });

  it("flips a visible page to hidden, then back to visible", async () => {
    const app = buildApp();
    const cookie = await loginCookie(app);

    const res1 = await app.request(
      "/admin/pages/toggle",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie },
        body: new URLSearchParams({ slug: "about" }),
        redirect: "manual",
      },
      env,
    );
    expect(res1.status).toBe(302);
    expect(res1.headers.get("location")).toBe("/admin/pages");
    let row = await env.DB.prepare("SELECT value FROM content WHERE key='page.about.hidden'").first<{
      value: string | null;
    }>();
    expect(row?.value).toBe("1");

    const res2 = await app.request(
      "/admin/pages/toggle",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie },
        body: new URLSearchParams({ slug: "about" }),
        redirect: "manual",
      },
      env,
    );
    expect(res2.status).toBe(302);
    row = await env.DB.prepare("SELECT value FROM content WHERE key='page.about.hidden'").first<{
      value: string | null;
    }>();
    expect(row?.value).toBe("");
  });

  it("rejects Home ('/') - not a hideable slug", async () => {
    const app = buildApp();
    const cookie = await loginCookie(app);
    const res = await app.request(
      "/admin/pages/toggle",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie },
        body: new URLSearchParams({ slug: "/" }),
        redirect: "manual",
      },
      env,
    );
    expect(res.status).toBe(400);
  });

  it("rejects an unknown slug", async () => {
    const app = buildApp();
    const cookie = await loginCookie(app);
    const res = await app.request(
      "/admin/pages/toggle",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie },
        body: new URLSearchParams({ slug: "not-a-real-page" }),
        redirect: "manual",
      },
      env,
    );
    expect(res.status).toBe(400);
  });
});

describe("GET /admin/pages", () => {
  it("without a session cookie redirects to /admin/login", async () => {
    const app = buildApp();
    const res = await app.request("/admin/pages", { redirect: "manual" }, env);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/admin/login");
  });

  it("lists all 7 hideable pages, Visible by default", async () => {
    const app = buildApp();
    const cookie = await loginCookie(app);
    const res = await app.request("/admin/pages", { headers: { Cookie: cookie } }, env);
    expect(res.status).toBe(200);
    const body = await res.text();
    for (const label of ["About", "Company", "Contact", "FAQ", "Products", "Testimonials", "Blog"]) {
      expect(body).toContain(label);
    }
    expect(body).toContain("Visible");
  });

  it("shows Hidden + a Show button once a page is toggled off (reflects instantly, no cache lag)", async () => {
    const app = buildApp();
    const cookie = await loginCookie(app);
    await app.request(
      "/admin/pages/toggle",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie },
        body: new URLSearchParams({ slug: "contact" }),
      },
      env,
    );
    const res = await app.request("/admin/pages", { headers: { Cookie: cookie } }, env);
    const body = await res.text();
    expect(body).toContain("Hidden");
    expect(body).toContain(">Show<");
  });
});
