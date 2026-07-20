// Admin: collections CRUD (7 generic-JSON tables), blog post editor, and
// blog-comment moderation queue.
//
// Design: PONYTAIL - plain server-rendered HTML forms, no client JS, no
// schema/validation library. `collection_items.data` is a free-form JSON
// blob per row; this file only knows the *shape* of that JSON well enough
// to draw a form (a fixed field list per collection, unioned with whatever
// keys an existing row already has, so hand-seeded extra fields still show
// up instead of silently vanishing on save).
//
// Auth: every /admin/* path (including all routes registered here) is
// already gated by the session-cookie middleware in `admin.ts` - nothing
// here re-checks auth.
//
// UI: pages are rendered via the shared adminLayout() shell (src/lib/admin-ui.ts)
// + /assets/css/admin.css, same as the rest of the admin panel. This file only
// builds the inner `body` HTML per route - no routes, DB logic, or field/status
// semantics change from the plain-shell version.
import type { Hono } from "hono";
import type { Env } from "../env";
import { adminLayout, esc, icon } from "../lib/admin-ui";
import { parseSpecsTsv, specsToTsv, coerceSpecTable } from "../lib/specs";
import { parseGalleryList } from "../lib/gallery";
import { socialPostUrl } from "../lib/cards";

const COLLECTIONS = ["services", "projects", "team_members", "testimonials", "sponsors", "faq_items", "branches", "social_posts"] as const;
type CollectionName = (typeof COLLECTIONS)[number];

// A fitting icon per collection for the overview tiles (all come from the
// shared inline icon set - no emoji, no external assets).
const COLLECTION_ICON: Record<CollectionName, string> = {
  services: "settings",
  projects: "media",
  team_members: "subscribers",
  testimonials: "comments",
  sponsors: "collections",
  faq_items: "comments",
  branches: "viewsite",
  social_posts: "comments",
};

function isCollection(name: string): name is CollectionName {
  return (COLLECTIONS as readonly string[]).includes(name);
}

// Common `data.*` keys per collection - shown on the "new item" form. On
// edit, this set is unioned with whatever keys the existing row's JSON
// actually has (see collectionForm below).
const COLLECTION_FIELDS: Record<CollectionName, string[]> = {
  services: ["title", "body", "category", "icon", "readMoreLabel", "specs", "gallery"],
  projects: ["category", "title"],
  team_members: ["name", "position", "facebook", "twitter", "instagram", "tiktok"],
  testimonials: ["name", "role", "quote", "rating"],
  sponsors: ["href"],
  faq_items: ["question", "answer"],
  branches: ["country", "address"],
  // Instagram/Facebook post links for the homepage social section. Admin
  // pastes the post URL; the site renders the official embed for it.
  social_posts: ["url"],
};

// Long-form fields get a <textarea> instead of a single-line <input>.
const TEXTAREA_FIELDS = new Set(["body", "quote", "answer", "specs", "gallery"]);

// data_* keys whose value is an image URL (hand-seeded fields, case-insensitive)
// get the upload button too, same as the main `image` column.
const IMAGE_DATA_KEYS = new Set(["image", "photo", "logo", "flag", "flagimage", "cover", "thumbnail"]);

/** Small live preview of an IG/FB post for the admin (script-free iframes:
 * Instagram's /embed/ endpoint, Facebook's plugins/post.php). "" = invalid. */
function socialPreview(urlValue: unknown, height: number): string {
  const url = socialPostUrl(urlValue);
  if (!url) return "";
  const src = url.host.endsWith("instagram.com")
    ? `${url.origin}${url.pathname.replace(/\/?$/, "/")}embed/`
    : `https://www.facebook.com/plugins/post.php?href=${encodeURIComponent(url.href)}&show_text=true&width=320`;
  return `<iframe src="${esc(src)}" style="border:1px solid #e5e7eb;border-radius:8px;width:320px;max-width:100%;height:${height}px;background:#fff" scrolling="no" loading="lazy"></iframe>`;
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim();
}

function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "post"
  );
}

/** Best-effort "title" for a collection item's list row - first matching key wins. */
function titleField(data: Record<string, unknown>, fallback: string): string {
  const candidate = data.title ?? data.name ?? data.question ?? data.href ?? data.url ?? data.country;
  return candidate != null && String(candidate).trim() ? String(candidate) : fallback;
}

function parseData(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

// camelCase/snake_case `data.*` key -> human label for a form field, e.g.
// "readMoreLabel" -> "Read More Label". Cosmetic only, not a real i18n layer.
function friendlyLabel(key: string): string {
  const spaced = key.replace(/_/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

// ---- collections form ---------------------------------------------------

type CollectionRow = {
  id?: number;
  slug?: string | null;
  sort_order?: number;
  image?: string | null;
  status?: string;
  data?: Record<string, unknown>;
};

function collectionForm(name: CollectionName, item: CollectionRow): string {
  const fields = new Set<string>(COLLECTION_FIELDS[name]);
  for (const k of Object.keys(item.data ?? {})) fields.add(k);

  const fieldInputs = [...fields]
    .map((key) => {
      // specs/gallery are structured in D1 but edited as plain text: specs as
      // TSV (paste straight from a spec sheet / Excel), gallery as one URL per
      // line. Anything else in the form stays a verbatim string.
      let val = esc(String(item.data?.[key] ?? ""));
      if (key === "specs") {
        const t = coerceSpecTable(item.data?.specs);
        val = esc(t ? specsToTsv(t) : "");
      } else if (key === "gallery") {
        const g = Array.isArray(item.data?.gallery) ? item.data.gallery : [];
        val = esc(g.join("\n"));
      }
      const isImg = IMAGE_DATA_KEYS.has(key.toLowerCase());
      const hint =
        key === "url"
          ? `<small>Paste the Instagram or Facebook post link. That's all you need - Save and it appears on the home page.<br><b>Facebook:</b> the post must be PUBLIC and from a PAGE (not a personal profile), and use the post's own address - open the post and copy the URL from the address bar. “Share” links (facebook.com/share/...) don't work. If the preview below stays empty or shows an error, the post can't be embedded.</small>`
          : key === "specs"
          ? `<small>One row per line, columns separated by a TAB. First line = column headings. Paste straight from Excel.</small>`
          : key === "gallery"
            ? `<small>One image URL per line. Use Upload to add a photo.</small>`
            : "";
      const tag = TEXTAREA_FIELDS.has(key)
        ? `<textarea name="data_${esc(key)}"${key === "gallery" ? " data-upload-append" : ""}>${val}</textarea>${hint}`
        : `<input type="text" name="data_${esc(key)}" value="${val}"${isImg ? " data-upload" : ""}${key === "url" ? " required placeholder=\"https://www.instagram.com/p/...\"" : ""}>`;
      return `<div class="form-group"><label>${esc(friendlyLabel(key))}</label>${tag}</div>`;
    })
    .join("\n    ");

  // social_posts is the paste-a-link collection for a non-technical admin:
  // hide the technical Slug/Sort/Image fields (all optional; the feed orders
  // itself newest-first and needs no slug or image). Hidden inputs preserve
  // any existing values on edit.
  const technicalRows = name === "social_posts"
    ? `<input type="hidden" name="slug" value="${esc(item.slug ?? "")}">
    <input type="hidden" name="sort_order" value="${item.sort_order ?? 0}">
    <input type="hidden" name="image" value="${esc(item.image ?? "")}">`
    : `<div class="form-row">
      <div class="form-group"><label>Slug</label><input type="text" name="slug" value="${esc(item.slug ?? "")}"></div>
      <div class="form-group"><label>Sort order</label><input type="number" name="sort_order" value="${item.sort_order ?? 0}"></div>
    </div>
    <div class="form-group">
      <label>Image (URL)</label>
      <input type="text" name="image" value="${esc(item.image ?? "")}" data-upload>
    </div>`;

  const formPreview = name === "social_posts" ? socialPreview(item.data?.url, 420) : "";

  return `${formPreview ? `<div class="card"><h2>This post</h2>${formPreview}</div>` : ""}<div class="card">
  <form method="post" action="/admin/collections/${name}/save">
    <input type="hidden" name="id" value="${item.id ?? ""}">
    ${technicalRows}
    <div class="form-group">
      <label>Status</label>
      <select name="status">
        <option value="published"${item.status !== "hidden" ? " selected" : ""}>Published</option>
        <option value="hidden"${item.status === "hidden" ? " selected" : ""}>Hidden</option>
      </select>
    </div>
    <p class="section-title">Fields</p>
    ${fieldInputs}
    <div class="btn-bar">
      <button type="submit" class="btn btn-primary">Save</button>
      <a class="btn" href="/admin/collections/${name}">Cancel</a>
    </div>
  </form>
</div>`;
}

// ---- blog form ------------------------------------------------------------

type BlogRow = {
  id?: number;
  slug?: string | null;
  title?: string | null;
  excerpt?: string | null;
  body?: string | null;
  image?: string | null;
  author?: string | null;
  category?: string | null;
  date_label?: string | null;
  status?: string | null;
};

function blogForm(post: BlogRow): string {
  return `<div class="card">
  <form method="post" action="/admin/blog/save">
    <input type="hidden" name="id" value="${post.id ?? ""}">
    <div class="form-group">
      <label>Title</label>
      <input type="text" name="title" value="${esc(post.title ?? "")}" required>
    </div>
    <div class="form-group">
      <label>Slug</label>
      <input type="text" name="slug" value="${esc(post.slug ?? "")}">
      <div class="hint">Blank = auto-generated from title</div>
    </div>
    <div class="form-group">
      <label>Excerpt</label>
      <textarea name="excerpt">${esc(post.excerpt ?? "")}</textarea>
    </div>
    <div class="form-group">
      <label>Body</label>
      <textarea name="body" style="min-height:14rem">${esc(post.body ?? "")}</textarea>
    </div>
    <div class="form-row">
      <div class="form-group"><label>Image (URL)</label><input type="text" name="image" value="${esc(post.image ?? "")}" data-upload></div>
      <div class="form-group"><label>Author</label><input type="text" name="author" value="${esc(post.author ?? "")}"></div>
    </div>
    <div class="form-row">
      <div class="form-group"><label>Category</label><input type="text" name="category" value="${esc(post.category ?? "")}"></div>
      <div class="form-group"><label>Date label</label><input type="text" name="date_label" value="${esc(post.date_label ?? "")}"></div>
    </div>
    <div class="form-group">
      <label>Status</label>
      <select name="status">
        <option value="draft"${post.status !== "published" ? " selected" : ""}>Draft</option>
        <option value="published"${post.status === "published" ? " selected" : ""}>Published</option>
      </select>
    </div>
    <div class="btn-bar">
      <button type="submit" class="btn btn-primary">Save</button>
      <a class="btn" href="/admin/blog">Cancel</a>
    </div>
  </form>
</div>`;
}

export function registerAdminCollections(app: Hono<{ Bindings: Env }>) {
  // ---- collections: overview --------------------------------------------

  app.get("/admin/collections", async (c) => {
    const { results } = await c.env.DB.prepare(
      "SELECT collection, COUNT(*) as cnt FROM collection_items WHERE status != 'archived' GROUP BY collection",
    ).all<{ collection: string; cnt: number }>();
    const counts = new Map(results.map((r) => [r.collection, r.cnt]));

    const tiles = COLLECTIONS.map((name) => {
      const n = counts.get(name) ?? 0;
      return `<a class="tile" href="/admin/collections/${name}">
      <span class="tile-ic">${icon(COLLECTION_ICON[name])}</span>
      <div class="t">${esc(friendlyLabel(name))}</div>
      <div class="d">${n} item${n === 1 ? "" : "s"}</div>
    </a>`;
    }).join("\n    ");

    const body = `<p class="section-title">Collections</p>
    <div class="tiles">
    ${tiles}
    </div>`;
    return c.html(adminLayout("collections", "Collections", body));
  });

  // ---- collections: list one -------------------------------------------

  app.get("/admin/collections/:name", async (c) => {
    const name = c.req.param("name");
    if (!isCollection(name)) return c.notFound();

    const { results } = await c.env.DB.prepare(
      "SELECT id,slug,data,status FROM collection_items WHERE collection=? AND status != 'archived' ORDER BY sort_order",
    )
      .bind(name)
      .all<{ id: number; slug: string | null; data: string; status: string }>();

    const rows = results
      .map((r) => {
        const data = parseData(r.data);
        const title = titleField(data, r.slug ?? `Item #${r.id}`);
        // social_posts: a URL alone doesn't tell the admin WHICH post it is -
        // show a small live preview so they know what they're editing/deleting.
        const preview = name === "social_posts" ? socialPreview(data.url, 240) : "";
        return `<tr>
      <td>${preview ? `${preview}<br>` : ""}${esc(title)}</td>
      <td><span class="badge badge-${esc(r.status)}">${esc(r.status)}</span></td>
      <td>
        <div class="btn-bar">
          <a class="btn btn-sm" href="/admin/collections/${name}/${r.id}/edit">Edit</a>
          <form class="inline" method="post" action="/admin/collections/${name}/${r.id}/delete" onsubmit="return confirm('Delete this item? It will be removed from your website. You can ask us to restore it later if needed.')">
            <button type="submit" class="btn btn-danger btn-sm">Delete</button>
          </form>
        </div>
      </td>
    </tr>`;
      })
      .join("\n");

    const list = rows
      ? `<div class="table-wrap"><table class="table">
      <thead><tr><th>Title</th><th>Status</th><th></th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`
      : `<div class="empty">No items yet.</div>`;

    const body = `<p><a href="/admin/collections">&larr; Collections</a></p>
    <div class="btn-bar" style="margin-bottom:14px">
      <a class="btn btn-primary" href="/admin/collections/${name}/new">Add new</a>
    </div>
    ${list}`;
    return c.html(adminLayout("collections", friendlyLabel(name), body));
  });

  // ---- collections: new / edit forms ------------------------------------

  app.get("/admin/collections/:name/new", (c) => {
    const name = c.req.param("name");
    if (!isCollection(name)) return c.notFound();
    const body = `<p><a href="/admin/collections/${name}">&larr; ${esc(friendlyLabel(name))}</a></p>
    ${collectionForm(name, {})}`;
    return c.html(adminLayout("collections", `New ${friendlyLabel(name)}`, body));
  });

  app.get("/admin/collections/:name/:id/edit", async (c) => {
    const name = c.req.param("name");
    if (!isCollection(name)) return c.notFound();
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id)) return c.notFound();

    const row = await c.env.DB.prepare(
      "SELECT id,slug,sort_order,image,data,status FROM collection_items WHERE id=? AND collection=?",
    )
      .bind(id, name)
      .first<{ id: number; slug: string | null; sort_order: number; image: string | null; data: string; status: string }>();
    if (!row) return c.notFound();

    const item: CollectionRow = {
      id: row.id,
      slug: row.slug,
      sort_order: row.sort_order,
      image: row.image,
      status: row.status,
      data: parseData(row.data),
    };
    const body = `<p><a href="/admin/collections/${name}">&larr; ${esc(friendlyLabel(name))}</a></p>
    ${collectionForm(name, item)}`;
    return c.html(adminLayout("collections", `Edit ${friendlyLabel(name)}`, body));
  });

  // ---- collections: save / delete ---------------------------------------

  app.post("/admin/collections/:name/save", async (c) => {
    const name = c.req.param("name");
    if (!isCollection(name)) return c.notFound();

    const body = await c.req.parseBody();
    const idNum = Number(body.id);
    const id = typeof body.id === "string" && body.id !== "" && Number.isInteger(idNum) && idNum > 0 ? idNum : null;

    const slug = str(body.slug) || null;
    const sortOrder = Number.parseInt(str(body.sort_order), 10) || 0;
    const image = str(body.image) || null;
    const status = body.status === "hidden" ? "hidden" : "published";

    const data: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(body)) {
      if (key.startsWith("data_") && typeof value === "string") data[key.slice(5)] = value;
    }

    // Text -> structured. Unparseable/empty specs are DROPPED rather than
    // stored half-parsed: the detail page then shows its "available on
    // request" fallback instead of a broken table.
    if ("specs" in data) {
      const parsed = parseSpecsTsv(String(data.specs ?? ""));
      if (parsed) data.specs = parsed;
      else delete data.specs;
    }
    if ("gallery" in data) {
      const urls = parseGalleryList(String(data.gallery ?? ""));
      if (urls.length) data.gallery = urls;
      else delete data.gallery;
    }

    const dataJson = JSON.stringify(data);
    const now = Date.now();

    if (id) {
      await c.env.DB.prepare(
        "UPDATE collection_items SET slug=?, sort_order=?, image=?, data=?, status=?, updated_at=? WHERE id=? AND collection=?",
      )
        .bind(slug, sortOrder, image, dataJson, status, now, id, name)
        .run();
    } else {
      await c.env.DB.prepare(
        "INSERT INTO collection_items (collection, slug, sort_order, image, data, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
      )
        .bind(name, slug, sortOrder, image, dataJson, status, now, now)
        .run();
    }
    return c.redirect(`/admin/collections/${name}`, 302);
  });

  app.post("/admin/collections/:name/:id/delete", async (c) => {
    const name = c.req.param("name");
    if (!isCollection(name)) return c.notFound();
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id)) return c.notFound();

    // Soft delete: archived rows are excluded from every list/public query
    // but stay in the table, so this is restorable (flip status back).
    await c.env.DB.prepare("UPDATE collection_items SET status='archived', updated_at=? WHERE id=? AND collection=?")
      .bind(Date.now(), id, name)
      .run();
    return c.redirect(`/admin/collections/${name}`, 302);
  });

  // ---- blog: list ---------------------------------------------------------

  app.get("/admin/blog", async (c) => {
    const { results } = await c.env.DB.prepare(
      "SELECT id,title,status FROM blog_posts WHERE status != 'archived' ORDER BY id DESC",
    ).all<{ id: number; title: string; status: string }>();

    const rows = results
      .map(
        (r) => `<tr>
      <td>${esc(r.title)}</td>
      <td><span class="badge badge-${esc(r.status)}">${esc(r.status)}</span></td>
      <td>
        <div class="btn-bar">
          <a class="btn btn-sm" href="/admin/blog/${r.id}/edit">Edit</a>
          <form class="inline" method="post" action="/admin/blog/${r.id}/delete" onsubmit="return confirm('Delete this post? It will be removed from your website. You can restore it later if needed.')">
            <button type="submit" class="btn btn-danger btn-sm">Delete</button>
          </form>
        </div>
      </td>
    </tr>`,
      )
      .join("\n");

    const list = rows
      ? `<div class="table-wrap"><table class="table">
      <thead><tr><th>Title</th><th>Status</th><th></th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`
      : `<div class="empty">No posts yet.</div>`;

    const body = `<div class="btn-bar" style="margin-bottom:14px">
      <a class="btn btn-primary" href="/admin/blog/new">Add new</a>
      <a class="btn" href="/admin/comments">Comments</a>
    </div>
    ${list}`;
    return c.html(adminLayout("blog", "Blog", body));
  });

  // ---- blog: new / edit forms ---------------------------------------------

  app.get("/admin/blog/new", (c) => {
    const body = `${blogForm({})}`;
    return c.html(adminLayout("blog", "New post", body));
  });

  app.get("/admin/blog/:id/edit", async (c) => {
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id)) return c.notFound();

    const row = await c.env.DB.prepare(
      "SELECT id,slug,title,excerpt,body,image,author,category,date_label,status FROM blog_posts WHERE id=?",
    )
      .bind(id)
      .first<BlogRow>();
    if (!row) return c.notFound();

    const body = `${blogForm(row)}`;
    return c.html(adminLayout("blog", "Edit post", body));
  });

  // ---- blog: save / delete -------------------------------------------------

  app.post("/admin/blog/save", async (c) => {
    const body = await c.req.parseBody();
    const idNum = Number(body.id);
    const id = typeof body.id === "string" && body.id !== "" && Number.isInteger(idNum) && idNum > 0 ? idNum : null;

    const title = str(body.title);
    if (!title) return c.text("Title required", 400);
    const slug = str(body.slug) || slugify(title);
    const excerpt = str(body.excerpt) || null;
    const bodyText = str(body.body) || null;
    const image = str(body.image) || null;
    const author = str(body.author) || null;
    const category = str(body.category) || null;
    const dateLabel = str(body.date_label) || null;
    const status = body.status === "published" ? "published" : "draft";
    const now = Date.now();

    // published_at is set once, the first time a post becomes 'published' -
    // republishing/editing an already-published post must not bump it.
    let publishedAt: number | null = null;
    if (id) {
      const existing = await c.env.DB.prepare("SELECT published_at FROM blog_posts WHERE id=?")
        .bind(id)
        .first<{ published_at: number | null }>();
      publishedAt = existing?.published_at ?? null;
      if (status === "published" && publishedAt == null) publishedAt = now;

      await c.env.DB.prepare(
        `UPDATE blog_posts SET slug=?, title=?, excerpt=?, body=?, image=?, author=?, category=?, date_label=?,
         status=?, published_at=?, updated_at=? WHERE id=?`,
      )
        .bind(slug, title, excerpt, bodyText, image, author, category, dateLabel, status, publishedAt, now, id)
        .run();
    } else {
      if (status === "published") publishedAt = now;

      await c.env.DB.prepare(
        `INSERT INTO blog_posts (slug,title,excerpt,body,image,author,category,date_label,status,published_at,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
        .bind(slug, title, excerpt, bodyText, image, author, category, dateLabel, status, publishedAt, now, now)
        .run();
    }
    return c.redirect("/admin/blog", 302);
  });

  app.post("/admin/blog/:id/delete", async (c) => {
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id)) return c.notFound();
    await c.env.DB.prepare("UPDATE blog_posts SET status='archived', updated_at=? WHERE id=?").bind(Date.now(), id).run();
    return c.redirect("/admin/blog", 302);
  });

  // ---- comments: moderation queue ------------------------------------------

  app.get("/admin/comments", async (c) => {
    const { results } = await c.env.DB.prepare(
      "SELECT id,name,comment,status FROM blog_comments ORDER BY created_at DESC",
    ).all<{ id: number; name: string | null; comment: string | null; status: string }>();

    const rows = results
      .map(
        (r) => `<tr>
      <td>${esc(r.name ?? "")}</td>
      <td>${esc(r.comment ?? "")}</td>
      <td><span class="badge badge-${esc(r.status)}">${esc(r.status)}</span></td>
      <td>
        <div class="btn-bar">
          <form class="inline" method="post" action="/admin/comments/${r.id}/approve"><button type="submit" class="btn btn-sm">Approve</button></form>
          <form class="inline" method="post" action="/admin/comments/${r.id}/spam"><button type="submit" class="btn btn-danger btn-sm">Spam</button></form>
        </div>
      </td>
    </tr>`,
      )
      .join("\n");

    const list = rows
      ? `<div class="table-wrap"><table class="table">
      <thead><tr><th>Name</th><th>Comment</th><th>Status</th><th></th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`
      : `<div class="empty">No comments yet.</div>`;

    const body = `<p><a href="/admin/blog">&larr; Blog</a></p>
    ${list}`;
    return c.html(adminLayout("comments", "Comments", body));
  });

  app.post("/admin/comments/:id/:action", async (c) => {
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id)) return c.notFound();
    const action = c.req.param("action");
    const status = action === "approve" ? "approved" : action === "spam" ? "spam" : null;
    if (!status) return c.text("Unknown action", 400);

    await c.env.DB.prepare("UPDATE blog_comments SET status=? WHERE id=?").bind(status, id).run();
    return c.redirect("/admin/comments", 302);
  });
}
