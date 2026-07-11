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
registerMedia(app);

// Non-page, non-API requests → static assets (css/js/img/fonts).
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
