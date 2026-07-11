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
});
