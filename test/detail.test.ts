import { SELF, env } from "cloudflare:test";
import { describe, it, expect, beforeEach } from "vitest";
import { _resetContentCache } from "../src/lib/content";
import { _resetCollectionsCache } from "../src/lib/collections";

describe("blog detail /blog/:slug", () => {
  beforeEach(async () => {
    _resetContentCache();
    _resetCollectionsCache();
    await env.DB.prepare("DELETE FROM blog_posts").run();
    await env.DB.prepare("DELETE FROM blog_comments").run();
  });

  it("renders a published post at its slug, with title and body injected", async () => {
    await env.DB.prepare(
      `INSERT INTO blog_posts (slug,title,excerpt,body,image,author,category,date_label,tags,status,published_at) VALUES
       ('freight-trends','Freight Trends 2026','excerpt text','<p>Full article body.</p>','/assets/img/post-1.jpg','Jane Doe','Logistics','10 Jan 2026','Business,Freight','published',1000)`,
    ).run();

    const res = await SELF.fetch("https://x.com/blog/freight-trends");
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("Freight Trends 2026");
    expect(body).toContain("Full article body.");
    expect(body).toContain("Jane Doe");
    expect(body).toContain("/assets/img/post-1.jpg");
  });

  it("returns 404 for a draft post (not published)", async () => {
    await env.DB.prepare(
      `INSERT INTO blog_posts (slug,title,status,published_at) VALUES ('draft-post','Draft Post','draft',1000)`,
    ).run();

    const res = await SELF.fetch("https://x.com/blog/draft-post");
    expect(res.status).toBe(404);
  });

  it("returns 404 for an unknown slug", async () => {
    const res = await SELF.fetch("https://x.com/blog/does-not-exist");
    expect(res.status).toBe(404);
  });

  it("injects prev/next links between adjacent published posts", async () => {
    await env.DB.prepare(
      `INSERT INTO blog_posts (slug,title,status,published_at) VALUES
       ('older','Older Post','published',1000),
       ('middle','Middle Post','published',2000),
       ('newer','Newer Post','published',3000)`,
    ).run();

    const res = await SELF.fetch("https://x.com/blog/middle");
    const body = await res.text();
    expect(body).toContain("/blog/newer"); // prev = next-newer
    expect(body).toContain("/blog/older"); // next = next-older
  });

  it("falls back to the blog list link at the newest/oldest boundary", async () => {
    await env.DB.prepare(
      `INSERT INTO blog_posts (slug,title,status,published_at) VALUES ('only-post','Only Post','published',1000)`,
    ).run();

    const res = await SELF.fetch("https://x.com/blog/only-post");
    const body = await res.text();
    expect(body).toContain('href="/blog"');
  });

  it("still injects global content (header/footer) on the detail page", async () => {
    await env.DB.prepare(
      `INSERT INTO blog_posts (slug,title,status,published_at) VALUES ('with-globals','With Globals','published',1000)`,
    ).run();
    await env.DB.prepare(
      "INSERT INTO content (key,value,type,page) VALUES ('global.topbar.phone','+1 555 999','text','global')",
    ).run();

    const res = await SELF.fetch("https://x.com/blog/with-globals");
    const body = await res.text();
    expect(body).toContain("+1 555 999");
  });

  it("GET /blog (list page) still returns 200 - no collision with the :slug route", async () => {
    const res = await SELF.fetch("https://x.com/blog");
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("</html>");
  });
});
