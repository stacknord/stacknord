import { env } from "cloudflare:test";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  getAuth,
  saveToken,
  clearAuth,
  upsertPosts,
  loadFeed,
  loadAllPosts,
  postImageUrl,
  mirrorImages,
  refreshToken,
  syncNow,
  _resetInstagramCache,
  type IgPost,
} from "../src/lib/instagram";
import { instagramCard, captionPreview, safePermalink } from "../src/lib/cards";

const post = (over: Partial<IgPost> = {}): IgPost => ({
  id: "1",
  media_type: "IMAGE",
  media_url: "https://scontent.cdninstagram.com/x.jpg",
  thumbnail_url: null,
  permalink: "https://www.instagram.com/p/ABC/",
  caption: "Hello",
  timestamp: "2026-08-01T10:00:00+0000",
  image_key: null,
  hidden: 0,
  ...over,
});

/** A node as Instagram's /me/media returns it. */
const node = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  media_type: "IMAGE",
  media_url: `https://cdn.example/${id}.jpg`,
  permalink: `https://www.instagram.com/p/${id}/`,
  caption: `caption ${id}`,
  timestamp: "2026-08-01T10:00:00+0000",
  ...over,
});

beforeEach(async () => {
  _resetInstagramCache();
  await env.DB.prepare("DELETE FROM instagram_posts").run();
  await env.DB.prepare("DELETE FROM instagram_auth").run();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("auth storage", () => {
  it("saves and reads back a token, then clears it", async () => {
    await saveToken(env, "tok-1", 60 * 86400, { ig_user_id: "77", username: "stacknord" });
    const auth = await getAuth(env);
    expect(auth?.access_token).toBe("tok-1");
    expect(auth?.username).toBe("stacknord");
    expect(Date.parse(auth!.token_expires_at!)).toBeGreaterThan(Date.now());
    await clearAuth(env);
    expect(await getAuth(env)).toBeNull();
  });

  it("replaces the token on reconnect instead of creating a second row", async () => {
    await saveToken(env, "tok-1", 3600, { ig_user_id: "77", username: "a" });
    await saveToken(env, "tok-2", 3600, { ig_user_id: "77", username: "b" });
    const { results } = await env.DB.prepare("SELECT access_token FROM instagram_auth").all();
    expect(results).toHaveLength(1);
    expect((results[0] as any).access_token).toBe("tok-2");
  });
});

describe("upsertPosts", () => {
  it("inserts valid nodes and skips ones missing id/permalink/timestamp", async () => {
    const n = await upsertPosts(env, [
      node("a"),
      { ...node("b"), permalink: undefined },
      { ...node("c"), id: undefined },
      { ...node("d"), timestamp: undefined },
    ]);
    expect(n).toBe(1);
    expect((await loadAllPosts(env)).map((p) => p.id)).toEqual(["a"]);
  });

  it("updates caption on re-sync but does NOT resurrect a hidden post", async () => {
    await upsertPosts(env, [node("a")]);
    await env.DB.prepare("UPDATE instagram_posts SET hidden=1 WHERE id='a'").run();
    await upsertPosts(env, [node("a", { caption: "edited" })]);
    const rows = await loadAllPosts(env);
    expect(rows[0].caption).toBe("edited");
    // The whole point: an admin's hide survives every future sync.
    expect(rows[0].hidden).toBe(1);
  });

  it("does not clear an already-mirrored image_key on re-sync", async () => {
    await upsertPosts(env, [node("a")]);
    await env.DB.prepare("UPDATE instagram_posts SET image_key='instagram/a' WHERE id='a'").run();
    await upsertPosts(env, [node("a", { caption: "again" })]);
    expect((await loadAllPosts(env))[0].image_key).toBe("instagram/a");
  });
});

describe("loadFeed", () => {
  it("returns visible posts newest-first and excludes hidden ones", async () => {
    await upsertPosts(env, [
      node("old", { timestamp: "2026-01-01T00:00:00+0000" }),
      node("new", { timestamp: "2026-08-01T00:00:00+0000" }),
      node("gone", { timestamp: "2026-07-01T00:00:00+0000" }),
    ]);
    await env.DB.prepare("UPDATE instagram_posts SET hidden=1 WHERE id='gone'").run();
    _resetInstagramCache();
    expect((await loadFeed(env)).map((p) => p.id)).toEqual(["new", "old"]);
  });
});

describe("postImageUrl", () => {
  it("prefers our R2 mirror once it exists", () => {
    expect(postImageUrl(post({ image_key: "instagram/1" }))).toBe("/media/instagram/1");
  });

  it("falls back to the expiring CDN url before the mirror lands", () => {
    expect(postImageUrl(post())).toBe("https://scontent.cdninstagram.com/x.jpg");
  });

  it("uses thumbnail_url for videos (media_url is the mp4)", () => {
    expect(postImageUrl(post({ media_type: "VIDEO", thumbnail_url: "https://cdn/t.jpg" }))).toBe(
      "https://cdn/t.jpg",
    );
  });
});

describe("captionPreview", () => {
  it("keeps short captions whole", () => {
    expect(captionPreview("Short one")).toBe("Short one");
  });

  it("collapses whitespace and truncates on a word boundary", () => {
    const long = `${"word ".repeat(50)}end`;
    const out = captionPreview(long, 60);
    expect(out.length).toBeLessThanOrEqual(61);
    expect(out.endsWith("…")).toBe(true);
    expect(out).not.toContain("  ");
  });

  it("treats a null caption as empty", () => {
    expect(captionPreview(null)).toBe("");
  });
});

describe("instagramCard", () => {
  it("escapes caption text - a hostile caption can never become markup", () => {
    const html = instagramCard(post({ caption: `<img src=x onerror=alert(1)>` }), "<div>", "</div>");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img");
  });

  it("renders a play overlay for videos only", () => {
    expect(instagramCard(post({ media_type: "VIDEO", thumbnail_url: "/t.jpg" }), "", "")).toContain("ig-post-play");
    expect(instagramCard(post(), "", "")).not.toContain("ig-post-play");
  });

  it("renders nothing when there is no usable image", () => {
    expect(instagramCard(post({ media_url: null, thumbnail_url: null }), "<div>", "</div>")).toBe("");
  });

  it("links out to the permalink in a safe new tab", () => {
    const html = instagramCard(post(), "", "");
    expect(html).toContain(`href="https://www.instagram.com/p/ABC/"`);
    expect(html).toContain(`rel="noopener noreferrer"`);
  });
});

describe("syncNow", () => {
  it("reports a clear error when Instagram is not connected", async () => {
    const r = await syncNow(env);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/not connected/i);
  });

  it("stores fetched posts and records last_sync_at", async () => {
    await saveToken(env, "tok", 3600, { ig_user_id: "77", username: "stacknord" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ data: [node("a"), node("b")] }), { status: 200 })),
    );
    const r = await syncNow(env);
    expect(r.ok).toBe(true);
    expect(r.fetched).toBe(2);
    expect((await getAuth(env))?.last_sync_at).toBeTruthy();
  });

  it("writes Meta's error message to last_error instead of throwing", async () => {
    await saveToken(env, "bad", 3600, { ig_user_id: "77", username: "stacknord" });
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: { message: "Error validating access token" } }), { status: 400 }),
      ),
    );
    const r = await syncNow(env);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/validating access token/i);
    expect((await getAuth(env))?.last_error).toMatch(/validating access token/i);
  });
});

describe("refreshToken", () => {
  it("does nothing while the token is comfortably fresh", async () => {
    await saveToken(env, "tok", 60 * 86400, { ig_user_id: "77", username: "s" });
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    expect(await refreshToken(env)).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });

  it("rolls the token forward once it is near expiry", async () => {
    // 3 days left -> inside the 10-day refresh window.
    await saveToken(env, "old", 3 * 86400, { ig_user_id: "77", username: "s" });
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ access_token: "fresh", expires_in: 60 * 86400 }), { status: 200 }),
      ),
    );
    expect(await refreshToken(env)).toBe(true);
    const auth = await getAuth(env);
    expect(auth?.access_token).toBe("fresh");
    // New expiry is ~60 days out, not the old 3.
    expect(Date.parse(auth!.token_expires_at!) - Date.now()).toBeGreaterThan(50 * 86_400_000);
  });
});

// --- pre-push review fixes -------------------------------------------------

describe("upsert write-volume guard", () => {
  it("does not rewrite an unchanged, already-mirrored row", async () => {
    await upsertPosts(env, [node("a")]);
    await env.DB.prepare("UPDATE instagram_posts SET image_key='instagram/a' WHERE id='a'").run();
    const before = (
      await env.DB.prepare("SELECT synced_at FROM instagram_posts WHERE id='a'").first<{ synced_at: string }>()
    )!.synced_at;

    // Meta re-signs media_url on every fetch, so a "changed url" must NOT by
    // itself count as a change - otherwise every 5-minute run rewrites the row.
    await new Promise((r) => setTimeout(r, 1100));
    await upsertPosts(env, [node("a", { media_url: "https://cdn.example/a.jpg?sig=NEW" })]);

    const after = (
      await env.DB.prepare("SELECT synced_at FROM instagram_posts WHERE id='a'").first<{ synced_at: string }>()
    )!.synced_at;
    expect(after).toBe(before);
  });

  it("still writes when the caption actually changed", async () => {
    await upsertPosts(env, [node("a")]);
    await env.DB.prepare("UPDATE instagram_posts SET image_key='instagram/a' WHERE id='a'").run();
    await upsertPosts(env, [node("a", { caption: "client edited this" })]);
    expect((await loadAllPosts(env))[0].caption).toBe("client edited this");
  });

  it("keeps refreshing media_url while the post is not yet mirrored", async () => {
    await upsertPosts(env, [node("a")]);
    await upsertPosts(env, [node("a", { media_url: "https://cdn.example/a.jpg?sig=FRESH" })]);
    expect((await loadAllPosts(env))[0].media_url).toContain("sig=FRESH");
  });
});

describe("mirrorImages attempt cap", () => {
  it("counts a failure and stops retrying a permanently broken post", async () => {
    await upsertPosts(env, [node("bad")]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 404 })));

    for (let i = 0; i < 5; i++) await mirrorImages(env, 6);
    const row = await env.DB.prepare(
      "SELECT mirror_attempts,image_key FROM instagram_posts WHERE id='bad'",
    ).first<{ mirror_attempts: number; image_key: string | null }>();
    expect(row!.mirror_attempts).toBe(5);
    expect(row!.image_key).toBeNull();

    // At the cap it drops out of the queue entirely - no more API calls burned.
    const spy = vi.fn(async () => new Response("nope", { status: 404 }));
    vi.stubGlobal("fetch", spy);
    await mirrorImages(env, 6);
    expect(spy).not.toHaveBeenCalled();
  });

  it("a broken newest post does not starve older posts of mirroring", async () => {
    // Head-of-line blocking: without the cap, "bad" (newest) would occupy a
    // slot on every single run and "good" would never be mirrored.
    await upsertPosts(env, [
      node("bad", { timestamp: "2026-08-02T00:00:00+0000" }),
      node("good", { timestamp: "2026-08-01T00:00:00+0000" }),
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: any) =>
        String(input).includes("bad")
          ? new Response("nope", { status: 500 })
          : new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } }),
      ),
    );
    await mirrorImages(env, 6);
    const rows = await loadAllPosts(env);
    expect(rows.find((r) => r.id === "good")!.image_key).toBe("instagram/good");
  });

  it("refuses to store a non-image response (expired-link error page)", async () => {
    await upsertPosts(env, [node("a")]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>gone</html>", { headers: { "content-type": "text/html" } })),
    );
    expect(await mirrorImages(env, 6)).toBe(0);
    expect((await loadAllPosts(env))[0].image_key).toBeNull();
  });

  it("mirrorLimit 0 does no work at all (the connect path)", async () => {
    await upsertPosts(env, [node("a")]);
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    expect(await mirrorImages(env, 0)).toBe(0);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("captionPreview emoji safety", () => {
  it("never cuts a surrogate pair in half", () => {
    // No spaces -> forces the hard cut path, where a naive .slice() would
    // split the pair and emit a lone surrogate.
    const emoji = "🚜".repeat(40);
    const out = captionPreview(emoji, 10);
    expect(out).toBe(`${"🚜".repeat(10)}…`);
    expect(/[\uD800-\uDFFF]/.test(out.replace(/[\u{10000}-\u{10FFFF}]/gu, ""))).toBe(false);
  });
});

describe("safePermalink", () => {
  it("passes https through and neutralises anything else", () => {
    expect(safePermalink("https://www.instagram.com/p/A/")).toBe("https://www.instagram.com/p/A/");
    expect(safePermalink("javascript:alert(1)")).toBe("#");
    expect(safePermalink("http://www.instagram.com/p/A/")).toBe("#");
    expect(safePermalink("  data:text/html,x  ")).toBe("#");
  });

  it("a hostile permalink cannot reach the rendered href", () => {
    const html = instagramCard(post({ permalink: "javascript:alert(1)" }), "", "");
    expect(html).not.toContain("javascript:");
    expect(html).toContain('href="#"');
  });
});
