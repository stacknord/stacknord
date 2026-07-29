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
    // A tagged element's theme default, now that home.html is tagged (Task 4):
    expect(body).toContain("+91 99899 90999"); // global.topbar.phone fallback text
  });

  it("injects a seeded global value into the served page", async () => {
    await env.DB.prepare(
      "INSERT INTO content (key,value,type,page) VALUES ('global.topbar.phone','+1 555 000','text','global')"
    ).run();
    await env.DB.prepare(
      "INSERT INTO content (key,value,type,page) VALUES ('global.footer.phone','<span>Phone:</span>+1 555 000','richtext','global')"
    ).run();
    const body = await (await SELF.fetch("https://x.com/")).text();
    expect(body).toContain("+1 555 000");
    expect(body).not.toContain("+91 99899 90999");
  });

  it("falls back to theme content when the key is absent from the DB", async () => {
    // content table was cleared in beforeEach and nothing was inserted for this key
    const body = await (await SELF.fetch("https://x.com/")).text();
    expect(body).toContain("+91 99899 90999"); // global.topbar.phone theme default
  });
});
