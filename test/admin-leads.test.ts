import { env } from "cloudflare:test";
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { Hono } from "hono";
import type { Env } from "../src/env";
import { hashPassword } from "../src/lib/auth";
import { registerAdmin } from "../src/routes/admin";
import { registerAdminLeads } from "../src/routes/admin-leads";

// This suite builds its own tiny Hono app (registerAdmin + registerAdminLeads
// on one instance) instead of going through src/index.ts / SELF.fetch: this
// task owns only admin-leads.ts + this test file and must not touch
// src/index.ts, so wiring these routes into the real deployed app is a
// separate integration step (done once, across all Phase-5 admin route
// files, by whoever merges them). registerAdmin's `/admin/*` guard
// middleware still applies exactly as it will in the real app - Hono
// matches middleware by path pattern against whatever else lands on the
// same app instance, independent of registration order.
function buildApp() {
  const app = new Hono<{ Bindings: Env }>();
  registerAdmin(app);
  registerAdminLeads(app);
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
  (env as any).LEAD_EMAIL = "leads@example.com";
});

beforeEach(async () => {
  await env.DB.prepare("DELETE FROM submissions").run();
  await env.DB.prepare("DELETE FROM subscribers").run();
});

describe("GET /admin/leads", () => {
  it("without a session cookie redirects to /admin/login", async () => {
    const app = buildApp();
    const res = await app.request("/admin/leads", { redirect: "manual" }, env);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/admin/login");
  });

  it("200s and shows a seeded submission", async () => {
    await env.DB.prepare(
      `INSERT INTO submissions (form_type,name,email,phone,message,status,created_at)
       VALUES ('contact','Jane Doe','jane@example.com','555-1111','Interested, please call.','new',?)`,
    )
      .bind(Date.now())
      .run();

    const app = buildApp();
    const cookie = await loginCookie(app);
    const res = await app.request("/admin/leads", { headers: { Cookie: cookie } }, env);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("Jane Doe");
    expect(body).toContain("jane@example.com");
    expect(body).toContain("Interested, please call.");
  });

  it("escapes a <script> tag in a submitted message instead of rendering it raw", async () => {
    await env.DB.prepare(
      `INSERT INTO submissions (form_type,name,email,message,status,created_at)
       VALUES ('contact','Attacker','a@evil.example','<script>alert(1)</script>','new',?)`,
    )
      .bind(Date.now())
      .run();

    const app = buildApp();
    const cookie = await loginCookie(app);
    const res = await app.request("/admin/leads", { headers: { Cookie: cookie } }, env);
    const body = await res.text();
    expect(body).not.toContain("<script>alert(1)</script>");
    expect(body).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("shows quote-specific fields for a quote submission", async () => {
    await env.DB.prepare(
      `INSERT INTO submissions (form_type,name,email,departure,destination,weight,freight_type,status,created_at)
       VALUES ('quote','Bob','bob@example.com','Mumbai','Rotterdam','1200kg','Air','new',?)`,
    )
      .bind(Date.now())
      .run();

    const app = buildApp();
    const cookie = await loginCookie(app);
    const res = await app.request("/admin/leads", { headers: { Cookie: cookie } }, env);
    const body = await res.text();
    expect(body).toContain("Mumbai");
    expect(body).toContain("Rotterdam");
    expect(body).toContain("1200kg");
    expect(body).toContain("Air");
  });
});

describe("POST /admin/leads/:id/read", () => {
  it("marks the submission read and redirects back to /admin/leads", async () => {
    const inserted = await env.DB.prepare(
      `INSERT INTO submissions (form_type,name,email,message,status,created_at) VALUES ('contact','Jane','j@example.com','hi','new',?)`,
    )
      .bind(Date.now())
      .run();
    const id = inserted.meta.last_row_id;

    const app = buildApp();
    const cookie = await loginCookie(app);
    const res = await app.request(
      `/admin/leads/${id}/read`,
      { method: "POST", headers: { Cookie: cookie }, redirect: "manual" },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/admin/leads");

    const row = await env.DB.prepare("SELECT status FROM submissions WHERE id=?").bind(id).first<{ status: string }>();
    expect(row!.status).toBe("read");
  });
});

describe("subscribers", () => {
  it("GET /admin/subscribers lists seeded emails", async () => {
    await env.DB.prepare(
      `INSERT INTO subscribers (email,status,created_at) VALUES ('active@example.com','active',?),('unsub@example.com','unsub',?)`,
    )
      .bind(Date.now(), Date.now())
      .run();

    const app = buildApp();
    const cookie = await loginCookie(app);
    const res = await app.request("/admin/subscribers", { headers: { Cookie: cookie } }, env);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("active@example.com");
    expect(body).toContain("unsub@example.com");
  });

  it("GET /admin/subscribers.csv returns text/csv with only active emails", async () => {
    await env.DB.prepare(
      `INSERT INTO subscribers (email,status,created_at) VALUES ('active@example.com','active',?),('unsub@example.com','unsub',?)`,
    )
      .bind(Date.now(), Date.now())
      .run();

    const app = buildApp();
    const cookie = await loginCookie(app);
    const res = await app.request("/admin/subscribers.csv", { headers: { Cookie: cookie } }, env);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    const body = await res.text();
    expect(body).toContain("active@example.com");
    expect(body).not.toContain("unsub@example.com");
  });
});

describe("GET /admin/settings", () => {
  it("shows the admin username and lead-notify email (read-only info)", async () => {
    const app = buildApp();
    const cookie = await loginCookie(app);
    const res = await app.request("/admin/settings", { headers: { Cookie: cookie } }, env);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain(TEST_USERNAME);
    expect(body).toContain("leads@example.com");
    expect(body).toContain("gen-admin-hash.mjs");
  });
});
