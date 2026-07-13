// Inline edit mode: isAdminRequest gating, edit-mode asset injection on
// public/detail pages, and the /admin/inline-save endpoint. SELF.fetch
// dispatches through the real src/index.ts worker (registerPages,
// registerAdmin, and registerAdminInline are all wired in there), so these
// tests exercise the same code path a real browser request would.
import { SELF, env } from "cloudflare:test";
import { Hono } from "hono";
import { describe, it, expect, beforeEach } from "vitest";
import type { Env } from "../src/env";
import { hashPassword, signSession } from "../src/lib/auth";
import { isAdminRequest } from "../src/lib/editmode";
import { _resetContentCache } from "../src/lib/content";

const TEST_USERNAME = "admin";
const TEST_PASSWORD = "inline-edit-test-password";
const TEST_SECRET = "inline-edit-test-secret";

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

describe("inline edit mode", () => {
  beforeEach(async () => {
    _resetContentCache(); // test + worker share the isolate - clears the render-path cache too
    await env.DB.prepare("DELETE FROM content").run();
    await env.DB.prepare(
      "INSERT INTO content (key,value,type,page,updated_at) VALUES ('global.topbar.phone','+1 555 000','text','global',0)",
    ).run();

    (env as any).ADMIN_USERNAME = TEST_USERNAME;
    (env as any).ADMIN_PASSWORD_HASH = await hashPassword(TEST_PASSWORD);
    (env as any).SESSION_SECRET = TEST_SECRET;
  });

  describe("isAdminRequest", () => {
    // isAdminRequest takes a Hono Context, not a bare Request - build a
    // throwaway Hono app with one probe route so the real handler shape gets
    // exercised (same reason pages-inject.test.ts's peers use app.request()
    // instead of calling library functions with a hand-built object).
    function probeApp(capture: { result?: boolean }) {
      const app = new Hono<{ Bindings: Env }>();
      app.get("/probe", async (c) => {
        capture.result = await isAdminRequest(c);
        return c.text("ok");
      });
      return app;
    }

    it("true for a request carrying a valid sn_admin session cookie", async () => {
      const capture: { result?: boolean } = {};
      const token = await signSession({ u: TEST_USERNAME, exp: Date.now() + 60_000 }, TEST_SECRET);
      await probeApp(capture).request("https://x.com/probe", { headers: { Cookie: `sn_admin=${token}` } }, env);
      expect(capture.result).toBe(true);
    });

    it("false with no cookie at all", async () => {
      const capture: { result?: boolean } = {};
      await probeApp(capture).request("https://x.com/probe", {}, env);
      expect(capture.result).toBe(false);
    });

    it("false for an expired token", async () => {
      const capture: { result?: boolean } = {};
      const expired = await signSession({ u: TEST_USERNAME, exp: Date.now() - 1000 }, TEST_SECRET);
      await probeApp(capture).request("https://x.com/probe", { headers: { Cookie: `sn_admin=${expired}` } }, env);
      expect(capture.result).toBe(false);
    });

    it("false for a token signed with the wrong secret", async () => {
      const capture: { result?: boolean } = {};
      const wrongSecret = await signSession({ u: TEST_USERNAME, exp: Date.now() + 60_000 }, "not-the-secret");
      await probeApp(capture).request("https://x.com/probe", { headers: { Cookie: `sn_admin=${wrongSecret}` } }, env);
      expect(capture.result).toBe(false);
    });
  });

  describe("public page rendering", () => {
    it("an authenticated admin's request gets edit-mode assets + data-cms-edit on the home page", async () => {
      const cookie = await loginCookie();
      const res = await SELF.fetch("https://x.com/", { headers: { Cookie: cookie } });
      expect(res.status).toBe(200);
      const body = await res.text();
      expect(body).toContain('data-cms-edit="1"');
      expect(body).toContain("/assets/js/edit-mode.js");
      expect(body).toContain("/assets/css/edit-mode.css");
    });

    it("an anonymous visitor gets neither the assets nor the marker", async () => {
      const res = await SELF.fetch("https://x.com/");
      expect(res.status).toBe(200);
      const body = await res.text();
      expect(body).not.toContain("data-cms-edit");
      expect(body).not.toContain("edit-mode.js");
      expect(body).not.toContain("edit-mode.css");
    });
  });

  describe("POST /admin/inline-save", () => {
    it("with a valid cookie, updates an existing content row and returns the count", async () => {
      const cookie = await loginCookie();
      const res = await SELF.fetch("https://x.com/admin/inline-save", {
        method: "POST",
        headers: { "content-type": "application/json", Cookie: cookie },
        body: JSON.stringify({ edits: [{ key: "global.topbar.phone", value: "+1 999 999" }] }),
      });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data).toMatchObject({ ok: true, count: 1, skipped: 0 });

      const row = await env.DB.prepare("SELECT value, updated_at FROM content WHERE key='global.topbar.phone'").first<{
        value: string;
        updated_at: number;
      }>();
      expect(row?.value).toBe("+1 999 999");
      expect(row?.updated_at).toBeGreaterThan(0);
    });

    it("upserts a key with no matching content row (needed for hide.* flags, which are always new)", async () => {
      await env.DB.prepare("DELETE FROM content WHERE key='no.such.key'").run();
      const cookie = await loginCookie();
      const res = await SELF.fetch("https://x.com/admin/inline-save", {
        method: "POST",
        headers: { "content-type": "application/json", Cookie: cookie },
        body: JSON.stringify({ edits: [{ key: "no.such.key", value: "x" }] }),
      });
      const data = await res.json();
      expect(data).toMatchObject({ ok: true, count: 1, skipped: 0 });

      const row = await env.DB.prepare("SELECT value FROM content WHERE key='no.such.key'").first<{ value: string }>();
      expect(row?.value).toBe("x");

      await env.DB.prepare("DELETE FROM content WHERE key='no.such.key'").run();
    });

    it("rejects a body whose edits field isn't an array (400)", async () => {
      const cookie = await loginCookie();
      const res = await SELF.fetch("https://x.com/admin/inline-save", {
        method: "POST",
        headers: { "content-type": "application/json", Cookie: cookie },
        body: JSON.stringify({ edits: "not-an-array" }),
      });
      expect(res.status).toBe(400);
    });

    it("without a valid session redirects to /admin/login and leaves the row untouched", async () => {
      const res = await SELF.fetch("https://x.com/admin/inline-save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ edits: [{ key: "global.topbar.phone", value: "hacked" }] }),
        redirect: "manual",
      });
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("/admin/login");

      const row = await env.DB.prepare("SELECT value FROM content WHERE key='global.topbar.phone'").first<{ value: string }>();
      expect(row?.value).toBe("+1 555 000");
    });
  });
});
