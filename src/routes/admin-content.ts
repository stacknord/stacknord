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
import { adminLayout, esc } from "../lib/admin-ui";

type ContentRow = { key: string; value: string | null; type: string; page: string };

// "global" -> "Global", "site_footer" -> "Site Footer" - card title per page group.
function humanizePage(page: string): string {
  return page
    .split(/[_-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

// Friendly field label: drop the leading "<page>." (redundant with the card
// title), title-case each remaining dot-segment. "global.footer.copyright"
// (page "global") -> "Footer · Copyright".
function humanizeKey(key: string, page: string): string {
  const rest = key.startsWith(`${page}.`) ? key.slice(page.length + 1) : key;
  return rest
    .split(".")
    .map((seg) => seg.replace(/[_-]+/g, " "))
    .map((seg) => seg.charAt(0).toUpperCase() + seg.slice(1))
    .join(" \u{00B7} ");
}

function fieldHtml(row: ContentRow): string {
  const value = row.value ?? "";
  const name = `f_${row.key}`;
  const isUrlLike = row.type === "image" || row.type === "url";
  const uploadAttr = row.type === "image" ? " data-upload" : "";
  const input = isUrlLike
    ? `<input type="url" id="${esc(name)}" name="${esc(name)}" value="${esc(value)}"${uploadAttr}>`
    : `<textarea id="${esc(name)}" name="${esc(name)}">${esc(value)}</textarea>`;
  const hint = row.type === "image" ? `<div class="hint">paste an image URL, or upload one</div>` : "";
  return `<div class="form-group">
      <label for="${esc(name)}">${esc(humanizeKey(row.key, row.page))} <span class="hint">${esc(row.key)} \u{00B7} ${esc(row.type)}</span></label>
      ${input}
      ${hint}
    </div>`;
}

function contentBody(rows: ContentRow[], saved: boolean): string {
  const byPage = new Map<string, ContentRow[]>();
  for (const r of rows) {
    if (!byPage.has(r.page)) byPage.set(r.page, []);
    byPage.get(r.page)!.push(r);
  }

  const cards = [...byPage.entries()]
    .map(
      ([page, items]) => `<div class="card">
    <h2>${esc(humanizePage(page))}</h2>
    ${items.map(fieldHtml).join("\n    ")}
  </div>`,
    )
    .join("\n");

  return `${saved ? `<div class="banner">Saved</div>` : ""}
<form method="post" action="/admin/content/save">
  ${cards}
  <div class="btn-bar" style="position:sticky;bottom:0;background:var(--bg);padding:14px 0;border-top:1px solid var(--line);">
    <button type="submit" class="btn btn-primary">Save changes</button>
  </div>
</form>`;
}

export function registerAdminContent(app: Hono<{ Bindings: Env }>) {
  app.get("/admin/content", async (c) => {
    const { results } = await c.env.DB.prepare("SELECT key, value, type, page FROM content ORDER BY page, key").all<ContentRow>();
    const saved = c.req.query("saved") === "1";
    return c.html(adminLayout("content", "Content", contentBody(results, saved)));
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
