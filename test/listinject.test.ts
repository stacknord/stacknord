import { env } from "cloudflare:test";
import { describe, it, expect, beforeEach } from "vitest";
import { Hono } from "hono";
import type { Env } from "../src/env";
import { injectLists, paginate, PAGE_SIZE, renderPagination } from "../src/lib/listinject";
import { _resetCollectionsCache } from "../src/lib/collections";
import { registerPages } from "../src/routes/pages";

function res(html: string) {
  return new Response(html, { headers: { "content-type": "text/html" } });
}

// Throwaway Hono app w/ only pages.ts registered - same convention as
// pagevis.test.ts's buildApp() - exercises the real /projects -> /products
// redirect wired in registerPages() without booting the full index.ts stack.
function buildApp() {
  const app = new Hono<{ Bindings: Env }>();
  registerPages(app);
  return app;
}

describe("injectLists", () => {
  beforeEach(async () => {
    _resetCollectionsCache();
    await env.DB.prepare("DELETE FROM collection_items").run();
    await env.DB.prepare("DELETE FROM blog_posts").run();
  });

  it("replaces fallback markup with rendered cards, titles escaped", async () => {
    await env.DB.prepare(
      `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
       ('services','road',1,'/img/road.jpg','{"title":"Road Freight","body":"fast"}','published'),
       ('services','ocean',2,'/img/ocean.jpg','{"title":"Ocean Freight","body":"slow"}','published')`,
    ).run();

    const out = await injectLists(res(`<div data-cms-list="services">FALLBACK</div>`), env).text();

    expect(out).not.toContain("FALLBACK");
    expect(out).toContain("Road Freight");
    expect(out).toContain("Ocean Freight");
  });

  it("leaves the fallback markup when the collection is empty", async () => {
    const out = await injectLists(res(`<div data-cms-list="services">FALLBACK</div>`), env).text();
    expect(out).toContain("FALLBACK");
  });

  it("escapes a title containing a script tag", async () => {
    await env.DB.prepare(
      `INSERT INTO collection_items (collection,slug,sort_order,data,status) VALUES
       ('services','x',1,'{"title":"<script>alert(1)</script>","body":"b"}','published')`,
    ).run();

    const out = await injectLists(res(`<div data-cms-list="services">FALLBACK</div>`), env).text();

    expect(out).toContain("&lt;script&gt;");
    expect(out).not.toContain("<script>alert(1)</script>");
  });

  describe("projects", () => {
    it("leaves fallback markup when the collection is empty (grid variant)", async () => {
      const out = await injectLists(res(`<div data-cms-list="projects">FALLBACK</div>`), env).text();
      expect(out).toContain("FALLBACK");
    });

    it("renders cards (grid variant) with escaped fields, correct slug link", async () => {
      await env.DB.prepare(
        `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
         ('projects','freight-wave',1,'/img/p1.jpg','{"category":"Logistics","title":"<b>Freight</b> Wave"}','published')`,
      ).run();

      const out = await injectLists(res(`<div data-cms-list="projects">FALLBACK</div>`), env).text();
      expect(out).not.toContain("FALLBACK");
      expect(out).toContain('class="col-md-4 col-sm-6"');
      expect(out).toContain("/projects/freight-wave");
      expect(out).toContain("&lt;b&gt;Freight&lt;/b&gt; Wave");
      expect(out).not.toContain("<b>Freight</b> Wave");
    });

    it("renders cards (carousel variant) wrapped in swiper-slide, reading the same collection", async () => {
      await env.DB.prepare(
        `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
         ('projects','freight-wave',1,'/img/p1.jpg','{"category":"Logistics","title":"Freight Wave"}','published')`,
      ).run();

      const out = await injectLists(res(`<div data-cms-list="projects:carousel">FALLBACK</div>`), env).text();
      expect(out).not.toContain("FALLBACK");
      expect(out).toContain('class="swiper-slide"');
      expect(out).toContain("Freight Wave");
    });
  });

  describe("team_members", () => {
    it("leaves fallback markup when the collection is empty", async () => {
      const out = await injectLists(res(`<div data-cms-list="team_members">FALLBACK</div>`), env).text();
      expect(out).toContain("FALLBACK");
    });

    it("renders team cards with escaped name/position, correct slug link and social href", async () => {
      await env.DB.prepare(
        `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
         ('team_members','jane-doe',1,'/img/team-1.jpg','{"name":"<script>x</script>","position":"Dispatcher","facebook":"https://fb.example/jane"}','published')`,
      ).run();

      const out = await injectLists(res(`<div data-cms-list="team_members">FALLBACK</div>`), env).text();
      expect(out).not.toContain("FALLBACK");
      expect(out).toContain("/team/jane-doe");
      expect(out).toContain("https://fb.example/jane");
      expect(out).toContain("&lt;script&gt;x&lt;/script&gt;");
      expect(out).not.toContain("<script>x</script>");
    });
  });

  describe("testimonials", () => {
    it("leaves fallback markup when the collection is empty (grid variant)", async () => {
      const out = await injectLists(res(`<div data-cms-list="testimonials">FALLBACK</div>`), env).text();
      expect(out).toContain("FALLBACK");
    });

    it("renders N star icons matching rating, escapes quote (grid variant)", async () => {
      await env.DB.prepare(
        `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
         ('testimonials','jane',1,'/img/team-1.jpg','{"name":"Jane","role":"Supervisor","quote":"<script>x</script>","rating":3}','published')`,
      ).run();

      const out = await injectLists(res(`<div data-cms-list="testimonials">FALLBACK</div>`), env).text();
      expect(out).not.toContain("FALLBACK");
      expect(out).toContain('class="col-md-6"');
      expect((out.match(/fa-sharp fa-solid fa-star/g) ?? []).length).toBe(3);
      expect(out).toContain("&lt;script&gt;x&lt;/script&gt;");
      expect(out).not.toContain("<script>x</script>");
    });

    it("renders the carousel variant wrapped in swiper-slide, with matching star count", async () => {
      await env.DB.prepare(
        `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
         ('testimonials','jane',1,'/img/team-1.jpg','{"name":"Jane","role":"Supervisor","quote":"great","rating":5}','published')`,
      ).run();

      const out = await injectLists(res(`<div data-cms-list="testimonials:carousel">FALLBACK</div>`), env).text();
      expect(out).not.toContain("FALLBACK");
      expect(out).toContain('class="swiper-slide"');
      expect((out.match(/fa-sharp fa-solid fa-star/g) ?? []).length).toBe(5);
    });
  });

  describe("sponsors", () => {
    it("leaves fallback markup when the collection is empty (carousel variant)", async () => {
      const out = await injectLists(res(`<div data-cms-list="sponsors:carousel">FALLBACK</div>`), env).text();
      expect(out).toContain("FALLBACK");
    });

    it("renders sponsor logos (carousel variant) with logo image and href", async () => {
      await env.DB.prepare(
        `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
         ('sponsors','acme',1,'/img/sponsor-01.png','{"href":"https://acme.example"}','published')`,
      ).run();

      const out = await injectLists(res(`<div data-cms-list="sponsors:carousel">FALLBACK</div>`), env).text();
      expect(out).not.toContain("FALLBACK");
      expect(out).toContain('class="swiper-slide"');
      expect(out).toContain("https://acme.example");
      expect(out).toContain("/img/sponsor-01.png");
    });
  });

  describe("faq_items", () => {
    it("leaves fallback markup when the collection is empty", async () => {
      const out = await injectLists(res(`<div data-cms-list="faq_items">FALLBACK</div>`), env).text();
      expect(out).toContain("FALLBACK");
    });

    it("renders escaped question/answer with unique accordion ids per item, first item expanded", async () => {
      await env.DB.prepare(
        `INSERT INTO collection_items (collection,slug,sort_order,data,status) VALUES
         ('faq_items','q1',1,'{"question":"<b>What</b> is freight?","answer":"Answer one"}','published'),
         ('faq_items','q2',2,'{"question":"Second question","answer":"Answer two"}','published')`,
      ).run();

      const out = await injectLists(res(`<div data-cms-list="faq_items">FALLBACK</div>`), env).text();
      expect(out).not.toContain("FALLBACK");
      expect(out).toContain("&lt;b&gt;What&lt;/b&gt; is freight?");
      expect(out).not.toContain("<b>What</b> is freight?");
      expect(out).toContain("Answer one");
      expect(out).toContain("Second question");

      // unique ids per item (Bootstrap collapse breaks on duplicate ids)
      const headingIds = [...out.matchAll(/accordion-header" id="([^"]+)"/g)].map((m) => m[1]);
      const collapseIds = [...out.matchAll(/data-bs-target="#([^"]+)"/g)].map((m) => m[1]);
      expect(headingIds.length).toBe(2);
      expect(new Set(headingIds).size).toBe(2);
      expect(new Set(collapseIds).size).toBe(2);

      // first item expanded, second collapsed (matches theme default)
      expect(out).toContain('aria-expanded="true"');
      expect(out).toContain('aria-expanded="false"');
      expect(out).toContain("accordion-collapse collapse show");
    });
  });

  describe("branches", () => {
    it("leaves fallback markup when the collection is empty", async () => {
      const out = await injectLists(res(`<div data-cms-list="branches">FALLBACK</div>`), env).text();
      expect(out).toContain("FALLBACK");
    });

    it("renders escaped country/address and the flag image", async () => {
      await env.DB.prepare(
        `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
         ('branches','germany',1,'/img/germany.png','{"country":"<b>Germany</b>","address":"123 Main St"}','published')`,
      ).run();

      const out = await injectLists(res(`<div data-cms-list="branches">FALLBACK</div>`), env).text();
      expect(out).not.toContain("FALLBACK");
      expect(out).toContain("&lt;b&gt;Germany&lt;/b&gt;");
      expect(out).not.toContain("<b>Germany</b>");
      expect(out).toContain("123 Main St");
      expect(out).toContain("/img/germany.png");
    });
  });

  describe("services:card (company.html variant)", () => {
    it("leaves fallback markup when the collection is empty", async () => {
      const out = await injectLists(res(`<div data-cms-list="services:card">FALLBACK</div>`), env).text();
      expect(out).toContain("FALLBACK");
    });

    it("renders the .service-card markup (not .service-item), reading the same services collection", async () => {
      await env.DB.prepare(
        `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
         ('services','road',1,'/img/road.jpg','{"title":"<i>Road</i> Freight","body":"fast"}','published')`,
      ).run();

      const out = await injectLists(res(`<div data-cms-list="services:card">FALLBACK</div>`), env).text();
      expect(out).not.toContain("FALLBACK");
      expect(out).toContain('class="service-card wow fade-in-bottom"');
      expect(out).not.toContain('class="service-item');
      expect(out).toContain("&lt;i&gt;Road&lt;/i&gt; Freight");
      expect(out).not.toContain("<i>Road</i> Freight");
      expect(out).toContain("/services/road");
    });
  });

  it("renders product catalog cards linking to the service detail page", async () => {
    await env.DB.prepare(
      `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
       ('services','manual-pallet-truck',1,'/assets/img/products/mpt-1.webp',
        '{"title":"Manual Pallet Truck","body":"Move loaded pallets without the strain.","category":"Pallet Trucks"}','published')`,
    ).run();

    const out = await injectLists(res(`<div data-cms-list="services:catalog">FALLBACK</div>`), env).text();

    expect(out).not.toContain("FALLBACK");
    expect(out).toContain("Manual Pallet Truck");
    expect(out).toContain('href="/services/manual-pallet-truck"');
    expect(out).toContain("/assets/img/products/mpt-1.webp");
    expect(out).toContain("Pallet Trucks");
  });

  it("escapes catalog card title containing markup", async () => {
    await env.DB.prepare(
      `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
       ('services','product1',1,'/img/prod.webp','{"title":"<script>alert(1)</script>","body":"desc","category":"Gear"}','published')`,
    ).run();

    const out = await injectLists(res(`<div data-cms-list="services:catalog">FALLBACK</div>`), env).text();

    expect(out).not.toContain("FALLBACK");
    expect(out).toContain("&lt;script&gt;");
    expect(out).not.toContain("<script>alert(1)</script>");
  });

  it("escapes catalog card image src to prevent attribute breakout", async () => {
    await env.DB.prepare(
      `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
       ('services','product2',1,'x" onerror="alert(1)','{"title":"Product","body":"desc","category":"Gear"}','published')`,
    ).run();

    const out = await injectLists(res(`<div data-cms-list="services:catalog">FALLBACK</div>`), env).text();

    expect(out).not.toContain("FALLBACK");
    expect(out).not.toContain('onerror="alert(1)');
    expect(out).toContain("&quot;");
  });

  it("escapes catalog card slug to prevent href attribute breakout", async () => {
    await env.DB.prepare(
      `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
       ('services','product"evil',1,'/img/prod.webp','{"title":"Product","body":"desc","category":"Gear"}','published')`,
    ).run();

    const out = await injectLists(res(`<div data-cms-list="services:catalog">FALLBACK</div>`), env).text();

    expect(out).not.toContain("FALLBACK");
    // the quote must be escaped so it cannot break out of the href attribute
    expect(out).not.toContain('href="/services/product"evil"');
    expect(out).toContain("&quot;");
  });

  describe("blog", () => {
    it("leaves fallback markup when there are no published posts", async () => {
      const out = await injectLists(res(`<div data-cms-list="blog">FALLBACK</div>`), env).text();
      expect(out).toContain("FALLBACK");
    });

    it("renders only published posts, newest first, fields escaped, own-table read (not collection_items)", async () => {
      await env.DB.prepare(
        `INSERT INTO blog_posts (slug,title,excerpt,image,author,category,date_label,status,published_at) VALUES
         ('older','Older Post','older excerpt','/img/post-2.jpg','Jane','Logistics','Jan 1 2025','published',1000),
         ('newer','<b>Newer</b> Post','newer excerpt','/img/post-1.jpg','John','Freight','Jan 10 2025','published',2000),
         ('draft-post','Draft Post','draft excerpt',NULL,'Jane','Logistics','Jan 5 2025','draft',3000)`,
      ).run();

      const out = await injectLists(res(`<div data-cms-list="blog">FALLBACK</div>`), env).text();
      expect(out).not.toContain("FALLBACK");
      expect(out).not.toContain("Draft Post");
      expect(out).toContain("&lt;b&gt;Newer&lt;/b&gt; Post");
      expect(out).not.toContain("<b>Newer</b> Post");
      expect(out).toContain("/blog/newer");
      expect(out).toContain("/blog/older");
      expect(out.indexOf("newer")).toBeLessThan(out.indexOf("older")); // newest first
      expect(out).toContain('class="post-card"');
    });
  });

  describe("blog:card (index.html teaser variant)", () => {
    it("leaves fallback markup when there are no published posts", async () => {
      const out = await injectLists(res(`<div data-cms-list="blog:card">FALLBACK</div>`), env).text();
      expect(out).toContain("FALLBACK");
    });

    it("renders the wow-reveal teaser card, reading the same blog_posts table", async () => {
      await env.DB.prepare(
        `INSERT INTO blog_posts (slug,title,excerpt,author,category,date_label,status,published_at) VALUES
         ('sample-post','Sample Post','excerpt text','John','Freight','Jan 10 2025','published',1000)`,
      ).run();

      const out = await injectLists(res(`<div data-cms-list="blog:card">FALLBACK</div>`), env).text();
      expect(out).not.toContain("FALLBACK");
      expect(out).toContain('class="post-card wow fade-in-bottom"');
      expect(out).toContain("/blog/sample-post");
      expect(out).toContain("Sample Post");
    });
  });

  describe("card icons + escaping", () => {
    it("tags a glyph icon with data-ci-icon so the inline picker can edit it", async () => {
      await env.DB.prepare(
        `INSERT INTO collection_items (collection,slug,sort_order,data,status) VALUES
         ('services','glyph',1,'{"title":"A","body":"b","icon":"logis logis-truck-2"}','published')`,
      ).run();
      const out = await injectLists(res(`<div data-cms-list="services">FALLBACK</div>`), env).text();
      expect(out).toContain('<i class="logis logis-truck-2" data-ci-icon="services:');
    });

    it("renders an uploaded custom-icon URL as a background-image <i>, still editable", async () => {
      await env.DB.prepare(
        `INSERT INTO collection_items (collection,slug,sort_order,data,status) VALUES
         ('services','custom',1,'{"title":"A","body":"b","icon":"/media/my-icon.png"}','published')`,
      ).run();
      const out = await injectLists(res(`<div data-cms-list="services">FALLBACK</div>`), env).text();
      expect(out).toContain('class="cms-custom-icon"');
      expect(out).toContain("background-image:url('/media/my-icon.png')");
      expect(out).toContain('data-ci-icon="services:');
    });

    it("percent-encodes a hostile icon URL so it cannot break out of the CSS url()", async () => {
      await env.DB.prepare(
        `INSERT INTO collection_items (collection,slug,sort_order,data,status) VALUES
         ('services','evil',1,'{"title":"A","body":"b","icon":"/x'')%3Bbackground:url(evil"}','published')`,
      ).run();
      const out = await injectLists(res(`<div data-cms-list="services">FALLBACK</div>`), env).text();
      // the raw breakout sequence must NOT survive verbatim in the style attr
      expect(out).not.toContain("');background:url(evil");
    });

    // Regression: the two payloads that PROVABLY defeated the old rich() denylist
    // (split-tag reconstruction + `/`-separated onerror) must render fully inert
    // now that card text is plain-text + esc() (character-level escape, not a
    // denylist). No live <script>/<img/onerror can survive.
    it("neutralizes the split-tag and img/onerror payloads that broke the old denylist", async () => {
      const split = "<scri<script>pt>alert(1)</scri<script>pt>";
      const img = "<img/onerror=alert(1) src=x>";
      await env.DB.prepare(
        `INSERT INTO collection_items (collection,slug,sort_order,data,status) VALUES ('services','xss',1,?,'published')`,
      )
        .bind(JSON.stringify({ title: split, body: img }))
        .run();
      const out = await injectLists(res(`<div data-cms-list="services">FALLBACK</div>`), env).text();
      expect(out).not.toContain("<scri"); // no live/partial script tag
      expect(out).not.toContain("<img/onerror"); // no live onerror img
      expect(out).toContain("&lt;"); // payload is present but escaped/inert
    });

    // Regression: a plain "&" in a card field must escape EXACTLY ONCE (was
    // double-escaping to "&amp;amp;" and showing the literal tag/entity).
    it("renders a plain ampersand once, not double-escaped", async () => {
      await env.DB.prepare(
        `INSERT INTO collection_items (collection,slug,sort_order,data,status) VALUES
         ('services','amp',1,'{"title":"Air & Sea Freight","body":"b"}','published')`,
      ).run();
      const out = await injectLists(res(`<div data-cms-list="services">FALLBACK</div>`), env).text();
      expect(out).toContain("Air &amp; Sea Freight");
      expect(out).not.toContain("&amp;amp;");
    });
  });
});

describe("paginate", () => {
  const items = Array.from({ length: 12 }, (_, i) => i);
  it("slices page 1", () => {
    expect(paginate(items, 1, 9)).toEqual({ slice: items.slice(0, 9), page: 1, totalPages: 2 });
  });
  it("slices the last page", () => {
    expect(paginate(items, 2, 9)).toEqual({ slice: items.slice(9), page: 2, totalPages: 2 });
  });
  it("clamps an over-range page to the last page", () => {
    expect(paginate(items, 99, 9).page).toBe(2);
  });
  it("clamps garbage/zero/negative to page 1", () => {
    expect(paginate(items, 0, 9).page).toBe(1);
    expect(paginate(items, -3, 9).page).toBe(1);
    expect(paginate(items, NaN, 9).page).toBe(1);
  });
  it("reports 1 total page when empty", () => {
    expect(paginate([], 1, 9)).toEqual({ slice: [], page: 1, totalPages: 1 });
  });
});

describe("catalog pagination", () => {
  beforeEach(async () => {
    _resetCollectionsCache();
    await env.DB.prepare("DELETE FROM collection_items").run();
    await env.DB.prepare("DELETE FROM blog_posts").run();
  });

  async function seed(n: number) {
    for (let i = 1; i <= n; i++) {
      await env.DB.prepare(
        `INSERT INTO collection_items (collection,slug,sort_order,data,status)
         VALUES ('services',?,?,?,'published')`,
      ).bind(`p${i}`, i, JSON.stringify({ title: `Product ${i}`, body: "b" })).run();
    }
  }
  const page = (n?: number) =>
    injectLists(
      res(`<div data-cms-list="services:catalog">FALLBACK</div><div data-cms-pagination="services:catalog"></div>`),
      env,
      n,
    ).text();

  it("shows only PAGE_SIZE cards and renders controls when over the limit", async () => {
    await seed(12);
    const out = await page(1);
    expect(out).toContain("Product 1");
    expect(out).toContain("Product 9");
    expect(out).not.toContain("Product 10");
    expect(out).toContain('href="/products?page=2"');
  });

  it("renders the remainder on the last page", async () => {
    await seed(12);
    const out = await page(2);
    expect(out).toContain("Product 10");
    expect(out).not.toContain("Product 1<");
  });

  it("renders NO controls at or under the limit", async () => {
    await seed(9);
    const out = await page(1);
    expect(out).toContain("Product 9");
    expect(out).not.toContain("?page=2");
  });

  it("redirects the old /projects URL to /products, keeping ?page", async () => {
    // Registered in pages.ts, so this asserts via the real app - see the
    // pages.test.ts pattern for building it.
    const app = buildApp();
    const r1 = await app.request("/projects", {}, env);
    expect(r1.status).toBe(301);
    expect(r1.headers.get("location")).toBe("/products");
    const r2 = await app.request("/projects?page=2", {}, env);
    expect(r2.headers.get("location")).toBe("/products?page=2");
  });

  it("caps the home services teaser at 6 cards", async () => {
    await seed(12);
    const out = await injectLists(res(`<div data-cms-list="services">FALLBACK</div>`), env).text();
    const cards = (out.match(/data-ci="services:\d+:title"/g) || []).length;
    expect(cards).toBe(6);
    expect(out).toContain("Product 6");
    expect(out).not.toContain("Product 7");
  });

  it("shows every product when the collection is under the teaser cap", async () => {
    await seed(4);
    const out = await injectLists(res(`<div data-cms-list="services">FALLBACK</div>`), env).text();
    expect((out.match(/data-ci="services:\d+:title"/g) || []).length).toBe(4);
  });

  it("does not cap the catalog or the home carousel", async () => {
    await seed(12);
    const cat = await injectLists(res(`<div data-cms-list="services:catalog">F</div>`), env, 1).text();
    expect((cat.match(/data-ci="services:\d+:title"/g) || []).length).toBe(9); // PAGE_SIZE, not 6
    const car = await injectLists(res(`<div data-cms-list="services:carousel">F</div>`), env).text();
    expect((car.match(/data-ci="services:\d+:title"/g) || []).length).toBe(12); // carousel scrolls, no cap
  });

  // Guards that a ?page value never slices a list that isn't the catalog. This
  // used `services` as its example, but that list is now deliberately capped at
  // 6 (home teaser), so it can no longer demonstrate "renders in full" - the
  // uncapped carousel does. The guarantee under test is unchanged.
  it("does not paginate non-catalog lists", async () => {
    await seed(12);
    const out = await injectLists(res(`<div data-cms-list="services:carousel">FALLBACK</div>`), env, 1).text();
    expect(out).toContain("Product 12");
  });

  it("renders controls even when the pagination container appears before the list element", async () => {
    // HTMLRewriter fires handlers in document order; the list handler is
    // async. If the pagination handler depended on state the list handler
    // computed, it would run on stale defaults here and render nothing.
    await seed(12);
    const out = await injectLists(
      res(`<div data-cms-pagination="services:catalog"></div><div data-cms-list="services:catalog">FALLBACK</div>`),
      env,
      1,
    ).text();
    expect(out).toContain('href="/products?page=2"');
  });

  it("renders the current page as a styleable <a>, not an unstyled <span>", async () => {
    await seed(12);
    const out = await page(1);
    expect(out).toContain('<a class="active"');
    expect(out).not.toContain('<span class="active"');
  });
});

describe("renderPagination query separator", () => {
  it("uses ? for a bare base path", () => {
    const html = renderPagination(1, 3, "/products");
    expect(html).toContain('href="/products?page=2"');
  });
  it("uses & when the base path already carries a query (e.g. ?category=)", () => {
    // A category filter that spans >1 page must not produce ...?category=x?page=2.
    const html = renderPagination(1, 3, "/products?category=stackers");
    expect(html).toContain('href="/products?category=stackers&page=2"');
    expect(html).not.toContain("?category=stackers?page=");
  });
});
