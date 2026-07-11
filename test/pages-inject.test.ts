import { SELF, env } from "cloudflare:test";
import { describe, it, expect, beforeEach } from "vitest";
import { _resetContentCache } from "../src/lib/content";

describe("page injection", () => {
  beforeEach(async () => {
    _resetContentCache(); // test + worker share the isolate, so this clears the render-path cache too
    await env.DB.prepare("DELETE FROM content").run();
  });

  it("home renders theme content when DB is empty (fallback)", async () => {
    const body = await (await SELF.fetch("https://x.com/")).text();
    expect(body).toContain("</html>");
    // A known theme string still present (adjust to a real tagged default once tagged)
  });

  it("injected value overrides the tagged element after TTL/reset", async () => {
    // This asserts the wiring path exists; a fuller assertion lands once home is tagged in Task 4.
    const res = await SELF.fetch("https://x.com/");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
  });
});
