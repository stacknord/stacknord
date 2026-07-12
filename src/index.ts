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

const app = new Hono<{ Bindings: Env }>();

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

export default app;
