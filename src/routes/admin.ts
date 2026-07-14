// Admin auth: login form, session cookie, route guard, dashboard shell.
//
// SECURITY-CRITICAL: kept in plain, unambiguous prose (see src/lib/auth.ts
// for the crypto itself). This file only wires that crypto into HTTP
// request/response handling - no additional cryptographic decisions live
// here.
//
// Design: PONYTAIL - stateless signed cookie, no session store, no auth
// library, no D1 lookup on every request. The cookie *is* the session; its
// HMAC signature is what makes it trustworthy.
import type { Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Env } from "../env";
import { adminLayout, esc, icon } from "../lib/admin-ui";
import { currentAdminHash, signSession, verifyPassword, verifySession } from "../lib/auth";

const COOKIE_NAME = "sn_admin";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60; // mirrors SESSION_TTL_MS, in seconds for the cookie

// Pre-auth page: deliberately NOT adminLayout (no sidebar to guard yet) - a
// small centered card on the same admin.css tokens so it still reads as one
// product with the rest of the panel.
function loginPage(error?: string): string {
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Admin Login \u{00B7} StackNord</title>
<link rel="stylesheet" href="/assets/css/admin.css">
<style>
  body { display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 20px; }
  .login-card { width: 100%; max-width: 380px; padding: 28px 30px 30px; }
  .login-logo { display: flex; justify-content: center; margin-bottom: 14px; }
  .login-logo span { display: inline-flex; align-items: center; justify-content: center; width: 50px; height: 50px; border-radius: 13px; background: linear-gradient(135deg, var(--brand), var(--brand-2)); color: #fff; box-shadow: 0 4px 16px rgba(79, 70, 229, 0.4); }
  .login-logo .ic { width: 27px; height: 27px; }
  .login-card h1 { margin: 0 0 4px; font-size: 21px; text-align: center; }
  .login-card .sub { color: var(--muted); font-size: 13.5px; margin: 0 0 22px; text-align: center; }
</style>
</head>
<body>
<div class="card login-card">
  <div class="login-logo"><span>${icon("brand")}</span></div>
  <h1>StackNord</h1>
  <p class="sub">Sign in to your admin panel</p>
  ${error ? `<div class="banner err">${esc(error)}</div>` : ""}
  <form method="post" action="/admin/login" autocomplete="off">
    <div class="form-group">
      <label for="username">Username</label>
      <input type="text" id="username" name="username" autofocus required>
    </div>
    <div class="form-group">
      <label for="password">Password</label>
      <input type="password" id="password" name="password" required>
    </div>
    <button type="submit" class="btn btn-primary" style="width:100%">Log in</button>
  </form>
</div>
</body>
</html>`;
}

// A recent enquiry shown in the dashboard preview (read-only, never edited here).
type RecentLead = { form_type: string; name: string | null; email: string | null; message: string | null; created_at: number | null };

function shortDate(ts: number | null): string {
  if (typeof ts !== "number" || !Number.isFinite(ts)) return "";
  return new Date(ts).toISOString().slice(0, 10);
}

// Dashboard: a big "Edit your website" call-to-action (the client's main entry
// point into on-page editing), a grid of quick-access tiles (every href is a
// real route), and a preview of the latest enquiries so new leads are visible
// the moment the owner signs in.
function dashboardBody(recent: RecentLead[]): string {
  const cta = `<section class="hero-cta">
    <span class="hero-ic">${icon("editsite")}</span>
    <div class="hero-body">
      <h2>Edit your website</h2>
      <p>Open your live site in a new tab, then click any text or image to change it. This is how you'll update most of your content — no technical steps.</p>
    </div>
    <a class="btn" href="/" target="_blank" rel="noopener">${icon("viewsite")}<span>Open my website</span></a>
  </section>`;

  const tiles: Array<{ href: string; ic: string; t: string; d: string }> = [
    { href: "/admin/leads", ic: "enquiries", t: "Enquiries", d: "Messages from your forms" },
    { href: "/admin/blog", ic: "blog", t: "Blog", d: "Write & manage posts" },
    { href: "/admin/media", ic: "media", t: "Media", d: "Upload images & brochure" },
    { href: "/admin/content", ic: "content", t: "Content", d: "Edit page text & images" },
    { href: "/admin/collections", ic: "collections", t: "Collections", d: "Services, projects, team" },
    { href: "/admin/settings", ic: "password", t: "Change Password", d: "Update your login" },
  ];
  const tileHtml = tiles
    .map(
      (x) =>
        `<a class="tile" href="${x.href}"><span class="tile-ic">${icon(x.ic)}</span>` +
        `<div class="t">${esc(x.t)}</div><div class="d">${esc(x.d)}</div></a>`,
    )
    .join("");

  const rows = recent
    .map((r) => {
      const who = esc(r.name || r.email || "Someone");
      const snippet = esc((r.message || "").slice(0, 80)) || `New ${esc(r.form_type)} enquiry`;
      return `<div class="mini-row">
      <span class="pill">${esc(r.form_type)}</span>
      <div class="mr-main"><div class="mr-name">${who}</div><div class="mr-sub">${snippet}</div></div>
      <div class="mr-date">${esc(shortDate(r.created_at))}</div>
    </div>`;
    })
    .join("");
  const recentCard = `<div class="card">
    <h2>${icon("enquiries")}<span>Recent enquiries</span></h2>
    ${rows ? `<div class="mini-list">${rows}</div>` : `<p class="empty">No enquiries yet. When someone fills in a form on your website, it will appear here.</p>`}
    <div class="btn-bar" style="margin-top:14px"><a class="btn btn-sm" href="/admin/leads">View all enquiries</a></div>
  </div>`;

  return `${cta}
  <p class="section-title">Manage</p>
  <div class="tiles">${tileHtml}</div>
  <p class="section-title">Latest activity</p>
  ${recentCard}`;
}

// Reads the `sn_admin` cookie and verifies it. Returns the decoded session
// payload when the cookie is present, correctly signed, and unexpired;
// returns `null` for anything else (missing cookie, tampered token,
// expired token, or a Worker deployed without SESSION_SECRET configured -
// fails closed rather than treating a missing secret as "no signature
// required").
async function requireAuth(c: Context<{ Bindings: Env }>): Promise<Record<string, unknown> | null> {
  const secret = c.env.SESSION_SECRET;
  if (!secret) return null;
  const token = getCookie(c, COOKIE_NAME);
  if (!token) return null;
  return verifySession(token, secret);
}

export function registerAdmin(app: Hono<{ Bindings: Env }>) {
  // Route guard: every /admin/* request must carry a valid session, or it
  // is bounced to /admin/login - except the two entry/exit routes, login
  // and logout, which must always be reachable regardless of auth state
  // (logout in particular has to work even when the existing cookie is
  // missing or already expired, or a stale cookie could never be cleared).
  // Runs before any protected handler below (and before any future
  // /admin/* route).
  app.use("/admin/*", async (c, next) => {
    if (c.req.path === "/admin/login" || c.req.path === "/admin/logout") return next();
    const session = await requireAuth(c);
    if (!session) return c.redirect("/admin/login", 302);
    return next();
  });

  app.get("/admin/login", (c) => c.html(loginPage()));

  app.post("/admin/login", async (c) => {
    const body = await c.req.parseBody();
    const username = typeof body.username === "string" ? body.username : "";
    const password = typeof body.password === "string" ? body.password : "";

    const { ADMIN_USERNAME, SESSION_SECRET } = c.env;
    if (!ADMIN_USERNAME || !SESSION_SECRET) {
      // Fails closed: an unconfigured admin login must not be treated as an
      // "always fails, so it's safe" no-op - surface it loudly instead of
      // silently rejecting every login attempt with a generic message.
      return c.html(loginPage("Admin login is not configured."), 500);
    }

    // currentAdminHash() prefers a D1-stored hash (set by the in-app
    // "Change password" flow) and falls back to the ADMIN_PASSWORD_HASH
    // bootstrap secret - see src/lib/auth.ts. A missing result here means
    // neither exists, which is the same "not configured" case as above.
    const hash = await currentAdminHash(c.env);
    if (!hash) {
      return c.html(loginPage("Admin login is not configured."), 500);
    }

    const validUsername = username === ADMIN_USERNAME;
    const validPassword = await verifyPassword(password, hash);
    if (!validUsername || !validPassword) {
      return c.html(loginPage("Invalid credentials"), 401);
    }

    const token = await signSession({ u: username, exp: Date.now() + SESSION_TTL_MS }, SESSION_SECRET);
    setCookie(c, COOKIE_NAME, token, {
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
      path: "/",
      maxAge: COOKIE_MAX_AGE_SECONDS,
    });
    return c.redirect("/admin", 302);
  });

  app.get("/admin", async (c) => {
    // Guaranteed reachable only with a valid session: the /admin/* middleware
    // above already redirected away any request without one before this runs.
    // The recent-enquiries preview is a best-effort read - if it ever fails it
    // must not take the whole dashboard down, so it falls back to an empty list.
    let recent: RecentLead[] = [];
    try {
      const { results } = await c.env.DB.prepare(
        "SELECT form_type,name,email,message,created_at FROM submissions ORDER BY id DESC LIMIT 5",
      ).all<RecentLead>();
      recent = results;
    } catch {
      recent = [];
    }
    return c.html(adminLayout("dashboard", "Dashboard", dashboardBody(recent)));
  });

  app.post("/admin/logout", (c) => {
    deleteCookie(c, COOKIE_NAME, { path: "/" });
    return c.redirect("/admin/login", 302);
  });
}
