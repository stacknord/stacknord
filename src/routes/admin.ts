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
import { adminLayout, esc } from "../lib/admin-ui";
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
  body { display: flex; align-items: center; justify-content: center; min-height: 100vh; }
  .login-card { width: 100%; max-width: 360px; }
  .login-card h1 { margin: 0 0 4px; font-size: 20px; }
  .login-card .sub { color: var(--muted); font-size: 13px; margin: 0 0 20px; }
</style>
</head>
<body>
<div class="card login-card">
  <h1>\u{2699}\u{FE0F} StackNord</h1>
  <p class="sub">Admin panel login</p>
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

// Dashboard tiles: every href is a real route (the old dashboard linked all
// six sections to "#" - dead buttons). "Edit Website" is the primary tile,
// it's the main entry point into inline on-page editing.
function dashboardBody(): string {
  const tiles: Array<{ href: string; blank?: boolean; primary?: boolean; ic: string; t: string; d: string }> = [
    { href: "/", blank: true, primary: true, ic: "\u{270F}\u{FE0F}", t: "Edit Website", d: "Click any text or image on the live site to edit it" },
    { href: "/admin/content", ic: "\u{1F4DD}", t: "Content", d: "Edit page text & images" },
    { href: "/admin/collections", ic: "\u{1F4E6}", t: "Collections", d: "Services, projects, team, etc." },
    { href: "/admin/blog", ic: "\u{270D}\u{FE0F}", t: "Blog", d: "Write & manage posts" },
    { href: "/admin/media", ic: "\u{1F5BC}\u{FE0F}", t: "Media", d: "Upload images" },
    { href: "/admin/leads", ic: "\u{1F4E5}", t: "Leads", d: "Form submissions" },
    { href: "/admin/settings", ic: "\u{2699}\u{FE0F}", t: "Settings", d: "Site & account settings" },
  ];
  const cards = tiles
    .map(
      (x) =>
        `<a class="tile${x.primary ? " primary" : ""}" href="${x.href}"${x.blank ? ' target="_blank"' : ""}>` +
        `<span class="ic">${x.ic}</span><div class="t">${esc(x.t)}</div><div class="d">${esc(x.d)}</div></a>`,
    )
    .join("");
  return `<div class="tiles">${cards}</div>`;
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
    // Guaranteed non-null: the /admin/* middleware above already redirected
    // away any request without a valid session before this handler runs.
    const session = await requireAuth(c);
    const username = typeof session?.u === "string" ? session.u : "admin";
    return c.html(adminLayout("dashboard", "Dashboard", dashboardBody()));
  });

  app.post("/admin/logout", (c) => {
    deleteCookie(c, COOKIE_NAME, { path: "/" });
    return c.redirect("/admin/login", 302);
  });
}
