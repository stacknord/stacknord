import { Hono } from "hono";
import type { Env } from "./env";
import { registerPages } from "./routes/pages";
import { registerDetail } from "./routes/detail";
import { registerApi } from "./routes/api";
import { registerAdmin } from "./routes/admin";
import { registerAdminContent } from "./routes/admin-content";
import { registerAdminCollections } from "./routes/admin-collections";
import { registerAdminLeads } from "./routes/admin-leads";
import { registerAdminInline } from "./routes/admin-inline";
import { registerAdminPages } from "./routes/admin-pages";
import { registerMedia } from "./routes/media";
import { registerAdminInstagram } from "./routes/admin-instagram";
import { getAuth, refreshToken, syncNow } from "./lib/instagram";
import { securityHeaders } from "./lib/security-headers";

const app = new Hono<{ Bindings: Env }>();

// Must be registered before any route so it wraps every response,
// static assets and the 404 fallback included.
app.use("*", securityHeaders);

app.get("/api/health", (c) => c.json({ ok: true }));
registerPages(app);
// /blog/:slug only matches paths with a slug segment - registerPages' exact
// "/blog" (list) route above always wins for the bare path, no collision.
registerDetail(app);
registerApi(app);
registerAdmin(app);
registerAdminContent(app);
registerAdminCollections(app);
registerAdminLeads(app);
registerAdminInline(app);
registerAdminPages(app);
registerMedia(app);
registerAdminInstagram(app);

// Non-page, non-API requests → static assets (css/js/img/fonts).
// If the asset 404s and the client wants HTML, serve a friendly 404 page.
app.all("*", async (c) => {
  const res = await c.env.ASSETS.fetch(c.req.raw);
  if (res.status === 404 && (c.req.header("accept") || "").includes("text/html")) {
    return c.html(
      `<!doctype html><meta charset="utf-8"><title>Page not found · StackNord</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;min-height:100vh;margin:0;display:flex;align-items:center;justify-content:center;background:#0f172a;color:#e2e8f0;text-align:center}a{color:#818cf8;text-decoration:none}a:hover{text-decoration:underline}h1{font-size:72px;margin:0}</style>
<div><h1>404</h1><p>Sorry, this page doesn't exist.</p><p><a href="/">&larr; Back to home</a></p></div>`,
      404,
    );
  }
  return res;
});

/**
 * Cron handler - the Instagram auto-feed's engine.
 *
 * Instagram publishes NO webhook for "a post was created" (its webhook fields
 * are comments/messages/mentions/story_insights only), so polling is the only
 * way to notice one. Two schedules share this handler:
 *
 *   *\/5 * * * *   pull new posts + mirror a few images into R2
 *   0 4 * * 1      roll the 60-day access token forward (no-op until it's
 *                  within ~10 days of expiring)
 *
 * Nothing here is allowed to throw: an unhandled rejection in a scheduled
 * handler is invisible to the client, so every failure is caught and written
 * to instagram_auth.last_error, which the admin panel renders as a banner.
 */
async function scheduled(_controller: ScheduledController, env: Env): Promise<void> {
  // Not connected yet -> no work, and no noisy errors in the logs.
  const auth = await getAuth(env).catch(() => null);
  if (!auth) return;

  // Deliberately NOT branching on controller.cron. Matching the weekly
  // schedule by exact string ("0 4 * * 1") means any later edit to that string
  // in wrangler.jsonc - a timezone tweak, "MON" instead of "1" - silently
  // stops the token ever being refreshed, and the only symptom is the feed
  // freezing 60 days later. refreshToken() already no-ops until the token is
  // within its refresh window, so calling it every run costs one D1 read and
  // removes the coupling entirely. The weekly cron stays as belt-and-braces.
  try {
    await refreshToken(env);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await env.DB.prepare("UPDATE instagram_auth SET last_error=? WHERE id=1")
      .bind(`Token refresh failed: ${msg}`.slice(0, 500))
      .run()
      .catch(() => {});
  }

  // syncNow() already records its own failures in last_error.
  await syncNow(env);
}

export default {
  fetch: app.fetch,
  scheduled,
} satisfies ExportedHandler<Env>;
