import type { Env } from "../env";
import { loadCollection } from "./collections";
import { renderCard } from "./cards";

export function injectLists(res: Response, env: Env): Response {
  return new HTMLRewriter()
    .on("[data-cms-list]", {
      async element(el) {
        const name = el.getAttribute("data-cms-list");
        if (!name || !renderCard[name]) return;
        const items = await loadCollection(env, name);
        if (!items.length) return; // fallback: leave theme demo cards
        el.setInnerContent(items.map(renderCard[name]).join(""), { html: true });
      },
    })
    .transform(res);
}
