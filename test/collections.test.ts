import { env } from "cloudflare:test";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { loadCollection, loadBlogPosts, _resetCollectionsCache } from "../src/lib/collections";

describe("loadCollection", () => {
  beforeEach(async () => {
    _resetCollectionsCache();
    await env.DB.prepare("DELETE FROM collection_items").run();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns published items for the collection, sorted by sort_order", async () => {
    await env.DB.prepare(
      `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
       ('services','b',2,NULL,'{"title":"B"}','published'),
       ('services','a',1,NULL,'{"title":"A"}','published'),
       ('projects','x',1,NULL,'{"title":"X"}','published')`,
    ).run();
    const items = await loadCollection(env, "services");
    expect(items.map((i) => i.slug)).toEqual(["a", "b"]);
    expect(items[0].data.title).toBe("A");
  });

  it("excludes draft and archived items", async () => {
    await env.DB.prepare(
      `INSERT INTO collection_items (collection,slug,sort_order,data,status) VALUES
       ('services','d',1,'{}','draft'),
       ('services','ar',2,'{}','archived'),
       ('services','p',3,'{}','published')`,
    ).run();
    const items = await loadCollection(env, "services");
    expect(items.map((i) => i.slug)).toEqual(["p"]);
  });

  it("guards against malformed JSON in the data column", async () => {
    await env.DB.prepare(
      "INSERT INTO collection_items (collection,slug,sort_order,data,status) VALUES ('services','bad',1,'not-json','published')",
    ).run();
    const items = await loadCollection(env, "services");
    expect(items[0].data).toEqual({});
  });

  it("caches within the TTL window (second call does not see changed rows)", async () => {
    await env.DB.prepare(
      "INSERT INTO collection_items (collection,slug,sort_order,data,status) VALUES ('services','a',1,'{\"title\":\"A\"}','published')",
    ).run();
    await loadCollection(env, "services");
    await env.DB.prepare("UPDATE collection_items SET data='{\"title\":\"B\"}' WHERE slug='a'").run();
    const items = await loadCollection(env, "services"); // still cached
    expect(items[0].data.title).toBe("A");
  });

  it("re-queries after the TTL expires", async () => {
    await env.DB.prepare(
      "INSERT INTO collection_items (collection,slug,sort_order,data,status) VALUES ('services','a',1,'{\"title\":\"A\"}','published')",
    ).run();
    await loadCollection(env, "services"); // populates cache with 'A'
    await env.DB.prepare("UPDATE collection_items SET data='{\"title\":\"B\"}' WHERE slug='a'").run();

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 31_000); // advance past the 30s TTL

    const items = await loadCollection(env, "services");
    expect(items[0].data.title).toBe("B");
  });
});

describe("loadBlogPosts", () => {
  beforeEach(async () => {
    _resetCollectionsCache();
    await env.DB.prepare("DELETE FROM blog_posts").run();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns only published posts, newest first by published_at", async () => {
    await env.DB.prepare(
      `INSERT INTO blog_posts (slug,title,status,published_at) VALUES
       ('older','Older','published',1000),
       ('newer','Newer','published',2000),
       ('draft-post','Draft','draft',3000)`,
    ).run();

    const posts = await loadBlogPosts(env);
    expect(posts.map((p) => p.slug)).toEqual(["newer", "older"]);
  });

  it("caches within the TTL window (second call does not see changed rows)", async () => {
    await env.DB.prepare(
      "INSERT INTO blog_posts (slug,title,status,published_at) VALUES ('a','A','published',1000)",
    ).run();
    await loadBlogPosts(env);
    await env.DB.prepare("UPDATE blog_posts SET title='B' WHERE slug='a'").run();
    const posts = await loadBlogPosts(env); // still cached
    expect(posts[0].title).toBe("A");
  });

  it("re-queries after the TTL expires", async () => {
    await env.DB.prepare(
      "INSERT INTO blog_posts (slug,title,status,published_at) VALUES ('a','A','published',1000)",
    ).run();
    await loadBlogPosts(env); // populates cache with 'A'
    await env.DB.prepare("UPDATE blog_posts SET title='B' WHERE slug='a'").run();

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 31_000); // advance past the 30s TTL

    const posts = await loadBlogPosts(env);
    expect(posts[0].title).toBe("B");
  });
});
