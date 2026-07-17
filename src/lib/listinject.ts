import type { Env } from "../env";
import { loadCollection, loadBlogPosts } from "./collections";
import type { Item, BlogPost } from "./collections";
import { renderCard } from "./cards";

export const PAGE_SIZE = 9;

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
  const href = (n: number) => (n === 1 ? basePath : `${basePath}?page=${n}`);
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

export function injectLists(res: Response, env: Env, page = 1): Response {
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
      async element(el) {
        const name = el.getAttribute("data-cms-list");
        if (!name || !renderCard[name]) return;
        // "<collection>:carousel"/"<collection>:card" keys render a
        // differently-wrapped variant of the same collection's cards (see
        // cards.ts) - strip the suffix to get the real collection/table
        // name for the DB lookup.
        const collection = name.split(":")[0];
        // Blog cards read their own table (blog_posts), not collection_items.
        const items = collection === "blog" ? await loadBlogPosts(env) : await loadCollection(env, collection);
        if (!items.length) return; // fallback: leave theme demo cards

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
      },
    })
    .on("[data-cms-pagination]", {
      async element(el) {
        const name = el.getAttribute("data-cms-pagination");
        if (!name || !PAGINATED_LISTS.has(name)) return;
        const collection = name.split(":")[0];
        const items = await loadCollection(env, collection);
        const { page: p, totalPages } = paginate(items, page, PAGE_SIZE);
        el.setInnerContent(renderPagination(p, totalPages, LIST_BASE_PATH[name] ?? "/"), { html: true });
      },
    })
    .transform(res);
}
