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
  blogCache = null;
}

function rowToItem(r: Row): Item {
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

  const items: Item[] = results.map(rowToItem);

  cache.set(name, { at: now, items });
  return items;
}

/**
 * Single published item by (collection, slug), for the /services/:slug,
 * /projects/:slug, /team/:slug detail routes. Draft/archived/unknown slug ->
 * null (404). Not cached (unlike loadCollection) - same call as
 * loadBlogPostBySlug: per-detail-page traffic is low, and a stale 30s cache
 * would delay a just-unpublished item's 404.
 */
export async function loadCollectionItemBySlug(env: Env, collection: string, slug: string): Promise<Item | null> {
  const row = await env.DB.prepare(
    "SELECT id,collection,slug,sort_order,image,data,status FROM collection_items WHERE collection=? AND slug=? AND status='published'",
  )
    .bind(collection, slug)
    .first<Row>();
  return row ? rowToItem(row) : null;
}

export type BlogPost = {
  id: number;
  slug: string;
  title: string;
  excerpt: string | null;
  body: string | null;
  image: string | null;
  author: string | null;
  category: string | null;
  date_label: string | null;
  tags: string | null;
  status: string;
  published_at: number | null;
};

let blogCache: { at: number; items: BlogPost[] } | null = null;

/** Blog cards read their own table (blog_posts), not collection_items. */
export async function loadBlogPosts(env: Env): Promise<BlogPost[]> {
  const now = Date.now();
  if (blogCache && now - blogCache.at < TTL_MS) return blogCache.items;

  const { results } = await env.DB.prepare(
    "SELECT id,slug,title,excerpt,body,image,author,category,date_label,tags,status,published_at FROM blog_posts WHERE status='published' ORDER BY published_at DESC",
  ).all<BlogPost>();

  blogCache = { at: now, items: results };
  return results;
}

/** Single published post by slug, for the /blog/:slug detail route. Drafts/archived → null (404). */
export async function loadBlogPostBySlug(env: Env, slug: string): Promise<BlogPost | null> {
  const row = await env.DB.prepare(
    "SELECT id,slug,title,excerpt,body,image,author,category,date_label,tags,status,published_at FROM blog_posts WHERE slug=? AND status='published'",
  )
    .bind(slug)
    .first<BlogPost>();
  return row ?? null;
}

export type AdjacentPosts = { prev: BlogPost | null; next: BlogPost | null };

/**
 * Adjacent published posts by published_at, matching blog list order (newest
 * first): prev = next-newer post (up the list), next = next-older post (down
 * the list). Either side is null at the boundary (newest/oldest post).
 */
export async function loadAdjacentPosts(env: Env, publishedAt: number | null): Promise<AdjacentPosts> {
  if (publishedAt == null) return { prev: null, next: null };
  const cols = "id,slug,title,excerpt,body,image,author,category,date_label,tags,status,published_at";
  const [prevRow, nextRow] = await Promise.all([
    env.DB.prepare(
      `SELECT ${cols} FROM blog_posts WHERE status='published' AND published_at > ? ORDER BY published_at ASC LIMIT 1`,
    )
      .bind(publishedAt)
      .first<BlogPost>(),
    env.DB.prepare(
      `SELECT ${cols} FROM blog_posts WHERE status='published' AND published_at < ? ORDER BY published_at DESC LIMIT 1`,
    )
      .bind(publishedAt)
      .first<BlogPost>(),
  ]);
  return { prev: prevRow ?? null, next: nextRow ?? null };
}

export type BlogComment = {
  id: number;
  post_id: number;
  parent_id: number | null;
  name: string | null;
  email: string | null;
  comment: string | null;
  status: string;
  created_at: number | null;
};

/** Approved comments for a post, oldest first. No caching - per-post detail traffic is low. */
export async function loadApprovedComments(env: Env, postId: number): Promise<BlogComment[]> {
  const { results } = await env.DB.prepare(
    "SELECT id,post_id,parent_id,name,email,comment,status,created_at FROM blog_comments WHERE post_id=? AND status='approved' ORDER BY created_at",
  )
    .bind(postId)
    .all<BlogComment>();
  return results;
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
