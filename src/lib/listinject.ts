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
        ? `<li><span class="active" aria-current="page">${n}</span></li>`
        : `<li><a href="${href(n)}">${n}</a></li>`,
    );
  }
  if (page < totalPages) items.push(`<li><a href="${href(page + 1)}" aria-label="Next page"><i class="fa-regular fa-arrow-right"></i></a></li>`);
  return `<ul class="pagination-wrap">${items.join("")}</ul>`;
}

export function injectLists(res: Response, env: Env, page = 1): Response {
  // Both handlers need the same page-slice maths; remember what the list
  // handler computed so the pagination handler agrees with it.
  let lastTotalPages = 1;
  let lastPage = 1;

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
          const r = paginate(shown, page, PAGE_SIZE);
          shown = r.slice;
          lastTotalPages = r.totalPages;
          lastPage = r.page;
        }
        el.setInnerContent(shown.map(renderCard[name]).join(""), { html: true });
      },
    })
    .on("[data-cms-pagination]", {
      element(el) {
        const name = el.getAttribute("data-cms-pagination");
        if (!name || !PAGINATED_LISTS.has(name)) return;
        el.setInnerContent(renderPagination(lastPage, lastTotalPages, LIST_BASE_PATH[name] ?? "/"), { html: true });
      },
    })
    .transform(res);
}
