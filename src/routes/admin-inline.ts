// Inline-editor save endpoint: edit-mode.js (the WYSIWYG toolbar injected by
// editmode.ts onto public pages) posts here with the batch of pending edits
// when the admin clicks "Save changes".
//
// PONYTAIL: same blind-UPDATE shape as admin-content.ts's
// /admin/content/save (no diffing, no revision history) - only rows that
// already exist in `content` are touched; a key with no matching row (typo,
// stale tag) is silently skipped rather than inserted, and the skip count is
// reported back so the client can surface it if it wants to.
//
// Auth: rides the existing `/admin/*` guard middleware registered by
// registerAdmin(app) - this file adds no auth of its own.
import type { Hono } from "hono";
import type { Env } from "../env";
import { isSafeMediaUrl } from "../lib/gallery";

type Edit = { key: string; value: string };

function isEdit(v: unknown): v is Edit {
  return (
    typeof v === "object" &&
    v !== null &&
    typeof (v as Record<string, unknown>).key === "string" &&
    typeof (v as Record<string, unknown>).value === "string"
  );
}

type ItemEdit = { ref: string; value: string };

function isItemEdit(v: unknown): v is ItemEdit {
  return (
    typeof v === "object" &&
    v !== null &&
    typeof (v as Record<string, unknown>).ref === "string" &&
    typeof (v as Record<string, unknown>).value === "string"
  );
}

// blog_posts columns an inline card edit is allowed to touch - anything else
// (id, slug, status, published_at, ...) is rejected rather than written.
const BLOG_FIELD_WHITELIST = new Set(["title", "excerpt", "image", "body", "author", "category"]);

export function registerAdminInline(app: Hono<{ Bindings: Env }>) {
  app.post("/admin/inline-save", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ ok: false, error: "invalid JSON body" }, 400);
    }

    const edits = (body as { edits?: unknown } | null)?.edits;
    if (!Array.isArray(edits)) {
      return c.json({ ok: false, error: "edits must be an array" }, 400);
    }

    const now = Date.now();
    let count = 0;
    let skipped = 0;
    for (const raw of edits) {
      if (!isEdit(raw)) {
        skipped++;
        continue;
      }
      // UPSERT: existing rows get their value updated; a brand-new key (e.g.
      // hide.<key> from the hide-instead-of-delete feature) is inserted -
      // needed because those keys never had a seeded row to UPDATE.
      const result = await c.env.DB.prepare(
        "INSERT INTO content (key, value, type, updated_at) VALUES (?, ?, 'text', ?) " +
          "ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
      )
        .bind(raw.key, raw.value, now)
        .run();
      if (result.meta.changes > 0) count++;
      else skipped++;
    }

    return c.json({ ok: true, count, skipped });
  });

  // Save endpoint for the inline edit markers cards.ts renders onto DYNAMIC
  // collection cards (data-ci="<coll>:<id>:<field>" / data-ci-img="...:image")
  // - a sibling to /admin/inline-save above, which only ever touches the
  // static `content` table. Ref format is "<collection>:<id>:<field>" where
  // <collection> is either "blog_posts" (own table) or one of the
  // collection_items collection names (services, projects, team_members,
  // testimonials, sponsors, faq_items, branches) - field writes are
  // whitelisted so a crafted ref can't touch an arbitrary column/JSON key.
  app.post("/admin/inline-save-item", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ ok: false, error: "invalid JSON body" }, 400);
    }

    const edits = (body as { edits?: unknown } | null)?.edits;
    if (!Array.isArray(edits)) {
      return c.json({ ok: false, error: "edits must be an array" }, 400);
    }

    const now = Date.now();
    let count = 0;
    let skipped = 0;
    for (const raw of edits) {
      if (!isItemEdit(raw) || (await applyItemEdit(c.env, raw, now))) count++;
      else skipped++;
    }

    return c.json({ ok: true, count, skipped });
  });
}

/** Applies one `{ref, value}` item edit. Returns true iff a row was actually written. */
async function applyItemEdit(env: Env, edit: ItemEdit, now: number): Promise<boolean> {
  const parts = edit.ref.split(":");
  if (parts.length !== 3) return false;
  const [collection, idRaw, field] = parts;
  const id = Number(idRaw);
  if (!collection || !field || !Number.isInteger(id) || id <= 0) return false;

  if (collection === "blog_posts") {
    if (!BLOG_FIELD_WHITELIST.has(field)) return false;
    const result = await env.DB.prepare(`UPDATE blog_posts SET ${field}=?, updated_at=? WHERE id=?`)
      .bind(edit.value, now, id)
      .run();
    return result.meta.changes > 0;
  }

  const row = await env.DB.prepare("SELECT data FROM collection_items WHERE collection=? AND id=?")
    .bind(collection, id)
    .first<{ data: string }>();
  if (!row) return false;

  if (field === "image") {
    const result = await env.DB.prepare("UPDATE collection_items SET image=?, updated_at=? WHERE collection=? AND id=?")
      .bind(edit.value, now, collection, id)
      .run();
    return result.meta.changes > 0;
  }

  let data: Record<string, unknown>;
  try {
    const parsed = JSON.parse(row.data);
    data = parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    data = {};
  }
  // Indexed gallery write: "gallery.<n>". Deliberately narrow - ONLY the
  // gallery array, ONLY an existing index, ONLY a safe same-origin URL. No
  // key creation and no other dotted path, so this cannot be used to graft
  // arbitrary structure into the data blob.
  const idx = field.match(/^gallery\.(\d+)$/);
  if (idx) {
    if (!Array.isArray(data.gallery)) return false;
    const n = Number(idx[1]);
    if (!Number.isInteger(n) || n < 0 || n >= data.gallery.length) return false;
    if (!isSafeMediaUrl(edit.value)) return false;
    data.gallery[n] = edit.value;
    const result = await env.DB.prepare("UPDATE collection_items SET data=?, updated_at=? WHERE collection=? AND id=?")
      .bind(JSON.stringify(data), now, collection, id)
      .run();
    return result.meta.changes > 0;
  }

  // Only an already-present data key can be edited inline - blocks a crafted
  // ref from injecting a brand-new arbitrary JSON key.
  if (!Object.prototype.hasOwnProperty.call(data, field)) return false;

  data[field] = edit.value;
  const result = await env.DB.prepare("UPDATE collection_items SET data=?, updated_at=? WHERE collection=? AND id=?")
    .bind(JSON.stringify(data), now, collection, id)
    .run();
  return result.meta.changes > 0;
}
