import { env } from "cloudflare:test";
import { describe, it, expect, beforeEach } from "vitest";
import { injectLists } from "../src/lib/listinject";
import { _resetCollectionsCache } from "../src/lib/collections";

function res(html: string) {
  return new Response(html, { headers: { "content-type": "text/html" } });
}

describe("injectLists", () => {
  beforeEach(async () => {
    _resetCollectionsCache();
    await env.DB.prepare("DELETE FROM collection_items").run();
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
});
