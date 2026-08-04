// Brochure PDF download + admin brochure upload + image delete. Local Hono
// app pattern (same as admin-content.test.ts) since MEDIA is a real R2
// binding from cloudflare:test env - no index.ts wiring needed.
import { Hono } from "hono";
import { env } from "cloudflare:test";
import { describe, it, expect, beforeEach } from "vitest";
import type { Env } from "../src/env";
import { registerAdmin } from "../src/routes/admin";
import { registerMedia } from "../src/routes/media";
import { hashPassword } from "../src/lib/auth";

function buildApp() {
  const app = new Hono<{ Bindings: Env }>();
  registerAdmin(app);
  registerMedia(app);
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

function pdfForm(name: string, content: string, type = "application/pdf"): FormData {
  const fd = new FormData();
  fd.append("file", new File([content], name, { type }));
  return fd;
}

describe("brochure + media delete", () => {
  beforeEach(async () => {
    (env as any).ADMIN_USERNAME = TEST_USERNAME;
    (env as any).ADMIN_PASSWORD_HASH = await hashPassword(TEST_PASSWORD);
    (env as any).SESSION_SECRET = "test-secret";
    // clean slate: brochure + any test-uploaded objects
    await env.MEDIA!.delete("site/brochure.pdf");
    const list = await env.MEDIA!.list({ limit: 1000 });
    await Promise.all(list.objects.map((o) => env.MEDIA!.delete(o.key)));
  });

  it("GET /download/brochure 404s when none uploaded", async () => {
    const app = buildApp();
    const res = await app.request("https://x.com/download/brochure", {}, env);
    expect(res.status).toBe(404);
  });

  it("POST /admin/media/brochure then GET /download/brochure serves it as an attachment", async () => {
    const app = buildApp();
    const cookie = await login(app, TEST_USERNAME, TEST_PASSWORD);

    const up = await app.request(
      "https://x.com/admin/media/brochure",
      { method: "POST", headers: { Cookie: cookie }, body: pdfForm("brochure.pdf", "%PDF-1.4 fake") },
      env,
    );
    expect(up.status).toBe(302);
    expect(up.headers.get("location")).toBe("/admin/media?pdf=1");

    const dl = await app.request("https://x.com/download/brochure", {}, env);
    expect(dl.status).toBe(200);
    expect(dl.headers.get("content-type")).toBe("application/pdf");
    expect(dl.headers.get("content-disposition")).toBe('attachment; filename="brochure.pdf"');
  });

  it("POST /admin/media/brochure rejects a non-PDF file", async () => {
    const app = buildApp();
    const cookie = await login(app, TEST_USERNAME, TEST_PASSWORD);
    const res = await app.request(
      "https://x.com/admin/media/brochure",
      { method: "POST", headers: { Cookie: cookie }, body: pdfForm("logo.png", "not a pdf", "image/png") },
      env,
    );
    expect(res.status).toBe(400);
    expect(await env.MEDIA!.head("site/brochure.pdf")).toBeNull();
  });

  it("POST /admin/media/delete removes an object and redirects", async () => {
    const app = buildApp();
    const cookie = await login(app, TEST_USERNAME, TEST_PASSWORD);
    await env.MEDIA!.put("1234-photo.jpg", "fake-bytes", { httpMetadata: { contentType: "image/jpeg" } });

    const res = await app.request(
      "https://x.com/admin/media/delete",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie },
        body: new URLSearchParams({ key: "1234-photo.jpg" }),
      },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/admin/media?deleted=1");
    expect(await env.MEDIA!.head("1234-photo.jpg")).toBeNull();
  });

  it("POST /admin/media/delete rejects the brochure key", async () => {
    const app = buildApp();
    const cookie = await login(app, TEST_USERNAME, TEST_PASSWORD);
    await env.MEDIA!.put("site/brochure.pdf", "%PDF-1.4 fake", { httpMetadata: { contentType: "application/pdf" } });

    const res = await app.request(
      "https://x.com/admin/media/delete",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookie },
        body: new URLSearchParams({ key: "site/brochure.pdf" }),
      },
      env,
    );
    expect(res.status).toBe(400);
    expect(await env.MEDIA!.head("site/brochure.pdf")).not.toBeNull();
  });
});

// --- Instagram mirrors must not leak into the client's media library -------
//
// R2 objects under instagram/* are written by the auto-feed sync, not by the
// client. Listing them here would swamp the grid with photos they never
// uploaded, each with a live Delete button - and deleting one leaves
// instagram_posts.image_key pointing at a gone object, i.e. an <img> on the
// homepage that 404s forever and never self-heals.
describe("media library vs Instagram mirrors", () => {
  beforeEach(async () => {
    (env as any).ADMIN_USERNAME = TEST_USERNAME;
    (env as any).ADMIN_PASSWORD_HASH = await hashPassword(TEST_PASSWORD);
    (env as any).SESSION_SECRET = "test-secret";
    const list = await env.MEDIA!.list({ limit: 1000 });
    await Promise.all(list.objects.map((o) => env.MEDIA!.delete(o.key)));
    await env.DB.prepare("DELETE FROM instagram_posts").run();
  });

  it("hides instagram/* from the grid but still shows client uploads", async () => {
    await env.MEDIA!.put("instagram/999", new Uint8Array([1, 2, 3]), {
      httpMetadata: { contentType: "image/jpeg" },
    });
    await env.MEDIA!.put("1700000000-client-photo.webp", new Uint8Array([4, 5, 6]), {
      httpMetadata: { contentType: "image/webp" },
    });
    const app = buildApp();
    const cookie = await login(app, TEST_USERNAME, TEST_PASSWORD);
    const html = await (await app.request("https://x.com/admin/media", { headers: { cookie } }, env)).text();
    expect(html).toContain("1700000000-client-photo.webp");
    expect(html).not.toContain("instagram/999");
  });

  it("deleting a mirror clears image_key so the sync re-mirrors instead of rotting", async () => {
    await env.MEDIA!.put("instagram/abc", new Uint8Array([1]), { httpMetadata: { contentType: "image/jpeg" } });
    await env.DB.prepare(
      `INSERT INTO instagram_posts (id,media_type,media_url,permalink,caption,timestamp,image_key,mirror_attempts)
       VALUES ('abc','IMAGE','https://cdn/x.jpg','https://www.instagram.com/p/abc/','c','2026-08-01T00:00:00+0000','instagram/abc',4)`,
    ).run();
    const app = buildApp();
    const cookie = await login(app, TEST_USERNAME, TEST_PASSWORD);
    await app.request(
      "https://x.com/admin/media/delete",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", cookie },
        body: new URLSearchParams({ key: "instagram/abc" }),
        redirect: "manual",
      },
      env,
    );
    const row = await env.DB.prepare(
      "SELECT image_key,mirror_attempts FROM instagram_posts WHERE id='abc'",
    ).first<{ image_key: string | null; mirror_attempts: number }>();
    expect(row!.image_key).toBeNull();
    expect(row!.mirror_attempts).toBe(0);
  });
});
