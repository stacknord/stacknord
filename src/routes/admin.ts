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
import { esc } from "../lib/collections";
import { signSession, verifyPassword, verifySession } from "../lib/auth";

const COOKIE_NAME = "sn_admin";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60; // mirrors SESSION_TTL_MS, in seconds for the cookie

function loginPage(error?: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Admin Login - StackNord</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0;
         display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
  form { background: #1e293b; padding: 2.5rem; border-radius: 12px; width: 100%; max-width: 340px;
         box-shadow: 0 10px 30px rgba(0,0,0,.35); }
  h1 { font-size: 1.25rem; margin: 0 0 1.5rem; text-align: center; }
  label { display: block; font-size: .85rem; margin-bottom: .35rem; color: #94a3b8; }
  input { width: 100%; padding: .6rem .75rem; margin-bottom: 1rem; border-radius: 6px; border: 1px solid #334155;
          background: #0f172a; color: #e2e8f0; font-size: 1rem; }
  button { width: 100%; padding: .65rem; border: none; border-radius: 6px; background: #2563eb; color: #fff;
           font-size: 1rem; cursor: pointer; }
  button:hover { background: #1d4ed8; }
  .error { color: #f87171; font-size: .85rem; margin-bottom: 1rem; text-align: center; }
</style>
</head>
<body>
<form method="post" action="/admin/login" autocomplete="off">
  <h1>StackNord Admin</h1>
  ${error ? `<div class="error">${esc(error)}</div>` : ""}
  <label for="username">Username</label>
  <input type="text" id="username" name="username" autofocus required>
  <label for="password">Password</label>
  <input type="password" id="password" name="password" required>
  <button type="submit">Log in</button>
</form>
</body>
</html>`;
}

function dashboardPage(username: string): string {
  const sections: Array<[string, string]> = [
    ["Content", "#"],
    ["Collections", "#"],
    ["Blog", "#"],
    ["Leads", "#"],
    ["Pages", "#"],
    ["Settings", "#"],
  ];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Admin Dashboard - StackNord</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; }
  header { display: flex; justify-content: space-between; align-items: center; padding: 1.25rem 2rem;
           border-bottom: 1px solid #1e293b; }
  header h1 { font-size: 1.1rem; margin: 0; }
  .who { color: #94a3b8; font-size: .85rem; }
  main { padding: 2rem; max-width: 900px; margin: 0 auto; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 1rem; margin-top: 1.5rem; }
  .card { background: #1e293b; border-radius: 10px; padding: 1.5rem; text-decoration: none; color: #e2e8f0;
          font-weight: 600; text-align: center; }
  .card:hover { background: #334155; }
  button { padding: .5rem 1rem; border: none; border-radius: 6px; background: #334155; color: #e2e8f0; cursor: pointer; }
  button:hover { background: #475569; }
</style>
</head>
<body>
<header>
  <div>
    <h1>StackNord Admin</h1>
    <div class="who">Signed in as ${esc(username)}</div>
  </div>
  <form method="post" action="/admin/logout" style="margin:0;">
    <button type="submit">Logout</button>
  </form>
</header>
<main>
  <div class="grid">
    ${sections.map(([label, href]) => `<a class="card" href="${href}">${esc(label)}</a>`).join("\n    ")}
  </div>
</main>
</body>
</html>`;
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

    const { ADMIN_USERNAME, ADMIN_PASSWORD_HASH, SESSION_SECRET } = c.env;
    if (!ADMIN_USERNAME || !ADMIN_PASSWORD_HASH || !SESSION_SECRET) {
      // Fails closed: an unconfigured admin login must not be treated as an
      // "always fails, so it's safe" no-op - surface it loudly instead of
      // silently rejecting every login attempt with a generic message.
      return c.html(loginPage("Admin login is not configured."), 500);
    }

    const validUsername = username === ADMIN_USERNAME;
    const validPassword = await verifyPassword(password, ADMIN_PASSWORD_HASH);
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
    return c.html(dashboardPage(username));
  });

  app.post("/admin/logout", (c) => {
    deleteCookie(c, COOKIE_NAME, { path: "/" });
    return c.redirect("/admin/login", 302);
  });
}
