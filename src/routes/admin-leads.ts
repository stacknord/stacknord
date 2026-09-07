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
import { adminLayout } from "../lib/admin-ui";
import { currentAdminHash, hashPassword, setAdminPassword, verifyPassword } from "../lib/auth";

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

// ---- date formatting ----------------------------------------------------

function fmtDate(ts: number | null): string {
  if (typeof ts !== "number" || !Number.isFinite(ts)) return "-";
  return new Date(ts).toISOString().replace("T", " ").slice(0, 16);
}

// ---- leads inbox ---------------------------------------------------------

function leadRow(r: SubmissionRow): string {
  const quoteFields =
    r.form_type === "quote"
      ? `<div class="muted">Departure: ${esc(r.departure || "-")} &middot; Destination: ${esc(r.destination || "-")} &middot; Weight: ${esc(r.weight || "-")} &middot; Freight: ${esc(r.freight_type || "-")}</div>`
      : "";
  const statusBadge =
    r.status === "new"
      ? `<span class="badge badge-new">new</span>`
      : `<span class="badge badge-read">${esc(r.status)}</span>`;
  // id is the numeric DB primary key (not user-submitted text) - safe to
  // interpolate directly into the form action, unlike every other field here.
  const action =
    r.status === "new"
      ? `<form class="inline" method="post" action="/admin/leads/${r.id}/read"><button class="btn btn-sm" type="submit">Mark read</button></form>`
      : "";
  return `<tr>
    <td>${esc(fmtDate(r.created_at))}</td>
    <td><span class="pill">${esc(r.form_type)}</span></td>
    <td>${esc(r.name || "-")}</td>
    <td>${esc(r.email || "-")}</td>
    <td>${esc(r.phone || "-")}</td>
    <td>${esc(r.message || "-")}${quoteFields}</td>
    <td>${statusBadge}</td>
    <td>${action}</td>
  </tr>`;
}

function leadsPage(rows: SubmissionRow[]): string {
  // Subscribers has no sidebar nav entry of its own (shared NAV has no
  // "subscribers" key - it reuses the "leads" one), so this in-page link is
  // the only way to reach it now that the old local nav bar is gone.
  const subsLink = `<div class="btn-bar" style="margin-bottom:14px"><a class="btn" href="/admin/subscribers">View subscribers</a></div>`;
  const body =
    rows.length === 0
      ? `${subsLink}<div class="card"><p class="empty">No enquiries yet. When someone fills in a form on your website, their message will appear here.</p></div>`
      : `${subsLink}<div class="card table-wrap">
    <table class="table">
      <thead><tr><th>Date</th><th>Type</th><th>Name</th><th>Email</th><th>Phone</th><th>Message</th><th>Status</th><th></th></tr></thead>
      <tbody>${rows.map(leadRow).join("")}</tbody>
    </table>
  </div>`;
  return adminLayout("leads", "Enquiries", body);
}

// ---- subscribers -----------------------------------------------------------

function subscriberRow(r: SubscriberRow): string {
  const statusBadge =
    r.status === "active"
      ? `<span class="badge badge-active">${esc(r.status)}</span>`
      : `<span class="badge badge-unsub">${esc(r.status)}</span>`;
  return `<tr>
    <td>${esc(r.email)}</td>
    <td>${esc(fmtDate(r.created_at))}</td>
    <td>${statusBadge}</td>
  </tr>`;
}

function subscribersPage(rows: SubscriberRow[]): string {
  const table =
    rows.length === 0
      ? `<p class="empty">No subscribers yet.</p>`
      : `<div class="table-wrap">
    <table class="table">
      <thead><tr><th>Email</th><th>Date</th><th>Status</th></tr></thead>
      <tbody>${rows.map(subscriberRow).join("")}</tbody>
    </table>
  </div>`;
  const body = `<div class="card">
    <div class="btn-bar" style="margin-bottom:14px"><a class="btn" href="/admin/subscribers.csv">Download CSV</a></div>
    ${table}
  </div>`;
  return adminLayout("subscribers", "Subscribers", body);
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

// ---- settings ------------------------------------------------------------

// Maps a `?pwerr=<code>` query value (set by the redirect at the end of
// POST /admin/settings/password below) to the message shown in the error
// banner. An unrecognized code (shouldn't happen outside a hand-edited URL)
// falls back to a generic message rather than rendering the raw code.
function pwErrorMessage(code: string): string {
  switch (code) {
    case "current":
      return "Current password is incorrect.";
    case "short":
      return "New password must be at least 8 characters.";
    case "mismatch":
      return "New password and confirmation do not match.";
    default:
      return "Could not change password.";
  }
}

function settingsPage(env: Env, opts: { changed?: boolean; errCode?: string } = {}): string {
  const banner = opts.changed
    ? `<div class="banner">Password changed.</div>`
    : opts.errCode
      ? `<div class="banner err">${esc(pwErrorMessage(opts.errCode))}</div>`
      : "";
  const body = `<div class="card">
    <h2>Admin account</h2>
    <div class="form-group"><label>Username</label><input type="text" value="${esc(env.ADMIN_USERNAME || "-")}" readonly></div>
    <div class="form-group"><label>Enquiry notifications sent to</label><input type="text" value="${esc(env.LEAD_EMAIL || "-")}" readonly></div>
  </div>
  <div class="card">
    <h2>Change password</h2>
    ${banner}
    <form method="post" action="/admin/settings/password" autocomplete="off">
      <div class="form-group">
        <label for="current">Current password</label>
        <input type="password" id="current" name="current" autocomplete="current-password" required>
      </div>
      <div class="form-group">
        <label for="new">New password</label>
        <input type="password" id="new" name="new" autocomplete="new-password" minlength="8" required>
      </div>
      <div class="form-group">
        <label for="confirm">Confirm new password</label>
        <input type="password" id="confirm" name="confirm" autocomplete="new-password" minlength="8" required>
      </div>
      <button type="submit" class="btn btn-primary">Change password</button>
    </form>
  </div>`;
  return adminLayout("settings", "Settings", body);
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

  app.get("/admin/settings", (c) => {
    const changed = c.req.query("pwchanged") === "1";
    const errCode = c.req.query("pwerr");
    return c.html(settingsPage(c.env, { changed, errCode }));
  });

  // Change-password flow: verifies the submitted `current` password against
  // whichever hash is authoritative right now (currentAdminHash - D1 if the
  // admin has changed their password before, else the ADMIN_PASSWORD_HASH
  // bootstrap secret), then writes the new hash to D1 via setAdminPassword
  // so the *next* login and password change both pick it up. Every failure
  // path redirects back to the settings page with a `pwerr` code instead of
  // rendering the password back into the response - the password itself is
  // never logged, echoed, or included in the redirect URL.
  app.post("/admin/settings/password", async (c) => {
    const body = await c.req.parseBody();
    const current = typeof body.current === "string" ? body.current : "";
    const newPassword = typeof body.new === "string" ? body.new : "";
    const confirm = typeof body.confirm === "string" ? body.confirm : "";

    const hash = await currentAdminHash(c.env);
    const validCurrent = typeof hash === "string" && (await verifyPassword(current, hash));
    if (!validCurrent) {
      return c.redirect("/admin/settings?pwerr=current", 302);
    }
    if (newPassword.length < 8) {
      return c.redirect("/admin/settings?pwerr=short", 302);
    }
    if (newPassword !== confirm) {
      return c.redirect("/admin/settings?pwerr=mismatch", 302);
    }

    const username = c.env.ADMIN_USERNAME ?? "stacknord@gmail.com";
    await setAdminPassword(c.env, username, await hashPassword(newPassword));
    return c.redirect("/admin/settings?pwchanged=1", 302);
  });
}
