import { SELF } from "cloudflare:test";
import { describe, it, expect } from "vitest";

describe("pages", () => {
  it("GET / serves the home template as HTML", async () => {
    const res = await SELF.fetch("https://example.com/");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    const body = await res.text();
    expect(body).toContain("</html>");
  });

  it("GET /about serves the about page", async () => {
    const res = await SELF.fetch("https://example.com/about");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("</html>");
  });

  it("templates reference root-absolute assets", async () => {
    const body = await (await SELF.fetch("https://example.com/")).text();
    expect(body).toContain('/assets/');
    expect(body).not.toContain('src="assets/');
  });
});
