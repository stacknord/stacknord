import { env } from "cloudflare:test";
import { describe, it, expect, beforeEach } from "vitest";
import { loadContent, _resetContentCache } from "../src/lib/content";

describe("loadContent", () => {
  beforeEach(async () => {
    _resetContentCache();
    await env.DB.prepare("DELETE FROM content").run();
  });

  it("returns only rows with a value, keyed by key", async () => {
    await env.DB.prepare("INSERT INTO content (key,value,type,page) VALUES ('a','A','text','home'),('b',NULL,'text','home')").run();
    const map = await loadContent(env);
    expect(map.get("a")?.value).toBe("A");
    expect(map.has("b")).toBe(false);
  });

  it("caches within the TTL window (second call does not re-query changed rows)", async () => {
    await env.DB.prepare("INSERT INTO content (key,value,type,page) VALUES ('a','A','text','home')").run();
    await loadContent(env);
    await env.DB.prepare("UPDATE content SET value='B' WHERE key='a'").run();
    const map = await loadContent(env); // still cached
    expect(map.get("a")?.value).toBe("A");
  });
});
