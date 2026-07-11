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
import type { Hono } from "hono";
import type { Env } from "../env";
import { esc } from "../lib/collections";

const COLLECTIONS = ["services", "projects", "team_members", "testimonials", "sponsors", "faq_items", "branches"] as const;
type CollectionName = (typeof COLLECTIONS)[number];

function isCollection(name: string): name is CollectionName {
  return (COLLECTIONS as readonly string[]).includes(name);
}

// Common `data.*` keys per collection - shown on the "new item" form. On
// edit, this set is unioned with whatever keys the existing row's JSON
// actually has (see collectionForm below).
const COLLECTION_FIELDS: Record<CollectionName, string[]> = {
  services: ["title", "body", "icon", "readMoreLabel"],
  projects: ["category", "title"],
  team_members: ["name", "position", "facebook", "twitter", "instagram", "tiktok"],
  testimonials: ["name", "role", "quote", "rating"],
  sponsors: ["href"],
  faq_items: ["question", "answer"],
  branches: ["country", "address"],
};

// Long-form fields get a <textarea> instead of a single-line <input>.
const TEXTAREA_FIELDS = new Set(["body", "quote", "answer"]);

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
  const candidate = data.title ?? data.name ?? data.question ?? data.href ?? data.country;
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

// ---- shared admin shell -------------------------------------------------

const NAV: Array<[string, string, string]> = [
  ["Dashboard", "/admin", "dashboard"],
  ["Content", "/admin/content", "content"],
  ["Collections", "/admin/collections", "collections"],
  ["Blog", "/admin/blog", "blog"],
  ["Leads", "/admin/leads", "leads"],
];

function shell(active: string, title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} - StackNord Admin</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; }
  nav { display: flex; gap: 1.25rem; align-items: center; padding: 1rem 2rem; border-bottom: 1px solid #1e293b; flex-wrap: wrap; }
  nav a { color: #94a3b8; text-decoration: none; font-size: .9rem; }
  nav a.active, nav a:hover { color: #e2e8f0; }
  nav form { margin-left: auto; }
  main { padding: 2rem; max-width: 900px; margin: 0 auto; }
  h1 { font-size: 1.3rem; margin-top: 0; }
  table { width: 100%; border-collapse: collapse; margin-top: 1rem; }
  th, td { text-align: left; padding: .6rem .5rem; border-bottom: 1px solid #1e293b; font-size: .9rem; }
  a.btn, button { display: inline-block; padding: .4rem .8rem; border: none; border-radius: 6px; background: #2563eb;
                  color: #fff; cursor: pointer; text-decoration: none; font-size: .85rem; }
  button.danger { background: #b91c1c; }
  a.btn.ghost, button.ghost { background: #334155; }
  label { display: block; font-size: .85rem; color: #94a3b8; margin: .8rem 0 .3rem; }
  input, select, textarea { width: 100%; padding: .55rem .7rem; border-radius: 6px; border: 1px solid #334155;
                             background: #0f172a; color: #e2e8f0; font-size: .95rem; font-family: inherit; }
  textarea { min-height: 6rem; }
  .row { display: flex; gap: .75rem; }
  .row > div { flex: 1; }
  .actions { display: flex; gap: .5rem; }
  .actions form { margin: 0; }
  .status { font-size: .8rem; padding: .15rem .5rem; border-radius: 4px; background: #334155; }
  .crumb { font-size: .85rem; }
  .crumb a { color: #94a3b8; }
</style>
</head>
<body>
<nav>
  ${NAV.map(([label, href, key]) => `<a href="${href}"${key === active ? ' class="active"' : ""}>${esc(label)}</a>`).join("\n  ")}
  <form method="post" action="/admin/logout"><button type="submit" class="ghost">Logout</button></form>
</nav>
<main>
${body}
</main>
</body>
</html>`;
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
      const val = esc(String(item.data?.[key] ?? ""));
      const tag = TEXTAREA_FIELDS.has(key)
        ? `<textarea name="data_${esc(key)}">${val}</textarea>`
        : `<input type="text" name="data_${esc(key)}" value="${val}">`;
      return `<label>${esc(key)}</label>${tag}`;
    })
    .join("\n    ");

  return `<form method="post" action="/admin/collections/${name}/save">
    <input type="hidden" name="id" value="${item.id ?? ""}">
    <div class="row">
      <div><label>Slug</label><input type="text" name="slug" value="${esc(item.slug ?? "")}"></div>
      <div><label>Sort order</label><input type="number" name="sort_order" value="${item.sort_order ?? 0}"></div>
    </div>
    <label>Image (URL)</label>
    <input type="text" name="image" value="${esc(item.image ?? "")}">
    <label>Status</label>
    <select name="status">
      <option value="published"${item.status !== "hidden" ? " selected" : ""}>Published</option>
      <option value="hidden"${item.status === "hidden" ? " selected" : ""}>Hidden</option>
    </select>
    <h2>Fields</h2>
    ${fieldInputs}
    <p><button type="submit">Save</button> <a class="btn ghost" href="/admin/collections/${name}">Cancel</a></p>
  </form>`;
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
  return `<form method="post" action="/admin/blog/save">
    <input type="hidden" name="id" value="${post.id ?? ""}">
    <label>Title</label>
    <input type="text" name="title" value="${esc(post.title ?? "")}" required>
    <label>Slug (blank = auto from title)</label>
    <input type="text" name="slug" value="${esc(post.slug ?? "")}">
    <label>Excerpt</label>
    <textarea name="excerpt">${esc(post.excerpt ?? "")}</textarea>
    <label>Body</label>
    <textarea name="body" style="min-height:14rem">${esc(post.body ?? "")}</textarea>
    <div class="row">
      <div><label>Image (URL)</label><input type="text" name="image" value="${esc(post.image ?? "")}"></div>
      <div><label>Author</label><input type="text" name="author" value="${esc(post.author ?? "")}"></div>
    </div>
    <div class="row">
      <div><label>Category</label><input type="text" name="category" value="${esc(post.category ?? "")}"></div>
      <div><label>Date label</label><input type="text" name="date_label" value="${esc(post.date_label ?? "")}"></div>
    </div>
    <label>Status</label>
    <select name="status">
      <option value="draft"${post.status !== "published" ? " selected" : ""}>Draft</option>
      <option value="published"${post.status === "published" ? " selected" : ""}>Published</option>
    </select>
    <p><button type="submit">Save</button> <a class="btn ghost" href="/admin/blog">Cancel</a></p>
  </form>`;
}

export function registerAdminCollections(app: Hono<{ Bindings: Env }>) {
  // ---- collections: overview --------------------------------------------

  app.get("/admin/collections", async (c) => {
    const { results } = await c.env.DB.prepare(
      "SELECT collection, COUNT(*) as cnt FROM collection_items WHERE status != 'archived' GROUP BY collection",
    ).all<{ collection: string; cnt: number }>();
    const counts = new Map(results.map((r) => [r.collection, r.cnt]));

    const rows = COLLECTIONS.map(
      (name) =>
        `<tr><td>${esc(name)}</td><td>${counts.get(name) ?? 0}</td><td><a class="btn" href="/admin/collections/${name}">Open</a></td></tr>`,
    ).join("\n");

    const body = `<h1>Collections</h1>
    <table><thead><tr><th>Collection</th><th>Items</th><th></th></tr></thead>
    <tbody>${rows}</tbody></table>`;
    return c.html(shell("collections", "Collections", body));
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
        return `<tr>
      <td>${esc(title)}</td>
      <td><span class="status">${esc(r.status)}</span></td>
      <td class="actions">
        <a class="btn ghost" href="/admin/collections/${name}/${r.id}/edit">Edit</a>
        <form method="post" action="/admin/collections/${name}/${r.id}/delete" onsubmit="return confirm('Delete this item?')">
          <button type="submit" class="danger">Delete</button>
        </form>
      </td>
    </tr>`;
      })
      .join("\n");

    const body = `<p class="crumb"><a href="/admin/collections">&larr; Collections</a></p>
    <h1>${esc(name)}</h1>
    <p><a class="btn" href="/admin/collections/${name}/new">Add new</a></p>
    <table><thead><tr><th>Title</th><th>Status</th><th></th></tr></thead>
    <tbody>${rows || `<tr><td colspan="3">No items yet.</td></tr>`}</tbody></table>`;
    return c.html(shell("collections", name, body));
  });

  // ---- collections: new / edit forms ------------------------------------

  app.get("/admin/collections/:name/new", (c) => {
    const name = c.req.param("name");
    if (!isCollection(name)) return c.notFound();
    const body = `<p class="crumb"><a href="/admin/collections/${name}">&larr; ${esc(name)}</a></p>
    <h1>New ${esc(name)} item</h1>
    ${collectionForm(name, {})}`;
    return c.html(shell("collections", `New ${name}`, body));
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
    const body = `<p class="crumb"><a href="/admin/collections/${name}">&larr; ${esc(name)}</a></p>
    <h1>Edit ${esc(name)} item</h1>
    ${collectionForm(name, item)}`;
    return c.html(shell("collections", `Edit ${name}`, body));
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

    const data: Record<string, string> = {};
    for (const [key, value] of Object.entries(body)) {
      if (key.startsWith("data_") && typeof value === "string") data[key.slice(5)] = value;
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
      <td><span class="status">${esc(r.status)}</span></td>
      <td class="actions">
        <a class="btn ghost" href="/admin/blog/${r.id}/edit">Edit</a>
        <form method="post" action="/admin/blog/${r.id}/delete" onsubmit="return confirm('Delete this post?')">
          <button type="submit" class="danger">Delete</button>
        </form>
      </td>
    </tr>`,
      )
      .join("\n");

    const body = `<h1>Blog posts</h1>
    <p><a class="btn" href="/admin/blog/new">Add new</a> <a class="btn ghost" href="/admin/comments">Comments</a></p>
    <table><thead><tr><th>Title</th><th>Status</th><th></th></tr></thead>
    <tbody>${rows || `<tr><td colspan="3">No posts yet.</td></tr>`}</tbody></table>`;
    return c.html(shell("blog", "Blog", body));
  });

  // ---- blog: new / edit forms ---------------------------------------------

  app.get("/admin/blog/new", (c) => {
    const body = `<h1>New post</h1>${blogForm({})}`;
    return c.html(shell("blog", "New post", body));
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

    const body = `<h1>Edit post</h1>${blogForm(row)}`;
    return c.html(shell("blog", "Edit post", body));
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
      <td><span class="status">${esc(r.status)}</span></td>
      <td class="actions">
        <form method="post" action="/admin/comments/${r.id}/approve"><button type="submit">Approve</button></form>
        <form method="post" action="/admin/comments/${r.id}/spam"><button type="submit" class="danger">Spam</button></form>
      </td>
    </tr>`,
      )
      .join("\n");

    const body = `<h1>Comments</h1>
    <table><thead><tr><th>Name</th><th>Comment</th><th>Status</th><th></th></tr></thead>
    <tbody>${rows || `<tr><td colspan="4">No comments yet.</td></tr>`}</tbody></table>`;
    return c.html(shell("blog", "Comments", body));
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
