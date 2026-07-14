// Admin Page Show/Hide UI: lists the 7 hideable top-level pages with a
// Visible/Hidden badge and a toggle button. Enforcement (404 + nav-hide)
// lives in ../lib/pagevis.ts + pages.ts/detail.ts - this file only owns the
// toggle screen and the DB write.
//
// PONYTAIL: no schema change, same `content` table every other admin screen
// uses (page.<slug>.hidden = '1' | ''), UPSERT like admin-content.ts's save.
// Unlike the public pages (which read through loadContent()'s 30s cache),
// every read here goes straight to D1 so the admin always sees the true
// current state, even immediately after their own toggle.
//
// Auth: rides the existing /admin/* guard middleware from admin.ts.
import type { Hono } from "hono";
import type { Env } from "../env";
import { adminLayout, esc } from "../lib/admin-ui";
import { HIDEABLE, hiddenKey } from "../lib/pagevis";

const LABELS: Record<string, string> = {
  about: "About",
  company: "Company",
  contact: "Contact",
  faq: "FAQ",
  projects: "Projects",
  testimonials: "Testimonials",
  blog: "Blog",
};

/** Direct D1 read (no cache) so the admin table always reflects reality. */
async function loadHiddenDirect(env: Env): Promise<Set<string>> {
  const keys = HIDEABLE.map(hiddenKey);
  const { results } = await env.DB.prepare(
    `SELECT key, value FROM content WHERE key IN (${keys.map(() => "?").join(",")})`,
  )
    .bind(...keys)
    .all<{ key: string; value: string | null }>();

  const hidden = new Set<string>();
  for (const r of results) {
    if (r.value !== "1") continue;
    const slug = HIDEABLE.find((s) => hiddenKey(s) === r.key);
    if (slug) hidden.add(slug);
  }
  return hidden;
}

function pagesBody(hidden: Set<string>): string {
  const rows = HIDEABLE.map((slug) => {
    const isHiddenNow = hidden.has(slug);
    const badge = isHiddenNow
      ? `<span class="badge badge-hidden">Hidden</span>`
      : `<span class="badge badge-active">Visible</span>`;
    // The switch IS the control: ON = visible, OFF = hidden. Flipping it
    // submits the form (onchange), whose only posted field is still `slug` -
    // the server flips the current value, so enforcement is unchanged. The
    // visually-hidden label ("Show"/"Hide") is the switch's accessible name.
    const actionLabel = isHiddenNow ? "Show" : "Hide";
    const title = isHiddenNow ? "Show this page on your website" : "Hide this page from your website";
    return `<tr>
      <td>${esc(LABELS[slug] ?? slug)}</td>
      <td>${badge}</td>
      <td>
        <form class="inline" method="post" action="/admin/pages/toggle">
          <input type="hidden" name="slug" value="${esc(slug)}">
          <label class="toggle" title="${esc(title)}">
            <input type="checkbox"${isHiddenNow ? "" : " checked"} onchange="this.form.submit()">
            <span class="track"><span class="thumb"></span></span>
            <span class="sr-only">${actionLabel}</span>
          </label>
        </form>
      </td>
    </tr>`;
  }).join("");

  return `<div class="card table-wrap">
    <table class="table">
      <thead><tr><th>Page</th><th>Status</th><th>Show on site</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div>
  <p class="hint">Your Home page is always visible and can't be hidden. After you switch a page on or off, it can take up to 30 seconds to update on the live website.</p>`;
}

export function registerAdminPages(app: Hono<{ Bindings: Env }>) {
  app.get("/admin/pages", async (c) => {
    const hidden = await loadHiddenDirect(c.env);
    return c.html(adminLayout("pages", "Pages", pagesBody(hidden)));
  });

  app.post("/admin/pages/toggle", async (c) => {
    const body = await c.req.parseBody();
    const slug = typeof body.slug === "string" ? body.slug : "";
    if (!(HIDEABLE as readonly string[]).includes(slug)) {
      return c.text("bad slug", 400);
    }

    const key = hiddenKey(slug);
    const row = await c.env.DB.prepare("SELECT value FROM content WHERE key=?").bind(key).first<{
      value: string | null;
    }>();
    const nextValue = row?.value === "1" ? "" : "1";

    await c.env.DB.prepare(
      "INSERT INTO content (key, value, type, page, updated_at) VALUES (?, ?, 'flag', 'pages', ?) " +
        "ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
    )
      .bind(key, nextValue, Date.now())
      .run();

    return c.redirect("/admin/pages", 302);
  });
}
