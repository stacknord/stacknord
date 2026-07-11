# StackNord Phase 1 — Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Get the existing StackNord theme running on Cloudflare Workers at clean URLs, with static assets served directly (free) and an empty D1 database carrying the full CMS schema — the foundation every later phase builds on.

**Architecture:** A Cloudflare Worker (Hono router) serves each page by returning that page's HTML template. The theme's CSS/JS/images live in `public/assets/` and are served directly by Cloudflare Static Assets without invoking the Worker (so they stay free and unlimited). HTML templates are imported into the Worker as text and served at pretty URLs (`/`, `/about`, …). No content injection yet — Phase 1 just proves the theme renders from the Worker and the database schema is deployed and tested.

**Tech Stack:** Cloudflare Workers · Hono · TypeScript · Wrangler · Cloudflare D1 (SQLite) · Vitest + `@cloudflare/vitest-pool-workers`.

## Global Constraints

- **Platform:** Cloudflare Workers only. No Node server, no framework rebuild of the theme.
- **Reuse the theme as-is:** do not restyle or re-lay-out the theme's HTML/CSS/JS. Only rewrite asset/link URLs.
- **Free-tier discipline:** static files (css/js/img/fonts) MUST be served by the assets binding directly, never proxied through the Worker per-request (that would count against the 100k/day Worker cap).
- **Language:** TypeScript, `strict: true`.
- **Router:** Hono.
- **`compatibility_date`:** `2026-07-03`.
- **Wrangler:** v4.34.0+ (needed for current assets limits). **Vitest:** `^4.1.0` with `@cloudflare/vitest-pool-workers`.
- **Secrets:** never commit `.env`, secrets, or real API keys. `.dev.vars` is git-ignored; production values are set as Wrangler secrets.
- **Git:** work on `feature/cms-admin`. Never push to `main`, never self-merge — Mehul reviews and merges.
- **Pretty URLs:** pages served at extensionless routes; all internal links and asset references rewritten to root-absolute (`/assets/…`) and pretty routes (`/about`, `/blog`, …).
- **Source theme location:** `../new/` (sibling of the `stacknord` repo). Templates are copied in, never edited in place in `../new/`.

---

## File structure (Phase 1)

```
stacknord/
  package.json                 # scripts + deps
  tsconfig.json                # strict TS
  wrangler.jsonc               # Worker + assets + D1 + Text rule
  vitest.config.ts             # vitest-pool-workers + D1 migrations
  .gitignore                   # node_modules, .dev.vars, .wrangler
  .dev.vars.example            # placeholder local vars (committed)
  scripts/
    import-theme.mjs           # copy ../new assets+html, rewrite links
  public/
    assets/                    # theme css/js/img/fonts (served directly)
  src/
    index.ts                   # Hono app: route table + assets fallback
    lib/
      render.ts                # serve a template string as an HTML Response
    routes/
      pages.ts                 # static page route handlers
    templates/
      *.html                   # theme pages as text modules (links rewritten)
    env.d.ts                   # Env binding types
  migrations/
    0001_init.sql              # all 7 CMS tables
  test/
    apply-migrations.ts        # vitest setup: apply migrations to env.DB
    pages.test.ts              # route + asset-rewrite assertions
    migrations.test.ts         # schema assertions
```

---

### Task 1: Project scaffold + minimal Worker

**Files:**
- Create: `stacknord/package.json`
- Create: `stacknord/tsconfig.json`
- Create: `stacknord/wrangler.jsonc`
- Create: `stacknord/.gitignore`
- Create: `stacknord/src/env.d.ts`
- Create: `stacknord/src/index.ts`
- Create: `stacknord/vitest.config.ts`
- Create: `stacknord/test/health.test.ts`

**Interfaces:**
- Produces: a Hono app default-exported from `src/index.ts` as `ExportedHandler<Env>`; `Env` type in `src/env.d.ts` with `ASSETS: Fetcher` and `DB: D1Database`.

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "stacknord",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "wrangler dev",
    "deploy": "wrangler deploy",
    "test": "vitest run",
    "test:watch": "vitest",
    "typecheck": "tsc --noEmit",
    "import-theme": "node scripts/import-theme.mjs",
    "db:migrate:local": "wrangler d1 migrations apply stacknord --local",
    "db:migrate:remote": "wrangler d1 migrations apply stacknord --remote"
  },
  "dependencies": {
    "hono": "^4.6.0"
  },
  "devDependencies": {
    "@cloudflare/vitest-pool-workers": "^0.5.0",
    "typescript": "^5.6.0",
    "vitest": "^4.1.0",
    "wrangler": "^4.34.0"
  }
}
```

- [ ] **Step 2: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ES2022",
    "moduleResolution": "Bundler",
    "lib": ["ES2022"],
    "types": ["@cloudflare/workers-types", "@cloudflare/vitest-pool-workers"],
    "strict": true,
    "skipLibCheck": true,
    "noEmit": true,
    "resolveJsonModule": true
  },
  "include": ["src", "test", "*.ts"]
}
```

- [ ] **Step 3: Create `.gitignore`**

```
node_modules/
.wrangler/
.dev.vars
dist/
```

- [ ] **Step 4: Create `src/env.d.ts`**

```ts
export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
}
```

- [ ] **Step 5: Create `wrangler.jsonc`** (D1 `database_id` filled in Task 5; placeholder for now)

```jsonc
{
  "$schema": "./node_modules/wrangler/config-schema.json",
  "name": "stacknord",
  "main": "src/index.ts",
  "compatibility_date": "2026-07-03",
  "compatibility_flags": ["nodejs_compat"],
  "assets": {
    "directory": "./public",
    "binding": "ASSETS",
    "html_handling": "none",
    "not_found_handling": "none"
  },
  "rules": [{ "type": "Text", "globs": ["**/*.html"] }],
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "stacknord",
      "database_id": "PLACEHOLDER_SET_IN_TASK_5",
      "preview_database_id": "stacknord-local",
      "migrations_dir": "migrations"
    }
  ],
  "observability": { "enabled": true }
}
```

- [ ] **Step 6: Create `src/index.ts`** (minimal app; page routes added in Task 3)

```ts
import { Hono } from "hono";
import type { Env } from "./env";

const app = new Hono<{ Bindings: Env }>();

app.get("/api/health", (c) => c.json({ ok: true }));

// Anything not handled above falls through to static assets.
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
```

- [ ] **Step 7: Create `vitest.config.ts`**

```ts
import { defineWorkersConfig } from "@cloudflare/vitest-pool-workers/config";

export default defineWorkersConfig({
  test: {
    poolOptions: {
      workers: {
        wrangler: { configPath: "./wrangler.jsonc" },
      },
    },
  },
});
```

- [ ] **Step 8: Write the failing test — `test/health.test.ts`**

```ts
import { SELF } from "cloudflare:test";
import { describe, it, expect } from "vitest";

describe("health", () => {
  it("GET /api/health returns ok", async () => {
    const res = await SELF.fetch("https://example.com/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
```

- [ ] **Step 9: Install deps and run the test**

Run: `cd stacknord && npm install && npm test`
Expected: `health` test PASSES. (If `public/` does not exist yet, create an empty `public/.gitkeep` so the assets binding resolves.)

- [ ] **Step 10: Commit**

```bash
git add stacknord/
git commit -m "feat(phase1): scaffold worker + hono + vitest"
```

---

### Task 2: Import the theme (assets + templates with rewritten links)

**Files:**
- Create: `stacknord/scripts/import-theme.mjs`
- Create (generated): `stacknord/public/assets/**` (copied)
- Create (generated): `stacknord/src/templates/*.html` (copied + rewritten)

**Interfaces:**
- Produces: 12 template files in `src/templates/` (`index.html`, `about.html`, `company.html`, `contact.html`, `faq.html`, `projects.html`, `project-details.html`, `service-details.html`, `testimonials.html`, `team-details.html`, `blog-grid.html`, `blog-details.html`) with `assets/…` → `/assets/…` and page links → pretty routes. Theme static files under `public/assets/`.

- [ ] **Step 1: Write `scripts/import-theme.mjs`**

```js
// Copies the source theme into the project and rewrites URLs.
// - ../new/assets  -> public/assets  (served directly by Cloudflare)
// - ../new/*.html  -> src/templates/*.html  with links rewritten
import { cp, readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const SRC = path.resolve("../new");
const ASSETS_OUT = path.resolve("public/assets");
const TPL_OUT = path.resolve("src/templates");

// Map theme .html filenames to pretty routes for link rewriting.
const ROUTE_MAP = {
  "index.html": "/",
  "about.html": "/about",
  "company.html": "/company",
  "contact.html": "/contact",
  "faq.html": "/faq",
  "projects.html": "/projects",
  "project-details.html": "/projects/sample",
  "service-details.html": "/services/sample",
  "testimonials.html": "/testimonials",
  "team-details.html": "/team/sample",
  "blog-grid.html": "/blog",
  "blog-details.html": "/blog/sample",
};

function rewrite(html) {
  // 1) Root-absolute asset URLs: href/src="assets/..." -> "/assets/..."
  html = html.replace(/(href|src)=("|')assets\//g, '$1=$2/assets/');
  html = html.replace(/url\((\.\.\/)*assets\//g, "url(/assets/");
  // 2) Page links: "xxx.html" (and "./xxx.html") -> pretty route
  for (const [file, route] of Object.entries(ROUTE_MAP)) {
    const re = new RegExp(`(href=)("|')(\\./)?${file.replace(".", "\\.")}`, "g");
    html = html.replace(re, `$1$2${route}`);
  }
  // 3) Remove theme-author Cloudflare Insights beacon + email-decode script tags.
  html = html.replace(/<script[^>]*beacon\.min\.js[^>]*><\/script>/g, "");
  html = html.replace(/<script[^>]*email-decode\.min\.js[^>]*><\/script>/g, "");
  return html;
}

await mkdir(ASSETS_OUT, { recursive: true });
await mkdir(TPL_OUT, { recursive: true });
await cp(path.join(SRC, "assets"), ASSETS_OUT, { recursive: true });

for (const file of Object.keys(ROUTE_MAP)) {
  const raw = await readFile(path.join(SRC, file), "utf8");
  await writeFile(path.join(TPL_OUT, file), rewrite(raw), "utf8");
}
console.log("Imported theme: assets -> public/assets, templates -> src/templates");
```

- [ ] **Step 2: Run the import**

Run: `cd stacknord && npm run import-theme`
Expected: console prints "Imported theme…"; `public/assets/` and `src/templates/*.html` now exist.

- [ ] **Step 3: Verify no leftover relative asset paths in templates**

Run: `grep -rEo '(href|src)="assets/' src/templates/ | head` (from `stacknord/`)
Expected: **no output** (all rewritten to `/assets/`).

- [ ] **Step 4: Commit**

```bash
git add stacknord/scripts stacknord/public stacknord/src/templates
git commit -m "chore(phase1): import theme assets + templates with rewritten links"
```

---

### Task 3: Serve pages at pretty URLs

**Files:**
- Create: `stacknord/src/html.d.ts`
- Create: `stacknord/src/lib/render.ts`
- Create: `stacknord/src/routes/pages.ts`
- Modify: `stacknord/src/index.ts`
- Create: `stacknord/test/pages.test.ts`

**Interfaces:**
- Consumes: template text imports from `src/templates/*.html`.
- Produces: `html(body: string): Response` from `render.ts`; `registerPages(app)` from `routes/pages.ts` mounting the static page routes.

- [ ] **Step 0: Declare the `.html` text-import module type — `src/html.d.ts`**

Without this, `import index from "../templates/index.html"` fails `tsc`. The Wrangler `Text` rule (Task 1) makes the import return a string at build time; this declaration tells TypeScript the same.

```ts
declare module "*.html" {
  const content: string;
  export default content;
}
```

- [ ] **Step 1: Write the failing test — `test/pages.test.ts`**

```ts
import { SELF } from "cloudflare:test";
import { describe, it, expect } from "vitest";

describe("pages", () => {
  it("GET / serves the home template as HTML", async () => {
    const res = await SELF.fetch("https://example.com/");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    const body = await res.text();
    expect(body).toContain("</html>");
  });

  it("GET /about serves the about page", async () => {
    const res = await SELF.fetch("https://example.com/about");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("</html>");
  });

  it("templates reference root-absolute assets", async () => {
    const body = await (await SELF.fetch("https://example.com/")).text();
    expect(body).toContain('/assets/');
    expect(body).not.toContain('src="assets/');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- pages`
Expected: FAIL (`/` and `/about` currently fall through to `ASSETS` → 404, no `index.html` in `public/`).

- [ ] **Step 3: Write `src/lib/render.ts`**

```ts
export function html(body: string): Response {
  return new Response(body, {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
```

- [ ] **Step 4: Write `src/routes/pages.ts`**

```ts
import type { Hono } from "hono";
import type { Env } from "../env";
import { html } from "../lib/render";

import index from "../templates/index.html";
import about from "../templates/about.html";
import company from "../templates/company.html";
import contact from "../templates/contact.html";
import faq from "../templates/faq.html";
import projects from "../templates/projects.html";
import testimonials from "../templates/testimonials.html";
import blogGrid from "../templates/blog-grid.html";

const STATIC_PAGES: Record<string, string> = {
  "/": index,
  "/about": about,
  "/company": company,
  "/contact": contact,
  "/faq": faq,
  "/projects": projects,
  "/testimonials": testimonials,
  "/blog": blogGrid,
};

export function registerPages(app: Hono<{ Bindings: Env }>) {
  for (const [route, template] of Object.entries(STATIC_PAGES)) {
    app.get(route, (c) => html(template));
  }
}
```

- [ ] **Step 5: Wire it into `src/index.ts`**

```ts
import { Hono } from "hono";
import type { Env } from "./env";
import { registerPages } from "./routes/pages";

const app = new Hono<{ Bindings: Env }>();

app.get("/api/health", (c) => c.json({ ok: true }));
registerPages(app);

// Non-page, non-API requests → static assets (css/js/img/fonts).
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `npm test -- pages`
Expected: all 3 `pages` tests PASS.

- [ ] **Step 7: Manual smoke check in the real runtime**

Run: `npm run dev`, then open `http://localhost:8787/` and `/about`.
Expected: the theme renders **pixel-identical** to the original (CSS/JS/images load from `/assets/…`, sliders and menus work). Note dynamic-route pages (blog detail, project detail, team detail, service detail) are intentionally not wired yet — Phase 3.

- [ ] **Step 8: Commit**

```bash
git add stacknord/src
git commit -m "feat(phase1): serve theme pages at pretty URLs via hono"
```

---

### Task 4: Database schema + migrations

**Files:**
- Create: `stacknord/migrations/0001_init.sql`
- Create: `stacknord/test/apply-migrations.ts`
- Modify: `stacknord/vitest.config.ts`
- Create: `stacknord/test/migrations.test.ts`

**Interfaces:**
- Produces: 7 tables — `content`, `blog_posts`, `collection_items`, `submissions`, `blog_comments`, `subscribers`, `admin` — available at `env.DB` in tests and at runtime.

- [ ] **Step 1: Write `migrations/0001_init.sql`**

```sql
-- 0001_init.sql — StackNord CMS schema

CREATE TABLE content (
  key        TEXT PRIMARY KEY,
  value      TEXT,
  type       TEXT NOT NULL DEFAULT 'text', -- text | richtext | image | url
  page       TEXT NOT NULL DEFAULT 'global',
  updated_at INTEGER
);

CREATE TABLE blog_posts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  slug         TEXT UNIQUE NOT NULL,
  title        TEXT NOT NULL,
  excerpt      TEXT,
  body         TEXT,
  image        TEXT,
  author       TEXT,
  category     TEXT,
  date_label   TEXT,
  tags         TEXT,
  status       TEXT NOT NULL DEFAULT 'draft', -- draft | published
  published_at INTEGER,
  created_at   INTEGER,
  updated_at   INTEGER
);
CREATE INDEX idx_blog_status_pub ON blog_posts(status, published_at);

CREATE TABLE collection_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  collection TEXT NOT NULL, -- services|projects|team_members|testimonials|sponsors|faq_items|branches
  slug       TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  image      TEXT,
  data       TEXT NOT NULL DEFAULT '{}', -- JSON blob of item fields
  status     TEXT NOT NULL DEFAULT 'published',
  created_at INTEGER,
  updated_at INTEGER
);
CREATE INDEX idx_collection ON collection_items(collection, sort_order);
CREATE UNIQUE INDEX idx_collection_slug ON collection_items(collection, slug);

CREATE TABLE submissions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  form_type    TEXT NOT NULL, -- contact | quote
  name         TEXT,
  email        TEXT,
  phone        TEXT,
  departure    TEXT,
  destination  TEXT,
  weight       TEXT,
  freight_type TEXT,
  message      TEXT,
  ip           TEXT,
  status       TEXT NOT NULL DEFAULT 'new', -- new | read
  created_at   INTEGER
);

CREATE TABLE blog_comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    INTEGER NOT NULL REFERENCES blog_posts(id),
  parent_id  INTEGER,
  name       TEXT,
  email      TEXT,
  comment    TEXT,
  status     TEXT NOT NULL DEFAULT 'pending', -- pending | approved | spam
  created_at INTEGER
);
CREATE INDEX idx_comments_post ON blog_comments(post_id, status);

CREATE TABLE subscribers (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  email      TEXT UNIQUE NOT NULL,
  status     TEXT NOT NULL DEFAULT 'active', -- active | unsub
  created_at INTEGER
);

CREATE TABLE admin (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  last_login    INTEGER,
  created_at    INTEGER
);
```

- [ ] **Step 2: Update `vitest.config.ts` to load migrations for tests**

```ts
import path from "node:path";
import { defineWorkersConfig, readD1Migrations } from "@cloudflare/vitest-pool-workers/config";

export default defineWorkersConfig(async () => {
  const migrations = await readD1Migrations(path.join(__dirname, "migrations"));
  return {
    test: {
      setupFiles: ["./test/apply-migrations.ts"],
      poolOptions: {
        workers: {
          wrangler: { configPath: "./wrangler.jsonc" },
          miniflare: {
            bindings: { TEST_MIGRATIONS: migrations },
          },
        },
      },
    },
  };
});
```

- [ ] **Step 3: Write `test/apply-migrations.ts` (setup file)**

```ts
import { applyD1Migrations, env } from "cloudflare:test";

// TEST_MIGRATIONS is injected via vitest.config.ts miniflare bindings.
await applyD1Migrations(env.DB, (env as any).TEST_MIGRATIONS);
```

- [ ] **Step 4: Write the failing test — `test/migrations.test.ts`**

```ts
import { env } from "cloudflare:test";
import { describe, it, expect } from "vitest";

const TABLES = [
  "content", "blog_posts", "collection_items",
  "submissions", "blog_comments", "subscribers", "admin",
];

describe("schema", () => {
  it("creates all 7 CMS tables", async () => {
    const { results } = await env.DB
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all<{ name: string }>();
    const names = results.map((r) => r.name);
    for (const t of TABLES) expect(names).toContain(t);
  });

  it("enforces unique blog slug", async () => {
    await env.DB.prepare("INSERT INTO blog_posts (slug, title) VALUES ('x','A')").run();
    await expect(
      env.DB.prepare("INSERT INTO blog_posts (slug, title) VALUES ('x','B')").run()
    ).rejects.toThrow();
  });
});
```

- [ ] **Step 5: Run tests**

Run: `npm test -- migrations`
Expected: both `schema` tests PASS (setup file applied all migrations to the isolated test DB).

- [ ] **Step 6: Commit**

```bash
git add stacknord/migrations stacknord/vitest.config.ts stacknord/test
git commit -m "feat(phase1): d1 schema + migrations with vitest coverage"
```

---

### Task 5: Provision D1 + deploy pipeline + runbook

**Files:**
- Modify: `stacknord/wrangler.jsonc` (real `database_id`)
- Create: `stacknord/.dev.vars.example`
- Create: `stacknord/README.md`

**Interfaces:**
- Produces: a deployed Worker on Cloudflare serving the theme, backed by a migrated remote D1. No code interfaces.

- [ ] **Step 1: Create the D1 database**

Run: `cd stacknord && npx wrangler d1 create stacknord`
Expected: prints a `database_id` (UUID).

- [ ] **Step 2: Put the real `database_id` into `wrangler.jsonc`**

Replace `"PLACEHOLDER_SET_IN_TASK_5"` with the UUID from Step 1.

- [ ] **Step 3: Apply migrations locally, then remotely**

Run: `npm run db:migrate:local` then `npm run db:migrate:remote`
Expected: both report `0001_init.sql` applied with no errors.

- [ ] **Step 4: Create `.dev.vars.example`** (placeholders only — real `.dev.vars` is git-ignored; Phase 4/5 add secret values)

```
# Copy to .dev.vars for local dev. Never commit real values.
ADMIN_USERNAME=admin
ADMIN_PASSWORD_HASH=
SESSION_SECRET=
RESEND_API_KEY=
TURNSTILE_SECRET=
```

- [ ] **Step 5: Write `README.md`** (runbook)

````markdown
# StackNord

Cloudflare Workers CMS wrapping the StackNord logistics theme.

## Develop
```
npm install
npm run import-theme      # first time only: pulls theme from ../new
npm run db:migrate:local
npm run dev               # http://localhost:8787
npm test
```

## Deploy
```
npm run db:migrate:remote
npm run deploy
```

## Stack
Workers + Hono + D1 + R2 (Phase 2+) · static assets served directly from `public/assets`.
See `docs/superpowers/specs/2026-07-11-stacknord-cms-design.md` for the full design.
````

- [ ] **Step 6: First deploy**

Run: `npm run deploy`
Expected: Wrangler uploads the Worker + assets and prints a `*.workers.dev` URL.

- [ ] **Step 7: Verify the deployed site**

Open the printed `*.workers.dev` URL.
Expected: home + `/about` render identically to the theme; `/api/health` returns `{"ok":true}`; DevTools Network shows `/assets/*` served (200) without hitting the Worker route table.

- [ ] **Step 8: Connect GitHub auto-deploy (Workers Builds)**

In the Cloudflare dashboard → Workers → `stacknord` → Settings → Builds → connect the `Mehul773/stacknord` repo, production branch `main`, build command `npm run deploy` (or the Git integration default). Leave `feature/cms-admin` as the working branch; deploys happen when Mehul merges to `main`.
Expected: a push to `main` triggers a successful build. *(This step is dashboard-only; Mehul performs it — no code.)*

- [ ] **Step 9: Commit**

```bash
git add stacknord/wrangler.jsonc stacknord/.dev.vars.example stacknord/README.md
git commit -m "chore(phase1): provision d1, deploy pipeline, runbook"
```

---

## Phase 1 self-review

- **Spec coverage (Phase 1 slice):** hosting on Workers ✓ (T1,T5), theme reuse + pretty URLs + root-absolute assets ✓ (T2,T3), free static-asset serving ✓ (T1 assets binding, T3 fall-through), full 7-table D1 schema ✓ (T4), deploy + domain-ready pipeline ✓ (T5). Content injection, dynamic routes, forms, and admin are deferred to Phases 2–5 by design (see roadmap).
- **Placeholder scan:** the only placeholder is `database_id` in `wrangler.jsonc`, resolved in T5 S2 — intentional and sequenced.
- **Type consistency:** `Env` (`ASSETS: Fetcher`, `DB: D1Database`) defined in T1 and consumed unchanged in T3/T4; `html()` defined in T3 S3 and used in T3 S4; `registerPages` defined and consumed in T3.

---

## Phase roadmap (each becomes its own full plan when reached)

- **Phase 2 — Content injection engine:** `data-cms` tagging pass over the templates, D1 `content` map load, `HTMLRewriter` swap with theme-value fallback, edge cache keyed by a `content_version` stamp, seed script importing the theme's current text/images. *Deliverable: global + all static-section content driven from the database.*
- **Phase 3 — Dynamic routes + collections:** blog list/detail, service/project/team detail routes, collection rendering on pages (services, projects, team, testimonials, sponsors, faq, branches), slider/counter correctness. *Deliverable: dynamic blog + detail pages live.*
- **Phase 4 — Forms:** `/api/contact`, `/api/quote`, `/api/subscribe`, `/api/comments` → D1 + Resend email + Turnstile spam protection; rewire the theme's jQuery submit handlers. *Deliverable: working lead capture.*
- **Phase 5 — Admin panel:** password auth + signed session, section content editor, R2 media uploads + icon picker, collection CRUD, blog editor + comment moderation, leads inbox, settings. *Deliverable: the client edits everything from one panel.*
- **Phase 6 (polish) — R2 wiring for public image serving, SEO/meta per dynamic route, custom domain cutover (GoDaddy NS → Cloudflare), 404 page, content-integrity QA pass.**
