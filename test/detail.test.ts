import { SELF, env } from "cloudflare:test";
import { describe, it, expect, beforeEach } from "vitest";
import { _resetContentCache } from "../src/lib/content";
import { _resetCollectionsCache } from "../src/lib/collections";

// image lives in its own column (not the data JSON blob) - matches the real
// collection_items schema/seed shape (scripts/seed-collections.mjs).
async function insertItem(
  collection: string,
  slug: string,
  image: string | null,
  data: Record<string, unknown>,
  status = "published",
) {
  await env.DB.prepare(
    "INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES (?,?,0,?,?,?)",
  )
    .bind(collection, slug, image, JSON.stringify(data), status)
    .run();
}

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

describe("service detail /services/:slug", () => {
  beforeEach(async () => {
    _resetContentCache();
    _resetCollectionsCache();
    await env.DB.prepare("DELETE FROM collection_items").run();
    await env.DB.prepare("DELETE FROM content").run();
  });

  it("renders a published service at its slug, with title/body/image injected", async () => {
    await insertItem("services", "road-freight", "/assets/img/post-1.jpg", {
      title: "Road Freight",
      body: "Reliable road freight across the region.",
      icon: "logis logis-truck-2",
      readMoreLabel: "Read More",
    });

    const res = await SELF.fetch("https://x.com/services/road-freight");
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("Road Freight");
    expect(body).toContain("Reliable road freight across the region.");
    expect(body).toContain("/assets/img/post-1.jpg");
  });

  it("returns 404 for a draft service (not published)", async () => {
    await insertItem("services", "draft-service", null, { title: "Draft Service" }, "draft");
    const res = await SELF.fetch("https://x.com/services/draft-service");
    expect(res.status).toBe(404);
  });

  it("returns 404 for an unknown slug", async () => {
    const res = await SELF.fetch("https://x.com/services/does-not-exist");
    expect(res.status).toBe(404);
  });

  it("still injects global content (header/footer) on the detail page", async () => {
    await insertItem("services", "with-globals", null, { title: "With Globals" });
    await env.DB.prepare(
      "INSERT INTO content (key,value,type,page) VALUES ('global.topbar.phone','+1 555 999','text','global')",
    ).run();

    const res = await SELF.fetch("https://x.com/services/with-globals");
    const body = await res.text();
    expect(body).toContain("+1 555 999");
  });

  it("renders the spec table and gallery on a product page", async () => {
    await insertItem("services", "manual-pallet-truck", "/assets/img/products/mpt-1.webp", {
      title: "Manual Pallet Truck",
      body: "Move loaded pallets without the strain.",
      specs: { columns: ["Parameter", "Unit", "SN-PT-2500"], rows: [["Capacity", "kg", "2500"]] },
      gallery: ["/assets/img/products/mpt-1.webp", "/assets/img/products/mpt-2.webp"],
    });

    const res = await SELF.fetch("https://x.com/services/manual-pallet-truck");
    expect(res.status).toBe(200);
    const html = await res.text();

    expect(html).toContain("SN-PT-2500");
    expect(html).toContain("<td>Capacity</td>");
    expect(html).toContain("spec-table-wrap");
    expect(html).toContain('data-gall="product-');
    expect(html).toContain("/assets/img/products/mpt-2.webp");
    expect(html).not.toContain("ROTOPT"); // competitor codes must never ship
  });

  it("falls back gracefully when a product has no specs or gallery", async () => {
    await insertItem("services", "bare", "/assets/img/products/x.webp", { title: "Bare", body: "b" });

    const res = await SELF.fetch("https://x.com/services/bare");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Specification sheet available on request");
    expect(html).not.toContain("spec-table-wrap");
  });

  it("renders gallery fallback when a product has NO image and NO gallery data", async () => {
    await insertItem("services", "no-images", null, { title: "No Images", body: "Empty gallery test" });

    const res = await SELF.fetch("https://x.com/services/no-images");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Product photos coming soon");
    expect(html).not.toContain('data-gall="product-');
  });
});

describe("project detail /projects/:slug", () => {
  beforeEach(async () => {
    _resetContentCache();
    _resetCollectionsCache();
    await env.DB.prepare("DELETE FROM collection_items").run();
    await env.DB.prepare("DELETE FROM content").run();
  });

  it("renders a published project at its slug, with title/category/image injected", async () => {
    await insertItem("projects", "freight-wave", "/assets/img/post-1.jpg", {
      title: "Freight Wave",
      category: "Logistics",
      categoryHref: "/projects",
    });

    const res = await SELF.fetch("https://x.com/projects/freight-wave");
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("Freight Wave");
    expect(body).toContain("Logistics");
    expect(body).toContain("/assets/img/post-1.jpg");
  });

  it("renders admin-supplied body text when present (falls back to theme copy otherwise)", async () => {
    await insertItem("projects", "with-body", null, { title: "With Body", body: "Full project writeup." });
    const res = await SELF.fetch("https://x.com/projects/with-body");
    const body = await res.text();
    expect(body).toContain("Full project writeup.");
  });

  it("returns 404 for a draft project (not published)", async () => {
    await insertItem("projects", "draft-project", null, { title: "Draft Project" }, "draft");
    const res = await SELF.fetch("https://x.com/projects/draft-project");
    expect(res.status).toBe(404);
  });

  it("returns 404 for an unknown slug", async () => {
    const res = await SELF.fetch("https://x.com/projects/does-not-exist");
    expect(res.status).toBe(404);
  });

  it("GET /projects (list page) still returns 200 - no collision with the :slug route", async () => {
    const res = await SELF.fetch("https://x.com/projects");
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("</html>");
  });
});

describe("team member detail /team/:slug", () => {
  beforeEach(async () => {
    _resetContentCache();
    _resetCollectionsCache();
    await env.DB.prepare("DELETE FROM collection_items").run();
    await env.DB.prepare("DELETE FROM content").run();
  });

  it("renders a published member at its slug, with name/position/photo/socials injected", async () => {
    await insertItem("team_members", "phillip-hancock", "/assets/img/team-1.jpg", {
      name: "Phillip Hancock",
      position: "Fleet Supervisor",
      facebook: "https://facebook.com/phillip",
      twitter: "#",
      instagram: "#",
      tiktok: "#",
    });

    const res = await SELF.fetch("https://x.com/team/phillip-hancock");
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("Phillip Hancock");
    expect(body).toContain("Fleet Supervisor");
    expect(body).toContain("/assets/img/team-1.jpg");
    expect(body).toContain("https://facebook.com/phillip");
  });

  it("renders bio text when present (falls back to theme copy otherwise)", async () => {
    await insertItem("team_members", "with-bio", null, { name: "With Bio", bio: "A dedicated logistics professional." });
    const res = await SELF.fetch("https://x.com/team/with-bio");
    const body = await res.text();
    expect(body).toContain("A dedicated logistics professional.");
  });

  it("renders real skill bars from item.data.skills when present", async () => {
    await insertItem("team_members", "with-skills", null, {
      name: "With Skills",
      skills: [
        { label: "On Time Delivery", percent: 92 },
        { label: "Customer Support", percent: 60 },
      ],
    });
    const res = await SELF.fetch("https://x.com/team/with-skills");
    const body = await res.text();
    expect(body).toContain("On Time Delivery");
    expect(body).toContain("92%");
    expect(body).toContain("Customer Support");
    expect(body).toContain("60%");
  });

  it("falls back to the theme's static skill bars when item.data.skills is absent", async () => {
    await insertItem("team_members", "no-skills", null, { name: "No Skills" });
    const res = await SELF.fetch("https://x.com/team/no-skills");
    const body = await res.text();
    expect(body).toContain("Real Time Tracking"); // theme's own demo skill bar text
  });

  it("returns 404 for a draft member (not published)", async () => {
    await insertItem("team_members", "draft-member", null, { name: "Draft Member" }, "draft");
    const res = await SELF.fetch("https://x.com/team/draft-member");
    expect(res.status).toBe(404);
  });

  it("returns 404 for an unknown slug", async () => {
    const res = await SELF.fetch("https://x.com/team/does-not-exist");
    expect(res.status).toBe(404);
  });
});
