import { env } from "cloudflare:test";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { injectLists } from "../src/lib/listinject";
import { _resetCollectionsCache } from "../src/lib/collections";
import { _resetInstagramCache } from "../src/lib/instagram";

// Regression test for the 4 Aug 2026 live incident.
//
// The Instagram feed shipped before its migration was applied to remote D1.
// loadFeed() threw "no such table: instagram_posts", the rejection escaped the
// async HTMLRewriter element handler, and the transform stream ABORTED. Headers
// were already sent, so the homepage served **200 with a truncated body** -
// it stopped dead at the social section: no footer, no </body>, no </html>.
//
// A 200 is the nasty part: uptime checks stay green while the page is broken.

const PAGE = `<!doctype html><html><body>
<div id="before">before</div>
<section class="social-section"><div class="swiper-wrapper" data-cms-list="instagram:carousel"></div></section>
<footer id="after">after</footer>
</body></html>`;

const htmlResponse = () =>
  new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } });

beforeEach(() => {
  _resetCollectionsCache();
  _resetInstagramCache();
});

describe("injectLists resilience", () => {
  it("still emits a COMPLETE page when the feed query throws", async () => {
    // Exactly the production failure: the table does not exist.
    const broken = {
      ...env,
      DB: {
        prepare() {
          return {
            bind() {
              return this;
            },
            all() {
              return Promise.reject(new Error("D1_ERROR: no such table: instagram_posts"));
            },
            first() {
              return Promise.reject(new Error("D1_ERROR: no such table: instagram_posts"));
            },
            run() {
              return Promise.reject(new Error("D1_ERROR: no such table: instagram_posts"));
            },
          };
        },
      },
    } as unknown as typeof env;

    const out = await injectLists(htmlResponse(), broken).text();

    // The whole point: everything AFTER the failing slot still made it out.
    expect(out).toContain('id="after"');
    expect(out).toContain("</body>");
    expect(out).toContain("</html>");
    // And the slot degrades to empty, which the CSS collapses.
    expect(out).toContain('data-cms-list="instagram:carousel"></div>');
  });

  it("renders normally when the query succeeds", async () => {
    await env.DB.prepare("DELETE FROM instagram_posts").run();
    await env.DB.prepare(
      `INSERT INTO instagram_posts (id,media_type,media_url,permalink,caption,timestamp)
       VALUES ('a','IMAGE','https://cdn/a.jpg','https://www.instagram.com/p/a/','hello','2026-08-01T00:00:00+0000')`,
    ).run();
    _resetInstagramCache();
    const out = await injectLists(htmlResponse(), env).text();
    expect(out).toContain("ig-post");
    expect(out).toContain("</html>");
  });
});
