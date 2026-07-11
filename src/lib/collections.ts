import type { Env } from "../env";

export type Item = {
  id: number;
  collection: string;
  slug: string | null;
  sort_order: number;
  image: string | null;
  data: Record<string, any>;
  status: string;
};

type Row = {
  id: number;
  collection: string;
  slug: string | null;
  sort_order: number;
  image: string | null;
  data: string;
  status: string;
};

const TTL_MS = 30_000;
let cache: Map<string, { at: number; items: Item[] }> | null = null;

/** Test-only: clear the module cache between tests. */
export function _resetCollectionsCache() {
  cache = null;
}

export async function loadCollection(env: Env, name: string): Promise<Item[]> {
  const now = Date.now();
  if (!cache) cache = new Map();
  const entry = cache.get(name);
  if (entry && now - entry.at < TTL_MS) return entry.items;

  const { results } = await env.DB.prepare(
    "SELECT id,collection,slug,sort_order,image,data,status FROM collection_items WHERE collection=? AND status='published' ORDER BY sort_order",
  )
    .bind(name)
    .all<Row>();

  const items: Item[] = results.map((r) => {
    let data: Record<string, any> = {};
    try {
      const parsed = JSON.parse(r.data);
      if (parsed && typeof parsed === "object") data = parsed;
    } catch {
      data = {};
    }
    return {
      id: r.id,
      collection: r.collection,
      slug: r.slug,
      sort_order: r.sort_order,
      image: r.image,
      data,
      status: r.status,
    };
  });

  cache.set(name, { at: now, items });
  return items;
}

/** HTML-escape text for safe interpolation into card markup. */
export function esc(s: string): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) => {
    switch (c) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return c;
    }
  });
}
