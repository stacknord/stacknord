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

// A friendly, focused editor for the social + contact links, so the client
// doesn't have to hunt through the full 200-field content editor. Each entry
// maps a content key to a plain-language label + placeholder. Saving reuses
// the same /admin/content/save handler (it updates any posted f_<key>).
const LINK_FIELDS: { key: string; label: string; placeholder: string }[] = [
  { key: "global.social.facebook", label: "Facebook page URL", placeholder: "https://facebook.com/yourpage" },
  { key: "global.social.instagram", label: "Instagram profile URL", placeholder: "https://instagram.com/yourprofile" },
  { key: "global.social.twitter", label: "X / Twitter URL", placeholder: "https://x.com/yourhandle" },
  { key: "global.social.tiktok", label: "TikTok URL", placeholder: "https://tiktok.com/@yourhandle" },
];

function linksBody(values: Map<string, string>, saved: boolean): string {
  const fields = LINK_FIELDS.map((f) => {
    const v = values.get(f.key) ?? "";
    const name = `f_${f.key}`;
    return `<div class="form-group">
      <label for="${esc(name)}">${esc(f.label)}</label>
      <input type="url" id="${esc(name)}" name="${esc(name)}" value="${esc(v)}" placeholder="${esc(f.placeholder)}">
    </div>`;
  }).join("\n");
  return `${saved ? `<div class="banner">Saved — your links are live within a minute.</div>` : ""}
<form method="post" action="/admin/content/save?back=links">
  <div class="card">
    <h2>Social links</h2>
    <p class="hint" style="margin:-6px 0 16px">These control the little icons in the top bar and footer. Leave a box as <code>#</code> to hide nothing — paste the full web address (starting with https://) to make an icon link to your page.</p>
    ${fields}
  </div>
  <div class="btn-bar" style="position:sticky;bottom:0;background:var(--bg);padding:14px 0;border-top:1px solid var(--line);">
    <button type="submit" class="btn btn-primary">Save links</button>
  </div>
</form>`;
}

export function registerAdminContent(app: Hono<{ Bindings: Env }>) {
  app.get("/admin/links", async (c) => {
    const keys = LINK_FIELDS.map((f) => f.key);
    const placeholders = keys.map(() => "?").join(",");
    const { results } = await c.env.DB.prepare(`SELECT key, value FROM content WHERE key IN (${placeholders})`)
      .bind(...keys)
      .all<{ key: string; value: string | null }>();
    const values = new Map(results.map((r) => [r.key, r.value ?? ""]));
    return c.html(adminLayout("links", "Social Links", linksBody(values, c.req.query("saved") === "1")));
  });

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
    const back = c.req.query("back") === "links" ? "/admin/links" : "/admin/content";
    return c.redirect(`${back}?saved=1`, 302);
  });
}
