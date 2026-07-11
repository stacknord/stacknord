import type { Env } from "../env";
import { loadCollection, loadBlogPosts } from "./collections";
import { renderCard } from "./cards";

export function injectLists(res: Response, env: Env): Response {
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
        el.setInnerContent(items.map(renderCard[name]).join(""), { html: true });
      },
    })
    .transform(res);
}
