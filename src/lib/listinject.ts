import type { Env } from "../env";
import { loadCollection, loadBlogPosts } from "./collections";
import type { Item, BlogPost } from "./collections";
import { renderCard, instagramCard } from "./cards";
import { filterItemsByGroup, renderCategoryList, renderProductFilterBar } from "./categories";
import { socialPostUrl } from "./cards";
import { loadFeed } from "./instagram";

export const PAGE_SIZE = 9;

// Client posts ~1-2 times a month, so "show everything" is the sane default -
// this cap only exists so the carousel can't grow unbounded after some years
// of posting. Raise it freely; it is not a performance cliff.
export const IG_FEED_LIMIT = 24;

// Only the product catalog paginates. Every other list (index carousels, the
// services teaser grid, blog) renders in full - slicing those would silently
// hide cards the theme expects to show.
const PAGINATED_LISTS = new Set(["services:catalog"]);
const LIST_BASE_PATH: Record<string, string> = { "services:catalog": "/products" };

// Teaser lists show only the first N items; the full set lives on its own page.
// The homepage "Our Services!" grid renders the same `services` collection as
// the catalog, so once the catalog grew to 12 products the teaser grew with it
// (4 rows of 3) instead of staying a taster. Capped at 6 (2 rows of 3) - the
// "View All Products" CTA next to it goes to /products for the rest.
// Sliced, never paginated: a teaser has no page controls.
const LIST_LIMITS: Record<string, number> = { services: 6 };

export function paginate<T>(
  items: T[],
  page: number,
  size: number,
): { slice: T[]; page: number; totalPages: number } {
  const totalPages = Math.max(1, Math.ceil(items.length / size));
  // Garbage/out-of-range never 404s and never yields an empty grid - clamp.
  const p = Math.min(Math.max(Math.trunc(Number(page)) || 1, 1), totalPages);
  return { slice: items.slice((p - 1) * size, p * size), page: p, totalPages };
}

/** Theme .pagination-wrap markup, real hrefs. Empty when there's one page. */
export function renderPagination(page: number, totalPages: number, basePath: string): string {
  if (totalPages <= 1) return "";
  // basePath may already carry a query (e.g. ?category=stackers) - use & then.
  const sep = basePath.includes("?") ? "&" : "?";
  const href = (n: number) => (n === 1 ? basePath : `${basePath}${sep}page=${n}`);
  const items: string[] = [];
  if (page > 1) items.push(`<li><a href="${href(page - 1)}" aria-label="Previous page"><i class="fa-regular fa-arrow-left"></i></a></li>`);
  for (let n = 1; n <= totalPages; n++) {
    items.push(
      n === page
        ? `<li><a class="active" aria-current="page">${n}</a></li>`
        : `<li><a href="${href(n)}">${n}</a></li>`,
    );
  }
  if (page < totalPages) items.push(`<li><a href="${href(page + 1)}" aria-label="Next page"><i class="fa-regular fa-arrow-right"></i></a></li>`);
  return `<ul class="pagination-wrap">${items.join("")}</ul>`;
}

/**
 * Wrap an async HTMLRewriter element handler so a failure inside it cannot
 * kill the response.
 *
 * WHY THIS EXISTS (live incident, 4 Aug 2026): the Instagram feed shipped
 * before its migration had been applied to the remote D1. `loadFeed()` threw
 * "no such table", the rejection propagated out of the async element handler,
 * and HTMLRewriter ABORTED THE TRANSFORM STREAM. Headers were already sent,
 * so the homepage returned **200 with a truncated body** - it stopped dead at
 * the social section, no footer, no </body>. A 200 means no alarm fires and
 * uptime checks stay green while the page is visibly broken.
 *
 * These handlers all do D1 reads, so this is not only about migrations: any
 * transient D1 error on any list, on any page, had the same blast radius.
 * Degrading to "leave the slot alone" (the theme's own fallback markup, or an
 * empty slot the CSS collapses) is always better than serving half a page.
 */
function safeHandler(fn: (el: Element) => Promise<void>) {
  return async (el: Element): Promise<void> => {
    try {
      await fn(el);
    } catch (e) {
      // Deliberately swallowed: the slot keeps whatever the template shipped.
      // Logged so the failure is still visible in Workers observability.
      console.error("injectLists handler failed:", e instanceof Error ? e.message : e);
    }
  };
}

export function injectLists(res: Response, env: Env, page = 1, category?: string): Response {
  // HTMLRewriter is a streaming parser - handlers fire in DOCUMENT ORDER, and
  // the list handler below is async. If the pagination handler read state
  // the list handler computed, it would silently see stale defaults whenever
  // the pagination container appears before the list element in the HTML
  // (order the template happens to use today, not something enforced). So
  // each handler derives its own state independently instead: the repeat
  // loadCollection() call here is a cache hit against the list handler's
  // call (30s module-level cache, see collections.ts), not a second D1
  // query, so this costs nothing while making the slots order-independent.
  return new HTMLRewriter()
    .on("[data-cms-list]", {
      element: safeHandler(async (el) => {
        const name = el.getAttribute("data-cms-list");
        if (!name) return;
        // The sidebar "Categories" widget: real product-category groups + live
        // counts, each linking to the filtered /products page (not per-item
        // cards, so it's handled before the renderCard path).
        if (name === "product-categories") {
          const cats = renderCategoryList(await loadCollection(env, "services"));
          if (cats) el.setInnerContent(cats, { html: true }); // else keep fallback <li>s
          return;
        }
        // Blog sidebar "Categories": real post categories + live counts, each
        // linking to /blog?category=<name> (filters the post grid below).
        if (name === "blog-categories") {
          const posts = await loadBlogPosts(env);
          const counts = new Map<string, number>();
          for (const p of posts) {
            const cat = (p.category || "").trim();
            if (cat) counts.set(cat, (counts.get(cat) ?? 0) + 1);
          }
          const lis = [...counts.entries()]
            .sort((a, b) => b[1] - a[1])
            .map(([cat, n]) => {
              const esc = cat.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
              return `<li><a href="/blog?category=${encodeURIComponent(cat)}">${esc}</a><span>${String(n).padStart(2, "0")}</span></li>`;
            })
            .join("");
          if (lis) el.setInnerContent(lis, { html: true });
          return;
        }
        // Blog sidebar "Recent Posts": compact previews of the 2 newest
        // IG/FB posts (same script-free iframes the admin previews use -
        // Instagram's /embed/, Facebook's post plugin). Empty -> widget
        // collapses via CSS.
        if (name === "social-recent") {
          const posts = (await loadCollection(env, "social_posts"))
            .sort((a, b) => b.id - a.id)
            .slice(0, 2);
          const frames = posts
            .map((p) => {
              const url = socialPostUrl(p.data?.url);
              if (!url) return "";
              const src = url.host.endsWith("instagram.com")
                ? `${url.origin}${url.pathname.replace(/\/?$/, "/")}embed/`
                : `https://www.facebook.com/plugins/post.php?href=${encodeURIComponent(url.href)}&show_text=true&width=320`;
              return `<iframe src="${src}" style="border:1px solid #eceae4;border-radius:8px;width:100%;height:340px;background:#fff;margin-bottom:14px" scrolling="no" loading="lazy"></iframe>`;
            })
            .join("");
          if (frames) el.setInnerContent(frames, { html: true });
          return;
        }
        // Instagram auto-feed. Its own table (instagram_posts) rather than
        // collection_items, so it never reaches the renderCard registry below.
        // "instagram" = plain grid columns, "instagram:carousel" = swiper
        // slides for the homepage "Follow Us" carousel.
        if (name === "instagram" || name === "instagram:carousel") {
          const posts = await loadFeed(env);
          if (!posts.length) return; // empty -> CSS collapses the whole section
          const [open, close] =
            name === "instagram:carousel"
              ? [`<div class="swiper-slide">`, `</div>`]
              : [`<div class="col-lg-4 col-md-6">`, `</div>`];
          const html = posts
            .slice(0, IG_FEED_LIMIT)
            .map((p) => instagramCard(p, open, close))
            .join("");
          if (html) el.setInnerContent(html, { html: true });
          return;
        }
        if (!renderCard[name]) return;
        // "<collection>:carousel"/"<collection>:card" keys render a
        // differently-wrapped variant of the same collection's cards (see
        // cards.ts) - strip the suffix to get the real collection/table
        // name for the DB lookup.
        const collection = name.split(":")[0];
        // Blog cards read their own table (blog_posts), not collection_items.
        let items = collection === "blog" ? await loadBlogPosts(env) : await loadCollection(env, collection);
        if (!items.length) return; // fallback: leave theme demo cards

        // /products?category=<group> filters the catalog grid to one category.
        if (name === "services:catalog" && category) {
          items = filterItemsByGroup(items as Item[], category);
        }
        // /blog?category=<name> filters the post grid (unknown name -> all).
        if (name === "blog" && category) {
          const filtered = (items as BlogPost[]).filter((p) => (p.category || "") === category);
          if (filtered.length) items = filtered;
        }

        // Social feed shows the most RECENT posts (like the sidebar's "Recent
        // Articles"): newest first by id (autoincrement = creation order), so
        // the admin just adds a post and it appears first - no sort fiddling.
        if (name.startsWith("social_posts")) {
          items = [...(items as Item[])].sort((a, b) => b.id - a.id);
        }

        // `items` is `Item[] | BlogPost[]` (from the ternary above); annotate
        // `shown` as the array-of-union so the generic `paginate<T>` call
        // infers T = Item | BlogPost instead of erroring on the union-of-arrays
        // shape (Item[] | BlogPost[] is not directly a T[] for any single T).
        let shown: (Item | BlogPost)[] = items;
        if (PAGINATED_LISTS.has(name)) {
          shown = paginate(shown, page, PAGE_SIZE).slice;
        } else if (LIST_LIMITS[name]) {
          shown = shown.slice(0, LIST_LIMITS[name]);
        }
        el.setInnerContent(shown.map(renderCard[name]).join(""), { html: true });
      }),
    })
    .on("[data-product-filter]", {
      // The "Showing <category> (n) · View all" bar above the /products grid,
      // filled only when a known ?category= filter is active (empty otherwise).
      element: safeHandler(async (el) => {
        if (!category) return;
        el.setInnerContent(renderProductFilterBar(await loadCollection(env, "services"), category), {
          html: true,
        });
      }),
    })
    .on("[data-cms-pagination]", {
      element: safeHandler(async (el) => {
        const name = el.getAttribute("data-cms-pagination");
        if (!name || !PAGINATED_LISTS.has(name)) return;
        const collection = name.split(":")[0];
        let items = await loadCollection(env, collection);
        if (name === "services:catalog" && category) items = filterItemsByGroup(items, category);
        const { page: p, totalPages } = paginate(items, page, PAGE_SIZE);
        const base = LIST_BASE_PATH[name] ?? "/";
        const basePath = category ? `${base}?category=${encodeURIComponent(category)}` : base;
        el.setInnerContent(renderPagination(p, totalPages, basePath), { html: true });
      }),
    })
    .transform(res);
}
