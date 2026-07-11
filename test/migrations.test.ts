import { env } from "cloudflare:test";
import { describe, it, expect } from "vitest";

const TABLES = [
  "content", "blog_posts", "collection_items",
  "submissions", "blog_comments", "subscribers", "admin",
];

describe("schema", () => {
  it("creates all 7 CMS tables", async () => {
    const { results } = await env.DB
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all<{ name: string }>();
    const names = results.map((r) => r.name);
    for (const t of TABLES) expect(names).toContain(t);
  });

  it("enforces unique blog slug", async () => {
    await env.DB.prepare("INSERT INTO blog_posts (slug, title) VALUES ('x','A')").run();
    await expect(
      env.DB.prepare("INSERT INTO blog_posts (slug, title) VALUES ('x','B')").run()
    ).rejects.toThrow();
  });
});
