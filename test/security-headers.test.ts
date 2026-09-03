// Guards the headers themselves, not the middleware in isolation: the point of
// failure is someone registering a route above app.use("*", securityHeaders)
// in index.ts, which a unit test of the middleware would never catch.
import { SELF } from "cloudflare:test";
import { describe, it, expect } from "vitest";

const REQUIRED = [
  ["strict-transport-security", "max-age=31536000"],
  ["x-content-type-options", "nosniff"],
  ["referrer-policy", "strict-origin-when-cross-origin"],
  ["x-frame-options", "SAMEORIGIN"],
] as const;

describe("security headers", () => {
  for (const path of ["/api/health", "/", "/admin", "/assets/css/main.css"]) {
    it(`sets them on ${path}`, async () => {
      const res = await SELF.fetch(`https://example.com${path}`, { redirect: "manual" });
      for (const [name, value] of REQUIRED) {
        expect(res.headers.get(name), `${name} on ${path}`).toContain(value);
      }
    });
  }

  it("CSP blocks framing, plugins, base-tag and off-site form posts", async () => {
    const csp = (await SELF.fetch("https://example.com/api/health")).headers.get(
      "content-security-policy",
    );
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
  });
});
