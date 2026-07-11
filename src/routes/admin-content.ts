// Admin content editor (Phase 5): one page listing every `content` row,
// grouped by `page`, editable in a single form.
//
// PONYTAIL: no diffing (every posted field is blindly UPDATEd, changed or
// not), no R2/upload (image/url fields are a plain URL text input), no
// purge on save (the public site reads through content.ts's own 30s TTL
// cache, so an edit here shows up within ~30s on its own).
//
// Auth: /admin/* is already guarded by the session middleware registered in
// admin.ts, so these routes add no auth of their own.
import type { Hono } from "hono";
import type { Env } from "../env";
import { esc } from "../lib/collections";

type ContentRow = { key: string; value: string | null; type: string; page: string };

function shell(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; }
  nav { display: flex; justify-content: space-between; align-items: center; padding: 1rem 2rem;
        border-bottom: 1px solid #1e293b; }
  nav .links a { color: #94a3b8; text-decoration: none; margin-right: 1.25rem; font-size: .9rem; }
  nav .links a:hover { color: #e2e8f0; }
  nav .links a.active { color: #e2e8f0; font-weight: 600; }
  main { padding: 2rem; max-width: 900px; margin: 0 auto; }
  h1 { font-size: 1.25rem; }
  section { margin-bottom: 2rem; }
  section h2 { font-size: 1rem; color: #94a3b8; text-transform: uppercase; letter-spacing: .04em;
               border-bottom: 1px solid #1e293b; padding-bottom: .5rem; }
  .row { margin-bottom: 1.25rem; }
  .row label { display: block; font-size: .85rem; color: #94a3b8; margin-bottom: .35rem; font-family: monospace; }
  .row textarea, .row input { width: 100%; padding: .6rem .75rem; border-radius: 6px; border: 1px solid #334155;
          background: #1e293b; color: #e2e8f0; font-size: .9rem; font-family: inherit; }
  .row textarea { min-height: 4.5rem; resize: vertical; }
  .hint { color: #64748b; font-size: .75rem; margin-top: .25rem; }
  .banner { background: #14532d; color: #bbf7d0; padding: .75rem 1rem; border-radius: 6px; margin-bottom: 1.5rem; }
  .save-bar { position: sticky; bottom: 0; background: #0f172a; padding: 1rem 0; border-top: 1px solid #1e293b; }
  button { padding: .6rem 1.25rem; border: none; border-radius: 6px; background: #2563eb; color: #fff;
           font-size: .9rem; cursor: pointer; }
  button:hover { background: #1d4ed8; }
  .logout-btn { background: #334155; padding: .4rem .9rem; }
  .logout-btn:hover { background: #475569; }
</style>
</head>
<body>
<nav>
  <div class="links">
    <a href="/admin">Dashboard</a>
    <a href="/admin/content" class="active">Content</a>
    <a href="/admin/collections">Collections</a>
    <a href="/admin/blog">Blog</a>
    <a href="/admin/leads">Leads</a>
  </div>
  <form method="post" action="/admin/logout" style="margin:0;">
    <button type="submit" class="logout-btn">Logout</button>
  </form>
</nav>
<main>
${body}
</main>
</body>
</html>`;
}

function fieldHtml(row: ContentRow): string {
  const value = row.value ?? "";
  const name = `f_${row.key}`;
  const isUrlLike = row.type === "image" || row.type === "url";
  const input = isUrlLike
    ? `<input type="url" id="${esc(name)}" name="${esc(name)}" value="${esc(value)}">`
    : `<textarea id="${esc(name)}" name="${esc(name)}">${esc(value)}</textarea>`;
  const hint = row.type === "image" ? `<div class="hint">paste image URL; upload coming</div>` : "";
  return `<div class="row">
      <label for="${esc(name)}">${esc(row.key)} <span class="hint">(${esc(row.type)})</span></label>
      ${input}
      ${hint}
    </div>`;
}

function contentPage(rows: ContentRow[], saved: boolean): string {
  const byPage = new Map<string, ContentRow[]>();
  for (const r of rows) {
    if (!byPage.has(r.page)) byPage.set(r.page, []);
    byPage.get(r.page)!.push(r);
  }

  const sections = [...byPage.entries()]
    .map(([page, items]) => `<section>
    <h2>${esc(page)}</h2>
    ${items.map(fieldHtml).join("\n    ")}
  </section>`)
    .join("\n");

  return `${saved ? `<div class="banner">Saved</div>` : ""}
<h1>Content</h1>
<form method="post" action="/admin/content/save">
  ${sections}
  <div class="save-bar"><button type="submit">Save</button></div>
</form>`;
}

export function registerAdminContent(app: Hono<{ Bindings: Env }>) {
  app.get("/admin/content", async (c) => {
    const { results } = await c.env.DB.prepare("SELECT key, value, type, page FROM content ORDER BY page, key").all<ContentRow>();
    const saved = c.req.query("saved") === "1";
    return c.html(shell("Content — StackNord Admin", contentPage(results, saved)));
  });

  app.post("/admin/content/save", async (c) => {
    const body = await c.req.parseBody();
    const now = Date.now();
    const updates: Promise<unknown>[] = [];
    for (const [field, val] of Object.entries(body)) {
      if (!field.startsWith("f_") || typeof val !== "string") continue;
      const key = field.slice(2);
      updates.push(c.env.DB.prepare("UPDATE content SET value=?, updated_at=? WHERE key=?").bind(val, now, key).run());
    }
    await Promise.all(updates);
    return c.redirect("/admin/content?saved=1", 302);
  });
}
