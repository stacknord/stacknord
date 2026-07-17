// POST /admin/inline-save-item: save endpoint for the data-ci / data-ci-img
// markers cards.ts renders onto dynamic collection cards (services, projects,
// team_members, testimonials, sponsors, faq_items, branches, blog_posts).
// SELF.fetch dispatches through the real src/index.ts worker (registerAdminInline
// is wired there already), same code path a real browser Save click would hit.
import { SELF, env } from "cloudflare:test";
import { describe, it, expect, beforeEach } from "vitest";
import { hashPassword } from "../src/lib/auth";

const TEST_USERNAME = "admin";
const TEST_PASSWORD = "inline-item-test-password";
const TEST_SECRET = "inline-item-test-secret";

async function loginCookie(): Promise<string> {
  const res = await SELF.fetch("https://x.com/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ username: TEST_USERNAME, password: TEST_PASSWORD }),
    redirect: "manual",
  });
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) throw new Error("login did not set a cookie");
  return setCookie.split(";")[0];
}

/** Cookie-authed single-edit save, returning whether a row was actually written. */
async function saveInline(ref: string, value: string): Promise<boolean> {
  const cookie = await loginCookie();
  const res = await SELF.fetch("https://x.com/admin/inline-save-item", {
    method: "POST",
    headers: { "content-type": "application/json", Cookie: cookie },
    body: JSON.stringify({ edits: [{ ref, value }] }),
  });
  const data = (await res.json()) as { ok: boolean; count: number; skipped: number };
  return data.ok === true && data.count === 1;
}

describe("POST /admin/inline-save-item", () => {
  let serviceId: number;
  let blogId: number;

  beforeEach(async () => {
    (env as any).ADMIN_USERNAME = TEST_USERNAME;
    (env as any).ADMIN_PASSWORD_HASH = await hashPassword(TEST_PASSWORD);
    (env as any).SESSION_SECRET = TEST_SECRET;

    await env.DB.prepare("DELETE FROM collection_items").run();
    await env.DB.prepare("DELETE FROM blog_comments").run();
    await env.DB.prepare("DELETE FROM blog_posts").run();

    const now = Date.now();
    await env.DB.prepare(
      "INSERT INTO collection_items (collection,slug,sort_order,image,data,status,created_at,updated_at) VALUES ('services','road-freight',1,'/img/road.jpg','{\"title\":\"Road Freight\",\"body\":\"Fast and reliable\"}','published',?,?)",
    )
      .bind(now, now)
      .run();
    const svc = await env.DB.prepare("SELECT id FROM collection_items WHERE slug='road-freight'").first<{ id: number }>();
    serviceId = svc!.id;

    await env.DB.prepare(
      "INSERT INTO blog_posts (slug,title,excerpt,image,author,category,status,published_at,created_at,updated_at) VALUES ('sample-post','Sample Post','Old excerpt','/img/post-1.jpg','Jane','Logistics','published',?,?,?)",
    )
      .bind(now, now, now)
      .run();
    const post = await env.DB.prepare("SELECT id FROM blog_posts WHERE slug='sample-post'").first<{ id: number }>();
    blogId = post!.id;
  });

  it("updates a collection_items data field and its image column, cookie-authed", async () => {
    const cookie = await loginCookie();
    const res = await SELF.fetch("https://x.com/admin/inline-save-item", {
      method: "POST",
      headers: { "content-type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        edits: [
          { ref: `services:${serviceId}:title`, value: "Road Freight Express" },
          { ref: `services:${serviceId}:image`, value: "/img/road-new.jpg" },
        ],
      }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toMatchObject({ ok: true, count: 2, skipped: 0 });

    const row = await env.DB.prepare("SELECT data, image FROM collection_items WHERE id=?").bind(serviceId).first<{
      data: string;
      image: string;
    }>();
    expect(JSON.parse(row!.data)).toMatchObject({ title: "Road Freight Express", body: "Fast and reliable" });
    expect(row!.image).toBe("/img/road-new.jpg");
  });

  it("updates a blog_posts field", async () => {
    const cookie = await loginCookie();
    const res = await SELF.fetch("https://x.com/admin/inline-save-item", {
      method: "POST",
      headers: { "content-type": "application/json", Cookie: cookie },
      body: JSON.stringify({ edits: [{ ref: `blog_posts:${blogId}:excerpt`, value: "New excerpt" }] }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toMatchObject({ ok: true, count: 1, skipped: 0 });

    const row = await env.DB.prepare("SELECT excerpt FROM blog_posts WHERE id=?").bind(blogId).first<{ excerpt: string }>();
    expect(row!.excerpt).toBe("New excerpt");
  });

  it("rejects an unknown collection and an unknown/non-whitelisted field without writing anything", async () => {
    const cookie = await loginCookie();
    const res = await SELF.fetch("https://x.com/admin/inline-save-item", {
      method: "POST",
      headers: { "content-type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        edits: [
          { ref: `not_a_real_collection:${serviceId}:title`, value: "Hacked" },
          { ref: `blog_posts:${blogId}:status`, value: "draft" }, // status not in whitelist
          { ref: `services:${serviceId}:icon`, value: "new-icon" }, // key not already in data JSON
        ],
      }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toMatchObject({ ok: true, count: 0, skipped: 3 });

    const svcRow = await env.DB.prepare("SELECT data FROM collection_items WHERE id=?").bind(serviceId).first<{ data: string }>();
    expect(JSON.parse(svcRow!.data)).toEqual({ title: "Road Freight", body: "Fast and reliable" });

    const blogRow = await env.DB.prepare("SELECT status FROM blog_posts WHERE id=?").bind(blogId).first<{ status: string }>();
    expect(blogRow!.status).toBe("published");
  });

  it("without a valid session redirects to /admin/login and leaves rows untouched", async () => {
    const res = await SELF.fetch("https://x.com/admin/inline-save-item", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ edits: [{ ref: `services:${serviceId}:title`, value: "Hacked" }] }),
      redirect: "manual",
    });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/admin/login");

    const row = await env.DB.prepare("SELECT data FROM collection_items WHERE id=?").bind(serviceId).first<{ data: string }>();
    expect(JSON.parse(row!.data)).toEqual({ title: "Road Freight", body: "Fast and reliable" });
  });

  it("updates one gallery frame by index", async () => {
    await env.DB.prepare(
      `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
       ('services','p',1,'/media/a.webp','{"title":"P","gallery":["/media/a.webp","/media/b.webp"]}','published')`,
    ).run();
    const id = (await env.DB.prepare("SELECT id FROM collection_items WHERE slug='p'").first<{ id: number }>())!.id;

    const ok = await saveInline(`services:${id}:gallery.1`, "/media/c.webp");
    expect(ok).toBe(true);

    const row = await env.DB.prepare("SELECT data FROM collection_items WHERE id=?").bind(id).first<{ data: string }>();
    expect(JSON.parse(row!.data).gallery).toEqual(["/media/a.webp", "/media/c.webp"]);
  });

  it("rejects an out-of-bounds, negative, or non-numeric gallery index", async () => {
    await env.DB.prepare(
      `INSERT INTO collection_items (collection,slug,sort_order,data,status) VALUES
       ('services','q',1,'{"title":"Q","gallery":["/media/a.webp"]}','published')`,
    ).run();
    const id = (await env.DB.prepare("SELECT id FROM collection_items WHERE slug='q'").first<{ id: number }>())!.id;

    expect(await saveInline(`services:${id}:gallery.9`, "/media/x.webp")).toBe(false);
    expect(await saveInline(`services:${id}:gallery.-1`, "/media/x.webp")).toBe(false);
    expect(await saveInline(`services:${id}:gallery.x`, "/media/x.webp")).toBe(false);
    expect(await saveInline(`services:${id}:specs.0`, "hack")).toBe(false); // only gallery is indexable
  });

  it("rejects an unsafe gallery URL", async () => {
    await env.DB.prepare(
      `INSERT INTO collection_items (collection,slug,sort_order,data,status) VALUES
       ('services','r',1,'{"title":"R","gallery":["/media/a.webp"]}','published')`,
    ).run();
    const id = (await env.DB.prepare("SELECT id FROM collection_items WHERE slug='r'").first<{ id: number }>())!.id;
    expect(await saveInline(`services:${id}:gallery.0`, "https://evil.com/x.png")).toBe(false);
  });
});
