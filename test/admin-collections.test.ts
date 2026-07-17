// PONYTAIL: this file only owns admin-collections.ts, and must not touch
// src/index.ts - so /admin/collections, /admin/blog, /admin/comments are not
// wired into the deployed worker (SELF) yet. Instead we build a throwaway
// Hono app here, register admin.ts (for login/logout + the /admin/* auth
// guard) and admin-collections.ts on it, and drive it with Hono's own
// `app.request(path, init, env)` test helper - same D1 binding as SELF, no
// real network involved.
import { Hono } from "hono";
import { env } from "cloudflare:test";
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import type { Env } from "../src/env";
import { registerAdmin } from "../src/routes/admin";
import { registerAdminCollections } from "../src/routes/admin-collections";
import { hashPassword } from "../src/lib/auth";
import { _resetCollectionsCache } from "../src/lib/collections";

const TEST_USERNAME = "admin";
const TEST_PASSWORD = "test-admin-password";

function buildApp(): Hono<{ Bindings: Env }> {
  const app = new Hono<{ Bindings: Env }>();
  registerAdmin(app);
  registerAdminCollections(app);
  return app;
}

async function loginCookie(app: Hono<{ Bindings: Env }>): Promise<string> {
  const res = await app.request(
    "/admin/login",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username: TEST_USERNAME, password: TEST_PASSWORD }),
      redirect: "manual",
    },
    env,
  );
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) throw new Error("login did not set a cookie");
  return setCookie.split(";")[0];
}

describe("admin collections + blog + comments", () => {
  let app: Hono<{ Bindings: Env }>;
  let cookie: string;

  beforeAll(async () => {
    (env as any).ADMIN_USERNAME = TEST_USERNAME;
    (env as any).ADMIN_PASSWORD_HASH = await hashPassword(TEST_PASSWORD);
    (env as any).SESSION_SECRET = "test-secret";
    app = buildApp();
    cookie = await loginCookie(app);
  });

  beforeEach(async () => {
    _resetCollectionsCache();
    await env.DB.prepare("DELETE FROM collection_items").run();
    // blog_comments.post_id has a FK to blog_posts - must clear the child
    // table first or a leftover comment blocks deleting its parent post.
    await env.DB.prepare("DELETE FROM blog_comments").run();
    await env.DB.prepare("DELETE FROM blog_posts").run();
  });

  describe("GET /admin/collections", () => {
    it("200s and lists all 7 collections", async () => {
      const res = await app.request("/admin/collections", { headers: { Cookie: cookie } }, env);
      expect(res.status).toBe(200);
      const body = await res.text();
      for (const name of ["services", "projects", "team_members", "testimonials", "sponsors", "faq_items", "branches"]) {
        expect(body).toContain(name);
      }
    });

    it("redirects to login without a valid cookie (admin.ts guard still applies)", async () => {
      const res = await app.request("/admin/collections", { redirect: "manual" }, env);
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("/admin/login");
    });
  });

  describe("collection item save + soft delete", () => {
    it("POST /admin/collections/services/save creates a row with the posted data_* fields", async () => {
      const res = await app.request(
        "/admin/collections/services/save",
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie },
          body: new URLSearchParams({
            id: "",
            slug: "customs-clearance",
            sort_order: "3",
            image: "https://example.com/icon.png",
            status: "published",
            data_title: "Customs Clearance",
            data_body: "We handle it all.",
            data_icon: "icon-customs",
            data_readMoreLabel: "Read more",
          }),
          redirect: "manual",
        },
        env,
      );
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("/admin/collections/services");

      const row = await env.DB.prepare(
        "SELECT * FROM collection_items WHERE collection='services' AND slug='customs-clearance'",
      ).first<any>();
      expect(row).toBeTruthy();
      expect(row.status).toBe("published");
      expect(row.sort_order).toBe(3);
      expect(JSON.parse(row.data)).toEqual({
        title: "Customs Clearance",
        body: "We handle it all.",
        icon: "icon-customs",
        readMoreLabel: "Read more",
      });
    });

    it("POST /admin/collections/:name/:id/delete soft-deletes: row stays, status becomes 'archived'", async () => {
      const now = Date.now();
      await env.DB.prepare(
        "INSERT INTO collection_items (collection,slug,sort_order,data,status,created_at,updated_at) VALUES ('services','to-delete',1,'{\"title\":\"X\"}','published',?,?)",
      )
        .bind(now, now)
        .run();
      const existing = await env.DB.prepare("SELECT id FROM collection_items WHERE slug='to-delete'").first<{ id: number }>();

      const res = await app.request(
        `/admin/collections/services/${existing!.id}/delete`,
        { method: "POST", headers: { Cookie: cookie }, redirect: "manual" },
        env,
      );
      expect(res.status).toBe(302);

      const after = await env.DB.prepare("SELECT status FROM collection_items WHERE id=?")
        .bind(existing!.id)
        .first<{ status: string }>();
      expect(after!.status).toBe("archived");

      // still excluded from the admin list (published-only view), but not hard-deleted
      const listRes = await app.request("/admin/collections/services", { headers: { Cookie: cookie } }, env);
      expect(await listRes.text()).not.toContain("to-delete");
    });

    it("saves specs as TSV -> structured JSON and renders them back as TSV", async () => {
      const app = buildApp();
      const cookie = await loginCookie(app);

      const body = new URLSearchParams({
        slug: "manual-pallet-truck",
        sort_order: "1",
        image: "/assets/img/products/mpt-1.webp",
        status: "published",
        data_title: "Manual Pallet Truck",
        data_body: "Move loaded pallets without the strain.",
        data_specs: "Parameter\tUnit\tSN-PT-2500\nCapacity\tkg\t2500",
        data_gallery: "/assets/img/products/mpt-1.webp\nhttps://evil.com/x.png\n/media/mpt-2.webp",
      });

      const save = await app.request(
        "/admin/collections/services/save",
        { method: "POST", body, headers: { cookie, "content-type": "application/x-www-form-urlencoded" } },
        env,
      );
      expect(save.status).toBe(302);

      const row = await env.DB.prepare("SELECT data FROM collection_items WHERE collection='services' AND slug=?")
        .bind("manual-pallet-truck")
        .first<{ data: string }>();
      const data = JSON.parse(row!.data);

      expect(data.specs).toEqual({ columns: ["Parameter", "Unit", "SN-PT-2500"], rows: [["Capacity", "kg", "2500"]] });
      expect(data.gallery).toEqual(["/assets/img/products/mpt-1.webp", "/media/mpt-2.webp"]); // evil.com dropped

      const id = await env.DB.prepare("SELECT id FROM collection_items WHERE slug='manual-pallet-truck'").first<{ id: number }>();
      const edit = await app.request(`/admin/collections/services/${id!.id}/edit`, { headers: { cookie } }, env);
      const html = await edit.text();
      expect(html).toContain("Parameter\tUnit\tSN-PT-2500");
    });
  });

  describe("blog", () => {
    it("POST /admin/blog/save creates a post, auto-slugifying an empty slug and stamping published_at", async () => {
      const res = await app.request(
        "/admin/blog/save",
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie },
          body: new URLSearchParams({
            id: "",
            title: "How Freight Works",
            slug: "",
            excerpt: "Short version",
            body: "Long version",
            image: "",
            author: "Mitul",
            category: "Logistics",
            date_label: "Jul 2026",
            status: "published",
          }),
          redirect: "manual",
        },
        env,
      );
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("/admin/blog");

      const row = await env.DB.prepare("SELECT * FROM blog_posts WHERE title='How Freight Works'").first<any>();
      expect(row).toBeTruthy();
      expect(row.slug).toBe("how-freight-works");
      expect(row.status).toBe("published");
      expect(row.published_at).toBeGreaterThan(0);
    });

    it("POST /admin/blog/:id/delete soft-deletes: row stays, status becomes 'archived'", async () => {
      const now = Date.now();
      await env.DB.prepare(
        "INSERT INTO blog_posts (slug,title,status,created_at,updated_at) VALUES ('draft-post','Draft Post','draft',?,?)",
      )
        .bind(now, now)
        .run();
      const existing = await env.DB.prepare("SELECT id FROM blog_posts WHERE slug='draft-post'").first<{ id: number }>();

      const res = await app.request(
        `/admin/blog/${existing!.id}/delete`,
        { method: "POST", headers: { Cookie: cookie }, redirect: "manual" },
        env,
      );
      expect(res.status).toBe(302);

      const after = await env.DB.prepare("SELECT status FROM blog_posts WHERE id=?").bind(existing!.id).first<{ status: string }>();
      expect(after!.status).toBe("archived");
    });
  });

  describe("comment moderation", () => {
    it("POST /admin/comments/:id/approve sets status to 'approved'", async () => {
      const now = Date.now();
      await env.DB.prepare(
        "INSERT INTO blog_posts (slug,title,status,published_at,created_at,updated_at) VALUES ('freight-trends','Freight Trends','published',?,?,?)",
      )
        .bind(now, now, now)
        .run();
      const post = await env.DB.prepare("SELECT id FROM blog_posts WHERE slug='freight-trends'").first<{ id: number }>();

      await env.DB.prepare(
        "INSERT INTO blog_comments (post_id,name,email,comment,status,created_at) VALUES (?,?,?,?,?,?)",
      )
        .bind(post!.id, "Jane", "jane@example.com", "Nice post", "pending", now)
        .run();
      const comment = await env.DB.prepare("SELECT id FROM blog_comments WHERE email='jane@example.com'").first<{ id: number }>();

      const res = await app.request(
        `/admin/comments/${comment!.id}/approve`,
        { method: "POST", headers: { Cookie: cookie }, redirect: "manual" },
        env,
      );
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("/admin/comments");

      const after = await env.DB.prepare("SELECT status FROM blog_comments WHERE id=?")
        .bind(comment!.id)
        .first<{ status: string }>();
      expect(after!.status).toBe("approved");
    });

    it("POST /admin/comments/:id/spam sets status to 'spam'", async () => {
      const now = Date.now();
      await env.DB.prepare(
        "INSERT INTO blog_posts (slug,title,status,published_at,created_at,updated_at) VALUES ('freight-trends-2','Freight Trends 2','published',?,?,?)",
      )
        .bind(now, now, now)
        .run();
      const post = await env.DB.prepare("SELECT id FROM blog_posts WHERE slug='freight-trends-2'").first<{ id: number }>();

      await env.DB.prepare(
        "INSERT INTO blog_comments (post_id,name,email,comment,status,created_at) VALUES (?,?,?,?,?,?)",
      )
        .bind(post!.id, "Spammer", "spam@example.com", "buy cheap watches", "pending", now)
        .run();
      const comment = await env.DB.prepare("SELECT id FROM blog_comments WHERE email='spam@example.com'").first<{ id: number }>();

      const res = await app.request(
        `/admin/comments/${comment!.id}/spam`,
        { method: "POST", headers: { Cookie: cookie }, redirect: "manual" },
        env,
      );
      expect(res.status).toBe(302);

      const after = await env.DB.prepare("SELECT status FROM blog_comments WHERE id=?")
        .bind(comment!.id)
        .first<{ status: string }>();
      expect(after!.status).toBe("spam");
    });
  });
});
