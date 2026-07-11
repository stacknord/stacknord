import type { Hono } from "hono";
import type { Env } from "../env";
import { sendMail } from "../lib/email";
import { esc } from "../lib/collections";

const EMAIL_RE = /^\S+@\S+\.\S+$/;

// ponytail: one shared body reader for all 4 routes - try JSON first (fetch()
// callers, admin/API clients), fall back to parseBody() for a plain HTML
// <form> post (application/x-www-form-urlencoded or multipart). No schema
// lib, just a plain object either way.
async function readBody(c: any): Promise<Record<string, any>> {
  const json = await c.req.json().catch(() => null);
  if (json && typeof json === "object") return json;
  return c.req.parseBody().catch(() => ({}));
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim();
}

export function registerApi(app: Hono<{ Bindings: Env }>) {
  app.post("/api/contact", async (c) => {
    const b = await readBody(c);
    const name = str(b.name) || [str(b.firstname), str(b.lastname)].filter(Boolean).join(" ");
    const email = str(b.email);
    const phone = str(b.phone);
    const message = str(b.message);

    if (!email || !EMAIL_RE.test(email)) return c.json({ ok: false, error: "invalid email" }, 400);
    if (!name) return c.json({ ok: false, error: "name required" }, 400);
    if (!message) return c.json({ ok: false, error: "message required" }, 400);

    await c.env.DB.prepare(
      `INSERT INTO submissions (form_type,name,email,phone,message,ip,status,created_at)
       VALUES ('contact',?,?,?,?,?,'new',?)`,
    )
      .bind(name, email, phone || null, message, c.req.header("cf-connecting-ip") || null, Date.now())
      .run();

    await sendMail(
      c.env,
      "New contact lead",
      `<p><b>Name:</b> ${esc(name)}</p><p><b>Email:</b> ${esc(email)}</p><p><b>Phone:</b> ${esc(phone)}</p><p><b>Message:</b> ${esc(message)}</p>`,
    );

    return c.json({ ok: true });
  });

  app.post("/api/quote", async (c) => {
    const b = await readBody(c);
    const name = str(b.yourname) || str(b.name);
    const email = str(b.email);
    const phone = str(b.phone);
    const departure = str(b.departure) || str(b.depature); // ponytail: theme form field is misspelled "depature" - accept both
    const destination = str(b.destination);
    const weight = str(b.weight);
    const freight_type = str(b.freight_type) || str(b["freight-type"]);
    const message = str(b.message);

    if (!email || !EMAIL_RE.test(email)) return c.json({ ok: false, error: "invalid email" }, 400);
    if (!name) return c.json({ ok: false, error: "name required" }, 400);

    await c.env.DB.prepare(
      `INSERT INTO submissions (form_type,name,email,phone,departure,destination,weight,freight_type,message,ip,status,created_at)
       VALUES ('quote',?,?,?,?,?,?,?,?,?,'new',?)`,
    )
      .bind(
        name,
        email,
        phone || null,
        departure || null,
        destination || null,
        weight || null,
        freight_type || null,
        message || null,
        c.req.header("cf-connecting-ip") || null,
        Date.now(),
      )
      .run();

    await sendMail(
      c.env,
      "New quote request",
      `<p><b>Name:</b> ${esc(name)}</p><p><b>Email:</b> ${esc(email)}</p><p><b>Phone:</b> ${esc(phone)}</p>` +
        `<p><b>Departure:</b> ${esc(departure)}</p><p><b>Destination:</b> ${esc(destination)}</p>` +
        `<p><b>Weight:</b> ${esc(weight)}</p><p><b>Freight type:</b> ${esc(freight_type)}</p>` +
        `<p><b>Message:</b> ${esc(message)}</p>`,
    );

    return c.json({ ok: true });
  });

  app.post("/api/subscribe", async (c) => {
    const b = await readBody(c);
    const email = str(b.email);
    if (!email || !EMAIL_RE.test(email)) return c.json({ ok: false, error: "invalid email" }, 400);

    // ponytail: OR IGNORE on the UNIQUE(email) index - a repeat subscribe is
    // not an error to the user, just a no-op.
    await c.env.DB.prepare(`INSERT OR IGNORE INTO subscribers (email,status,created_at) VALUES (?,'active',?)`)
      .bind(email, Date.now())
      .run();

    return c.json({ ok: true });
  });

  app.post("/api/comments", async (c) => {
    const b = await readBody(c);
    const name = str(b.name);
    const email = str(b.email);
    const comment = str(b.comment);
    const post_id = parseInt(str(b.post_id), 10);

    if (!email || !EMAIL_RE.test(email)) return c.json({ ok: false, error: "invalid email" }, 400);
    if (!name) return c.json({ ok: false, error: "name required" }, 400);
    if (!comment) return c.json({ ok: false, error: "comment required" }, 400);
    if (!Number.isFinite(post_id)) return c.json({ ok: false, error: "post_id required" }, 400);

    await c.env.DB.prepare(
      `INSERT INTO blog_comments (post_id,name,email,comment,status,created_at) VALUES (?,?,?,?,'pending',?)`,
    )
      .bind(post_id, name, email, comment, Date.now())
      .run();

    // ponytail: no email on comments - moderation queue is the admin inbox
    // (Phase 5), not an inbox ping per comment.
    return c.json({ ok: true, pending: true });
  });
}
