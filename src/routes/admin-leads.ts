// Admin leads inbox + subscriber list/export + read-only settings info.
//
// PONYTAIL: no separate auth here - these routes ride the existing
// `/admin/*` guard middleware registered by registerAdmin(app) (same Hono
// app instance, wildcard path match covers whatever gets registered on it,
// in either order). This file only owns rendering + the DB reads/writes
// listed in its own routes.
//
// SECURITY: submissions/subscribers rows are PUBLIC-SUBMITTED, untrusted
// data (any site visitor can fill the contact/quote/subscribe forms). Every
// value read from those tables is passed through esc() before landing in
// HTML here - this is the one place that untrusted input reaches the admin
// UI, so escaping is strict and applied to every field, not just the
// obviously-freeform ones (message/name), on the assumption that a
// "structured" field (email, phone, freight_type) is just as attacker-
// controlled as message is.
import type { Hono } from "hono";
import type { Env } from "../env";
import { esc } from "../lib/collections";

type SubmissionRow = {
  id: number;
  form_type: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  departure: string | null;
  destination: string | null;
  weight: string | null;
  freight_type: string | null;
  message: string | null;
  status: string;
  created_at: number | null;
};

type SubscriberRow = {
  id: number;
  email: string;
  status: string;
  created_at: number | null;
};

const NAV: Array<[string, string]> = [
  ["Dashboard", "/admin"],
  ["Content", "/admin/content"],
  ["Collections", "/admin/collections"],
  ["Blog", "/admin/blog"],
  ["Leads", "/admin/leads"],
  ["Subscribers", "/admin/subscribers"],
  ["Settings", "/admin/settings"],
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
  nav { display: flex; gap: 1rem; align-items: center; padding: 1rem 2rem; border-bottom: 1px solid #1e293b; flex-wrap: wrap; }
  nav a { color: #94a3b8; text-decoration: none; font-size: .9rem; }
  nav a.active { color: #e2e8f0; font-weight: 600; }
  nav form { margin: 0 0 0 auto; }
  nav button { padding: .35rem .8rem; border: none; border-radius: 6px; background: #334155; color: #e2e8f0; cursor: pointer; font-size: .85rem; }
  nav button:hover { background: #475569; }
  main { padding: 2rem; max-width: 1100px; margin: 0 auto; }
  h1 { font-size: 1.2rem; margin: 0 0 1rem; }
  table { width: 100%; border-collapse: collapse; font-size: .85rem; }
  th, td { text-align: left; padding: .6rem .5rem; border-bottom: 1px solid #1e293b; vertical-align: top; }
  th { color: #94a3b8; font-weight: 600; }
  tr.new { background: #16213a; }
  .badge { display: inline-block; padding: .15rem .5rem; border-radius: 4px; font-size: .75rem; font-weight: 600; }
  .badge.new { background: #2563eb; color: #fff; }
  .badge.read { background: #334155; color: #94a3b8; }
  .msg { max-width: 280px; white-space: pre-wrap; word-break: break-word; }
  .msg .quote-fields { margin-top: .4rem; color: #94a3b8; font-size: .8rem; }
  button.mark { padding: .3rem .6rem; border: none; border-radius: 6px; background: #334155; color: #e2e8f0; cursor: pointer; font-size: .8rem; }
  button.mark:hover { background: #475569; }
  a.dl { color: #60a5fa; }
  .empty { color: #94a3b8; padding: 1rem 0; }
  .note { color: #94a3b8; font-size: .85rem; margin-top: 1rem; max-width: 60ch; }
  dl { display: grid; grid-template-columns: 180px 1fr; gap: .5rem 1rem; font-size: .9rem; }
  dt { color: #94a3b8; }
  dd { margin: 0; }
  code { background: #1e293b; padding: .1rem .35rem; border-radius: 4px; }
</style>
</head>
<body>
<nav>
  ${NAV.map(([label, href]) => `<a class="${href === active ? "active" : ""}" href="${href}">${esc(label)}</a>`).join("\n  ")}
  <form method="post" action="/admin/logout"><button type="submit">Logout</button></form>
</nav>
<main>
${body}
</main>
</body>
</html>`;
}

// ---- date formatting ----------------------------------------------------

function fmtDate(ts: number | null): string {
  if (typeof ts !== "number" || !Number.isFinite(ts)) return "-";
  return new Date(ts).toISOString().replace("T", " ").slice(0, 16);
}

// ---- leads inbox ---------------------------------------------------------

function leadRow(r: SubmissionRow): string {
  const quoteFields =
    r.form_type === "quote"
      ? `<div class="quote-fields">
           <div>Departure: ${esc(r.departure || "-")}</div>
           <div>Destination: ${esc(r.destination || "-")}</div>
           <div>Weight: ${esc(r.weight || "-")}</div>
           <div>Freight type: ${esc(r.freight_type || "-")}</div>
         </div>`
      : "";
  const badge =
    r.status === "new" ? `<span class="badge new">new</span>` : `<span class="badge read">${esc(r.status)}</span>`;
  // id is the numeric DB primary key (not user-submitted text) - safe to
  // interpolate directly into the form action, unlike every other field here.
  const action =
    r.status === "new"
      ? `<form method="post" action="/admin/leads/${r.id}/read" style="margin:0;"><button class="mark" type="submit">Mark read</button></form>`
      : "";
  return `<tr class="${r.status === "new" ? "new" : ""}">
    <td>${esc(fmtDate(r.created_at))}</td>
    <td>${esc(r.form_type)}</td>
    <td>${esc(r.name || "-")}</td>
    <td>${esc(r.email || "-")}</td>
    <td>${esc(r.phone || "-")}</td>
    <td class="msg">${esc(r.message || "-")}${quoteFields}</td>
    <td>${badge}</td>
    <td>${action}</td>
  </tr>`;
}

function leadsPage(rows: SubmissionRow[]): string {
  const body =
    rows.length === 0
      ? `<h1>Leads</h1><p class="empty">No submissions yet.</p>`
      : `<h1>Leads</h1>
<table>
  <thead><tr><th>Date</th><th>Type</th><th>Name</th><th>Email</th><th>Phone</th><th>Message</th><th>Status</th><th></th></tr></thead>
  <tbody>
    ${rows.map(leadRow).join("\n    ")}
  </tbody>
</table>`;
  return shell("/admin/leads", "Leads", body);
}

// ---- subscribers -----------------------------------------------------------

function subscriberRow(r: SubscriberRow): string {
  return `<tr>
    <td>${esc(r.email)}</td>
    <td>${esc(fmtDate(r.created_at))}</td>
    <td>${esc(r.status)}</td>
  </tr>`;
}

function subscribersPage(rows: SubscriberRow[]): string {
  const table =
    rows.length === 0
      ? `<p class="empty">No subscribers yet.</p>`
      : `<table>
  <thead><tr><th>Email</th><th>Date</th><th>Status</th></tr></thead>
  <tbody>
    ${rows.map(subscriberRow).join("\n    ")}
  </tbody>
</table>`;
  const body = `<h1>Subscribers</h1>
<p><a class="dl" href="/admin/subscribers.csv">Download CSV</a></p>
${table}`;
  return shell("/admin/subscribers", "Subscribers", body);
}

// CSV-injection guard (separate from HTML esc() above): a value starting
// with = + - @ is interpreted as a formula by Excel/Sheets when the CSV is
// opened - subscriber emails are public-submitted, so a value like
// `=1+1` or `@SUM(...)` typed into the subscribe form must not execute as a
// formula for whoever opens this export. Prefixing with a single quote
// neutralizes that without changing the visible value in any CSV reader.
function csvField(v: string): string {
  const safe = /^[=+\-@]/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
}

function subscribersCsv(emails: string[]): string {
  return ["email", ...emails.map(csvField)].join("\r\n") + "\r\n";
}

// ---- settings (read-only) ---------------------------------------------

function settingsPage(env: Env): string {
  const body = `<h1>Settings</h1>
<dl>
  <dt>Admin username</dt><dd>${esc(env.ADMIN_USERNAME || "-")}</dd>
  <dt>Lead-notify email</dt><dd>${esc(env.LEAD_EMAIL || "-")}</dd>
</dl>
<p class="note">To change password: re-run <code>scripts/gen-admin-hash.mjs &lt;newpw&gt;</code> and set the
<code>ADMIN_PASSWORD_HASH</code> secret (<code>wrangler secret put</code>) - runtime change coming later.</p>`;
  return shell("/admin/settings", "Settings", body);
}

export function registerAdminLeads(app: Hono<{ Bindings: Env }>) {
  app.get("/admin/leads", async (c) => {
    const { results } = await c.env.DB.prepare(
      "SELECT id,form_type,name,email,phone,departure,destination,weight,freight_type,message,status,created_at " +
        "FROM submissions ORDER BY id DESC",
    ).all<SubmissionRow>();
    return c.html(leadsPage(results));
  });

  app.post("/admin/leads/:id/read", async (c) => {
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id)) return c.text("bad id", 400);
    await c.env.DB.prepare("UPDATE submissions SET status='read' WHERE id=?").bind(id).run();
    return c.redirect("/admin/leads", 302);
  });

  app.get("/admin/subscribers", async (c) => {
    const { results } = await c.env.DB.prepare("SELECT id,email,status,created_at FROM subscribers ORDER BY id DESC").all<SubscriberRow>();
    return c.html(subscribersPage(results));
  });

  // Active-only: an email that unsubscribed must not end up back in a
  // marketing CSV that gets imported into a mailer - the list page above
  // still shows every row (incl. unsub'd) so the admin can see the full
  // picture, but the export itself is scoped to who's actually opted in.
  app.get("/admin/subscribers.csv", async (c) => {
    const { results } = await c.env.DB.prepare("SELECT email FROM subscribers WHERE status='active' ORDER BY id DESC").all<{
      email: string;
    }>();
    return c.text(subscribersCsv(results.map((r) => r.email)), 200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="subscribers.csv"',
    });
  });

  app.get("/admin/settings", (c) => c.html(settingsPage(c.env)));
}
