import type { Hono } from "hono";
import type { Env } from "../env";
import { adminLayout, esc, icon } from "../lib/admin-ui";

// ponytail: standalone media library. Upload -> R2, copy the /media/<key>
// URL into any content/collection image field. Tighter drag-drop-into-field
// integration can come later; this unblocks real image uploads today.

const BROCHURE_KEY = "site/brochure.pdf";

export function registerMedia(app: Hono<{ Bindings: Env }>) {
  // Public: serve an image from R2, through Cloudflare's edge cache.
  //
  // The Cache-Control header alone only helps a RETURNING visitor (their own
  // browser cache). Every first-time request still went Worker -> R2, because
  // a Response built by a Worker is not edge-cached automatically. Putting it
  // in `caches.default` means the second visitor in a given region is served
  // from the edge and never touches R2 at all - faster for them, and it keeps
  // R2 class-B operations off the free-tier allowance. Matters most for the
  // Instagram mirrors, which are large and requested on every homepage view.
  app.get("/media/:key{.+}", async (c) => {
    if (!c.env.MEDIA) return c.text("R2 not configured", 500);
    const key = c.req.param("key");

    const cache = caches.default;
    const cacheKey = new Request(new URL(c.req.url).toString(), { method: "GET" });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;

    // Prefer the converted twin. The client's originals still sit in R2 under
    // their .jpg/.png keys, and D1 content rows still point at those names, so
    // looking in R2 first would keep serving multi-megabyte camera files even
    // though a WebP of the same image ships in the static assets. Static
    // assets are immutable per deploy, and uploads get a timestamped key, so
    // a twin can never shadow a newer upload of a different photo.
    const webpKey = /\.(jpe?g|png)$/i.test(key) ? key.replace(/\.(jpe?g|png)$/i, ".webp") : null;
    if (webpKey) {
      const url = new URL(c.req.url);
      url.pathname = `/media/${webpKey}`;
      url.search = "";
      const twin = await c.env.ASSETS.fetch(new Request(url.toString()));
      if (twin.ok) {
        const out = new Response(twin.body, {
          headers: {
            "content-type": "image/webp",
            "cache-control": "public, max-age=31536000",
          },
        });
        c.executionCtx.waitUntil(cache.put(cacheKey, out.clone()).catch(() => {}));
        return out;
      }
    }

    let obj = await c.env.MEDIA.get(key);
    // Still nothing under the original name? The admin "Optimise images" tool
    // re-saves under the same key, but an older rename could leave only the
    // .webp in R2 - so try that before giving up.
    if (!obj && webpKey) obj = await c.env.MEDIA.get(webpKey);
    if (!obj) return c.notFound();
    const res = new Response(obj.body, {
      headers: {
        "content-type": obj.httpMetadata?.contentType || "application/octet-stream",
        // Deliberately NOT `immutable`: the "Optimise images" tool rewrites an
        // object under its existing key, so the bytes at a URL can change.
        // `immutable` tells browsers never to re-check and would pin the old
        // heavy file for a year. A revalidation is a cheap 304.
        "cache-control": "public, max-age=31536000",
        etag: obj.httpEtag,
      },
    });
    // Cache a clone; the original streams on to the visitor. waitUntil so the
    // write never delays the response, and a cache failure can't fail the
    // request - worst case is a miss next time.
    c.executionCtx.waitUntil(cache.put(cacheKey, res.clone()).catch(() => {}));
    return res;
  });

  // Same rescue for theme images. Static assets are served before the Worker
  // runs, so this only ever fires on a genuine miss - i.e. an old .jpg/.png
  // name that the WebP conversion renamed, stored somewhere we cannot edit.
  app.get("/assets/img/:key{.+}", async (c) => {
    const key = c.req.param("key");
    if (!/\.(jpe?g|png)$/i.test(key)) return c.notFound();
    const url = new URL(c.req.url);
    url.pathname = `/assets/img/${key.replace(/\.(jpe?g|png)$/i, ".webp")}`;
    const asset = await c.env.ASSETS.fetch(new Request(url.toString()));
    return asset.ok ? asset : c.notFound();
  });

  // Public: site brochure PDF (admin-replaceable, fixed key).
  app.get("/download/brochure", async (c) => {
    if (!c.env.MEDIA) return c.text("R2 not configured", 500);
    const obj = await c.env.MEDIA.get(BROCHURE_KEY);
    if (!obj) return c.text("No brochure uploaded yet", 404);
    return new Response(obj.body, {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": 'attachment; filename="brochure.pdf"',
        "cache-control": "no-cache, must-revalidate",
      },
    });
  });

  // Admin (guarded by /admin/* middleware): library + upload.
  app.get("/admin/media", async (c) => {
    if (!c.env.MEDIA)
      return c.html(
        adminLayout("media", "Media", `<div class="card"><p>R2 is not enabled/bound. Enable R2 + set the MEDIA binding.</p></div>`),
      );
    const banner = c.req.query("uploaded")
      ? `<div class="banner">Uploaded.</div>`
      : c.req.query("pdf")
        ? `<div class="banner">PDF updated.</div>`
        : c.req.query("deleted")
          ? `<div class="banner">Deleted.</div>`
          : "";
    const brochure = await c.env.MEDIA.head(BROCHURE_KEY);
    const list = await c.env.MEDIA.list({ limit: 200 });
    const visible = list.objects
      // site/* holds managed files (the brochure PDF) - not images, managed by
      // their own card above, so keep them out of the image grid + its Delete.
      // instagram/* holds auto-mirrored Instagram photos: the client never
      // uploaded them, they'd swamp the (200-item) listing with images that
      // look deletable, and deleting one leaves instagram_posts.image_key
      // pointing at a gone object -> a permanently 404ing <img> on the
      // homepage. Managed entirely from /admin/instagram instead.
      .filter((o) => !o.key.startsWith("site/") && !o.key.startsWith("instagram/"))
      .sort((a, b) => (a.uploaded < b.uploaded ? 1 : -1));
    // Only rasters are worth re-encoding; an SVG or PDF would come back worse.
    const imageKeys = visible.filter((o) => /\.(jpe?g|png|webp)$/i.test(o.key)).map((o) => o.key);
    const cards = visible
      .map((o) => {
        const url = `/media/${o.key}`;
        return `<div class="m"><img src="${esc(url)}" alt="" loading="lazy">
<div class="cap">${esc(o.key)}</div><input readonly value="${esc(url)}" onclick="this.select()">
<form class="inline" method="post" action="/admin/media/delete" onsubmit="return confirm('Remove this photo? Any place it is used will show the original theme photo instead. You can re-upload anytime.')">
<input type="hidden" name="key" value="${esc(o.key)}">
<button class="btn btn-danger btn-sm" type="submit">Delete</button>
</form></div>`;
      })
      .join("");
    const body = `${banner}
<div class="card">
  <h2>${icon("content")}<span>Website Brochure (PDF)</span></h2>
  <p class="desc">This is the PDF visitors get from the <b>Download Brochure</b> button in the site header.
  ${brochure ? `Current: <a href="/download/brochure" target="_blank">view the uploaded PDF</a>.` : "No PDF uploaded yet — the header button will show an error until one is uploaded."}</p>
  <form method="post" action="/admin/media/brochure" enctype="multipart/form-data">
    <div class="form-group"><input type="file" name="file" accept="application/pdf" required></div>
    <button class="btn btn-primary" type="submit">${brochure ? "Replace PDF" : "Upload PDF"}</button>
    <p class="hint">Pick a new PDF and click ${brochure ? "Replace" : "Upload"} — the website button updates instantly.</p>
  </form>
</div>
<div class="card">
  <h2>${icon("media")}<span>Images</span></h2>
  <form method="post" action="/admin/media" enctype="multipart/form-data" data-optimize-on-submit>
    <div class="form-group"><input type="file" name="file" accept="image/*" required></div>
    <button class="btn btn-primary" type="submit">Upload image</button>
    <p class="hint">Upload an image, then click its URL to copy it and paste into any image field in Content/Collections.</p>
  </form>
</div>
<div class="card">
  <h2>${icon("media")}<span>Make images load faster</span></h2>
  <p class="desc">Photos taken on a phone or camera are far bigger than a web page needs, which is what makes a page slow to appear.
  This re-saves the ${imageKeys.length} picture${imageKeys.length === 1 ? "" : "s"} below in a smaller format. They look the same on screen and every page that uses them keeps working — nothing to re-link.
  Anything uploaded from now on is shrunk automatically, so this is a one-time tidy-up.</p>
  <button class="btn btn-primary" id="sn-optimize-all" type="button"
    data-keys="${esc(JSON.stringify(imageKeys))}"${imageKeys.length ? "" : " disabled"}>Optimise images</button>
  <p class="hint" id="sn-optimize-log"></p>
</div>
<div class="media-grid">${cards || `<p class="empty">No images yet.</p>`}</div>`;
    return c.html(adminLayout("media", "Media", body));
  });

  app.post("/admin/media", async (c) => {
    // ?json=1 -> the inline editor's image-replace flow (edit-mode.js): it
    // wants the uploaded URL back to set as img.src, not a redirect to the
    // media-library page. Plain form posts (media-library upload form) keep
    // the existing redirect.
    const wantsJson = c.req.query("json") === "1";
    if (!c.env.MEDIA)
      return wantsJson ? c.json({ ok: false, error: "R2 not configured" }, 500) : c.text("R2 not configured", 500);
    const body = await c.req.parseBody();
    const file = body["file"];
    if (!(file instanceof File) || file.size === 0)
      return wantsJson ? c.json({ ok: false, error: "No file" }, 400) : c.text("No file", 400);
    // sanitize name; prefix with time so re-uploads don't clobber
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-80);
    const key = `${Date.now()}-${safe}`;
    await c.env.MEDIA.put(key, await file.arrayBuffer(), {
      httpMetadata: { contentType: file.type || "application/octet-stream" },
    });
    if (wantsJson) return c.json({ ok: true, url: `/media/${key}` }, 200);
    return c.redirect("/admin/media?uploaded=1", 302);
  });

  app.post("/admin/media/brochure", async (c) => {
    if (!c.env.MEDIA) return c.text("R2 not configured", 500);
    const body = await c.req.parseBody();
    const file = body["file"];
    if (!(file instanceof File) || file.size === 0) return c.text("No file", 400);
    if (file.type !== "application/pdf") return c.text("File must be a PDF", 400);
    await c.env.MEDIA.put(BROCHURE_KEY, await file.arrayBuffer(), {
      httpMetadata: { contentType: "application/pdf" },
    });
    return c.redirect("/admin/media?pdf=1", 302);
  });

  // Re-save an existing image under the SAME key, from bytes the browser has
  // already shrunk. Same key = nothing that references it needs rewriting.
  app.post("/admin/media/reoptimize", async (c) => {
    if (!c.env.MEDIA) return c.json({ ok: false, error: "R2 not configured" }, 500);
    const body = await c.req.parseBody();
    const key = typeof body["key"] === "string" ? body["key"] : "";
    const file = body["file"];
    // Never let this tool reach the brochure or the Instagram mirrors, and
    // never let a key traverse out of the bucket's namespace.
    if (!key || key === BROCHURE_KEY || key.includes("..") || key.startsWith("site/") || key.startsWith("instagram/")) {
      return c.json({ ok: false, error: "Invalid key" }, 400);
    }
    if (!(file instanceof File) || file.size === 0) return c.json({ ok: false, error: "No file" }, 400);
    const existing = await c.env.MEDIA.head(key);
    if (!existing) return c.json({ ok: false, error: "Unknown key" }, 404);
    // Refuse to make anything bigger - a re-encode that lost is not an upgrade.
    if (file.size >= existing.size) return c.json({ ok: false, error: "Not smaller" }, 400);
    await c.env.MEDIA.put(key, await file.arrayBuffer(), {
      httpMetadata: { contentType: file.type || "image/webp" },
    });
    // The old bytes are sitting in the edge cache under this exact URL, so
    // drop that entry or the site keeps serving the heavy version.
    const url = new URL(c.req.url);
    url.pathname = `/media/${key}`;
    url.search = "";
    await caches.default.delete(new Request(url.toString(), { method: "GET" })).catch(() => {});
    return c.json({ ok: true, size: file.size });
  });

  app.post("/admin/media/delete", async (c) => {
    if (!c.env.MEDIA) return c.text("R2 not configured", 500);
    const body = await c.req.parseBody();
    const key = typeof body["key"] === "string" ? body["key"] : "";
    if (!key || key === BROCHURE_KEY || key.includes("..")) return c.text("Invalid key", 400);
    await c.env.MEDIA.delete(key);
    // Defence in depth: an Instagram mirror is no longer listed here, but if
    // one is ever deleted by some other path, clear the pointer so the sync
    // re-mirrors it instead of leaving a dead <img> on the homepage forever.
    if (key.startsWith("instagram/")) {
      await c.env.DB.prepare(
        "UPDATE instagram_posts SET image_key=NULL, mirror_attempts=0 WHERE image_key=?",
      )
        .bind(key)
        .run();
    }
    return c.redirect("/admin/media?deleted=1", 302);
  });
}
