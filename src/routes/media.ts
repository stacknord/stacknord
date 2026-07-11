import type { Hono } from "hono";
import type { Env } from "../env";

// ponytail: standalone media library. Upload -> R2, copy the /media/<key>
// URL into any content/collection image field. Tighter drag-drop-into-field
// integration can come later; this unblocks real image uploads today.

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

function shell(body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Media - StackNord Admin</title>
<style>*{box-sizing:border-box}body{font-family:system-ui,-apple-system,sans-serif;background:#0f172a;color:#e2e8f0;margin:0}
nav{background:#1e293b;padding:12px 20px;display:flex;gap:16px;flex-wrap:wrap;align-items:center}
nav a{color:#93c5fd;text-decoration:none;font-size:14px}nav a:hover{text-decoration:underline}
main{max-width:960px;margin:0 auto;padding:24px 20px}h1{font-size:20px}
.up{background:#1e293b;padding:16px;border-radius:8px;margin:16px 0}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:14px}
.card{background:#1e293b;border-radius:8px;padding:8px;font-size:12px;word-break:break-all}
.card img{width:100%;height:100px;object-fit:cover;border-radius:4px;background:#334155}
.card input{width:100%;margin-top:6px;background:#0f172a;color:#93c5fd;border:1px solid #334155;border-radius:4px;padding:4px;font-size:11px}
button,input[type=file]{font-size:14px}button{background:#2563eb;color:#fff;border:0;border-radius:6px;padding:8px 14px;cursor:pointer}
.banner{background:#065f46;padding:8px 12px;border-radius:6px;margin-bottom:12px}</style></head>
<body><nav><b style="color:#fff">StackNord Admin</b>
<a href="/admin">Dashboard</a><a href="/admin/content">Content</a><a href="/admin/collections">Collections</a>
<a href="/admin/blog">Blog</a><a href="/admin/media">Media</a><a href="/admin/leads">Leads</a>
<form method="post" action="/admin/logout" style="margin-left:auto"><button>Logout</button></form></nav>
<main>${body}</main></body></html>`;
}

export function registerMedia(app: Hono<{ Bindings: Env }>) {
  // Public: serve an image from R2.
  app.get("/media/:key{.+}", async (c) => {
    if (!c.env.MEDIA) return c.text("R2 not configured", 500);
    const key = c.req.param("key");
    const obj = await c.env.MEDIA.get(key);
    if (!obj) return c.notFound();
    return new Response(obj.body, {
      headers: {
        "content-type": obj.httpMetadata?.contentType || "application/octet-stream",
        "cache-control": "public, max-age=31536000, immutable",
        etag: obj.httpEtag,
      },
    });
  });

  // Admin (guarded by /admin/* middleware): library + upload.
  app.get("/admin/media", async (c) => {
    if (!c.env.MEDIA)
      return c.html(shell(`<h1>Media</h1><p>R2 is not enabled/bound. Enable R2 + set the MEDIA binding.</p>`));
    const uploaded = c.req.query("uploaded") ? `<div class="banner">Uploaded.</div>` : "";
    const list = await c.env.MEDIA.list({ limit: 200 });
    const cards = list.objects
      .sort((a, b) => (a.uploaded < b.uploaded ? 1 : -1))
      .map((o) => {
        const url = `/media/${o.key}`;
        return `<div class="card"><img src="${esc(url)}" alt="" loading="lazy">
<div>${esc(o.key)}</div><input readonly value="${esc(url)}" onclick="this.select()"></div>`;
      })
      .join("");
    return c.html(
      shell(`<h1>Media</h1>${uploaded}
<form class="up" method="post" action="/admin/media" enctype="multipart/form-data">
<input type="file" name="file" accept="image/*" required> <button>Upload</button>
<p style="font-size:12px;color:#94a3b8;margin:8px 0 0">Upload an image, then click its URL to copy it and paste into any image field in Content/Collections.</p></form>
<div class="grid">${cards || "<p>No images yet.</p>"}</div>`),
    );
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
}
