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

type Edit = { key: string; value: string };

function isEdit(v: unknown): v is Edit {
  return (
    typeof v === "object" &&
    v !== null &&
    typeof (v as Record<string, unknown>).key === "string" &&
    typeof (v as Record<string, unknown>).value === "string"
  );
}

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
      const result = await c.env.DB.prepare("UPDATE content SET value=?, updated_at=? WHERE key=?")
        .bind(raw.value, now, raw.key)
        .run();
      if (result.meta.changes > 0) count++;
      else skipped++; // key has no matching row - ignored, not inserted
    }

    return c.json({ ok: true, count, skipped });
  });
}
