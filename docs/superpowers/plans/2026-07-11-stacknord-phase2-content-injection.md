# StackNord Phase 2 — Content-Injection Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Make the theme's text and images editable from the Cloudflare D1 `content` table — the Worker injects database values into each page at the edge via `HTMLRewriter`, falling back to the theme's original content when a value is absent. Prove it end-to-end on the global components (header/footer) + the home page, then extend to the inner pages.

**Architecture:** Each editable spot in `src/templates/*.html` is marked with a `data-cms*` attribute keyed to a content row. On each page request the Worker loads the content map (one cached D1 read) and streams the template through `HTMLRewriter`, replacing tagged elements' text/attributes with the stored value — or leaving the theme's original content untouched when there's no value. A seed script derives the initial content rows from the tagged templates themselves, so template and database always agree on day one.

**Tech Stack:** Cloudflare Workers `HTMLRewriter` (built-in) · Hono · D1 · TypeScript · `node-html-parser` (build-time seed only, a devDependency) · Vitest + `@cloudflare/vitest-pool-workers`.

## Global Constraints

- **Platform:** Cloudflare Workers only; Hono; TypeScript `strict`. `compatibility_date` `2026-07-03`.
- **Fallback is mandatory:** if a content key is missing or empty, the element's ORIGINAL theme content must render unchanged. Never blank out an element because the DB has no value. This keeps the site SEO-valid and unbreakable.
- **Free-tier discipline (D1 reads):** D1 free = 5M row-reads/day. A naive per-request read of ~208 content rows would cap the site at ~24k views/day. Mitigation in this phase: load the content map once and cache it at **module scope with a short TTL** so each isolate reads at most once per TTL window, not once per request. (A stronger edge-HTML cache is deferred to Phase 6.)
- **Templates are now the source of truth.** `scripts/import-theme.mjs` was a one-time bootstrap; from Phase 2 on we hand-tag `src/templates/*.html` and DO NOT re-run the importer (it would wipe the `data-cms` tags). The seed is derived FROM the tagged templates.
- **Tagging conventions (exact):**
  - `data-cms="key"` — replace inner content with the value (plain text; or HTML if the row `type` is `richtext`).
  - `data-cms-img="key"` — replace the element's `src` with the value (an image URL).
  - `data-cms-bg="key"` — set the element's inline `background-image` to `url(value)`.
  - `data-cms-attr="key:attrName"` — set attribute `attrName` to the value (e.g. a link `href`).
  - Key format: `section.field` (global keys live under `global.*`, e.g. `global.topbar.phone`, `global.footer.email`; page keys under the page, e.g. `home.hero.title`). Use the proposed keys from the design audit where available.
- **Secrets:** none introduced this phase; nothing committed.
- **Git:** work on branch `feature/phase2-content`; merge to `main` after the whole-branch review (main auto-deploys via Workers Builds).

---

## File structure (Phase 2)

```
stacknord/
  src/
    lib/
      content.ts          # loadContent(env): cached D1 read → Map<key,{value,type}>
      inject.ts           # injectContent(response, content): HTMLRewriter transform
      render.ts           # (existing) html()
    routes/
      pages.ts            # (modified) run each page through injectContent
    templates/*.html      # (modified) hand-tagged with data-cms* attributes
  scripts/
    seed-content.mjs      # parse tagged templates → seed/content.sql (INSERT OR IGNORE)
  seed/
    content.sql           # generated seed (committed so the schema+seed are reproducible)
  test/
    inject.test.ts        # engine unit tests (replace + fallback + img/bg/attr)
    content.test.ts       # loader + module-cache behavior
    pages-inject.test.ts  # end-to-end: seeded value appears, missing key falls back
```

---

### Task 1: Injection engine — content loader + HTMLRewriter transform

**Files:**
- Create: `src/lib/content.ts`
- Create: `src/lib/inject.ts`
- Create: `test/content.test.ts`
- Create: `test/inject.test.ts`

**Interfaces:**
- Produces:
  - `type CmsValue = { value: string; type: string }`
  - `loadContent(env: Env): Promise<Map<string, CmsValue>>` — reads `content` (module-cached, TTL 30s), returns key→value map (only rows with non-null value).
  - `injectContent(res: Response, content: Map<string, CmsValue>): Response` — returns a new Response with tagged elements replaced.

- [ ] **Step 1: Write failing tests — `test/inject.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { injectContent as inject } from "../src/lib/inject";

function res(html: string) {
  return new Response(html, { headers: { "content-type": "text/html" } });
}
const map = (o: Record<string, { value: string; type?: string }>) =>
  new Map(Object.entries(o).map(([k, v]) => [k, { value: v.value, type: v.type ?? "text" }]));

describe("injectContent", () => {
  it("replaces inner text of a data-cms element", async () => {
    const out = await inject(res(`<h1 data-cms="home.hero.title">OLD</h1>`), map({ "home.hero.title": { value: "NEW" } })).text();
    expect(out).toContain(">NEW<");
    expect(out).not.toContain("OLD");
  });

  it("falls back to theme content when key missing", async () => {
    const out = await inject(res(`<h1 data-cms="home.hero.title">OLD</h1>`), map({})).text();
    expect(out).toContain(">OLD<");
  });

  it("falls back when value is empty string", async () => {
    const out = await inject(res(`<h1 data-cms="x">OLD</h1>`), map({ x: { value: "" } })).text();
    expect(out).toContain(">OLD<");
  });

  it("replaces img src via data-cms-img", async () => {
    const out = await inject(res(`<img data-cms-img="home.hero.img" src="/assets/img/old.jpg">`), map({ "home.hero.img": { value: "/img/new.jpg" } })).text();
    expect(out).toContain('src="/img/new.jpg"');
  });

  it("sets background-image via data-cms-bg", async () => {
    const out = await inject(res(`<div data-cms-bg="home.bg" style="color:red"></div>`), map({ "home.bg": { value: "/img/hero.jpg" } })).text();
    expect(out).toMatch(/background-image:\s*url\(\/img\/hero\.jpg\)/);
    expect(out).toContain("color:red");
  });

  it("sets an attribute via data-cms-attr key:attr", async () => {
    const out = await inject(res(`<a data-cms-attr="home.cta.href:href" href="#">Go</a>`), map({ "home.cta.href": { value: "/contact" } })).text();
    expect(out).toContain('href="/contact"');
  });

  it("injects raw HTML when type is richtext", async () => {
    const out = await inject(res(`<div data-cms="post.body">old</div>`), map({ "post.body": { value: "<p>hi</p>", type: "richtext" } })).text();
    expect(out).toContain("<p>hi</p>");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- inject`
Expected: FAIL (`inject.ts` does not exist).

- [ ] **Step 3: Implement `src/lib/inject.ts`**

```ts
export type CmsValue = { value: string; type: string };

class TextHandler {
  constructor(private content: Map<string, CmsValue>) {}
  element(el: Element) {
    const key = el.getAttribute("data-cms");
    if (!key) return;
    const v = this.content.get(key);
    if (!v || v.value === "") return; // fallback: leave theme content
    el.setInnerContent(v.value, { html: v.type === "richtext" });
  }
}

class ImgHandler {
  constructor(private content: Map<string, CmsValue>) {}
  element(el: Element) {
    const key = el.getAttribute("data-cms-img");
    if (!key) return;
    const v = this.content.get(key);
    if (!v || v.value === "") return;
    el.setAttribute("src", v.value);
  }
}

class BgHandler {
  constructor(private content: Map<string, CmsValue>) {}
  element(el: Element) {
    const key = el.getAttribute("data-cms-bg");
    if (!key) return;
    const v = this.content.get(key);
    if (!v || v.value === "") return;
    const existing = el.getAttribute("style") ?? "";
    const sep = existing && !existing.trim().endsWith(";") ? "; " : existing ? " " : "";
    el.setAttribute("style", `${existing}${sep}background-image: url(${v.value});`);
  }
}

class AttrHandler {
  constructor(private content: Map<string, CmsValue>) {}
  element(el: Element) {
    const spec = el.getAttribute("data-cms-attr");
    if (!spec) return;
    const [key, attr] = spec.split(":");
    if (!key || !attr) return;
    const v = this.content.get(key);
    if (!v || v.value === "") return;
    el.setAttribute(attr, v.value);
  }
}

export function injectContent(res: Response, content: Map<string, CmsValue>): Response {
  return new HTMLRewriter()
    .on("[data-cms]", new TextHandler(content))
    .on("[data-cms-img]", new ImgHandler(content))
    .on("[data-cms-bg]", new BgHandler(content))
    .on("[data-cms-attr]", new AttrHandler(content))
    .transform(res);
}
```

- [ ] **Step 4: Run inject tests to verify they pass**

Run: `npm test -- inject`
Expected: all `injectContent` tests PASS.

- [ ] **Step 5: Write failing tests — `test/content.test.ts`**

```ts
import { env } from "cloudflare:test";
import { describe, it, expect, beforeEach } from "vitest";
import { loadContent, _resetContentCache } from "../src/lib/content";

describe("loadContent", () => {
  beforeEach(async () => {
    _resetContentCache();
    await env.DB.prepare("DELETE FROM content").run();
  });

  it("returns only rows with a value, keyed by key", async () => {
    await env.DB.prepare("INSERT INTO content (key,value,type,page) VALUES ('a','A','text','home'),('b',NULL,'text','home')").run();
    const map = await loadContent(env);
    expect(map.get("a")?.value).toBe("A");
    expect(map.has("b")).toBe(false);
  });

  it("caches within the TTL window (second call does not re-query changed rows)", async () => {
    await env.DB.prepare("INSERT INTO content (key,value,type,page) VALUES ('a','A','text','home')").run();
    await loadContent(env);
    await env.DB.prepare("UPDATE content SET value='B' WHERE key='a'").run();
    const map = await loadContent(env); // still cached
    expect(map.get("a")?.value).toBe("A");
  });
});
```

- [ ] **Step 6: Run to verify fail**

Run: `npm test -- content`
Expected: FAIL (`content.ts` missing).

- [ ] **Step 7: Implement `src/lib/content.ts`**

```ts
import type { Env } from "../env";
import type { CmsValue } from "./inject";

const TTL_MS = 30_000;
let cache: { at: number; map: Map<string, CmsValue> } | null = null;

/** Test-only: clear the module cache between tests. */
export function _resetContentCache() {
  cache = null;
}

export async function loadContent(env: Env): Promise<Map<string, CmsValue>> {
  const now = Date.now();
  if (cache && now - cache.at < TTL_MS) return cache.map;
  const { results } = await env.DB
    .prepare("SELECT key, value, type FROM content WHERE value IS NOT NULL AND value != ''")
    .all<{ key: string; value: string; type: string }>();
  const map = new Map<string, CmsValue>();
  for (const r of results) map.set(r.key, { value: r.value, type: r.type });
  cache = { at: now, map };
  return map;
}
```

- [ ] **Step 8: Run content tests to verify pass**

Run: `npm test -- content`
Expected: PASS. Then `npm run typecheck` (clean) and full `npm test`.

- [ ] **Step 9: Commit**

```bash
git add src/lib/inject.ts src/lib/content.ts test/inject.test.ts test/content.test.ts
git commit -m "feat(phase2): content-injection engine (loader + HTMLRewriter transform + fallback)"
```

---

### Task 2: Wire injection into page rendering

**Files:**
- Modify: `src/routes/pages.ts`
- Create: `test/pages-inject.test.ts`

**Interfaces:**
- Consumes: `loadContent`, `injectContent`, `html`.
- Produces: page handlers that render `injectContent(html(template), await loadContent(c.env))`.

- [ ] **Step 1: Write failing test — `test/pages-inject.test.ts`**

```ts
import { SELF, env } from "cloudflare:test";
import { describe, it, expect, beforeEach } from "vitest";
import { _resetContentCache } from "../src/lib/content";

describe("page injection", () => {
  beforeEach(async () => {
    _resetContentCache(); // test + worker share the isolate, so this clears the render-path cache too
    await env.DB.prepare("DELETE FROM content").run();
  });

  it("home renders theme content when DB is empty (fallback)", async () => {
    const body = await (await SELF.fetch("https://x.com/")).text();
    expect(body).toContain("</html>");
    // A known theme string still present (adjust to a real tagged default once tagged)
  });

  it("injected value overrides the tagged element after TTL/reset", async () => {
    // This asserts the wiring path exists; a fuller assertion lands once home is tagged in Task 4.
    const res = await SELF.fetch("https://x.com/");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
  });
});
```

- [ ] **Step 2: Run to verify current behavior**

Run: `npm test -- pages-inject`
Expected: PASS on the status/fallback assertions even before wiring (pages already return 200 HTML). This test hardens the contract; the value-override assertion is completed in Task 4 once the home template is tagged.

- [ ] **Step 3: Modify `src/routes/pages.ts` to inject**

```ts
import type { Hono } from "hono";
import type { Env } from "../env";
import { html } from "../lib/render";
import { loadContent } from "../lib/content";
import { injectContent } from "../lib/inject";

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
    app.get(route, async (c) => {
      const content = await loadContent(c.env);
      return injectContent(html(template), content);
    });
  }
}
```

- [ ] **Step 4: Run tests + typecheck**

Run: `npm test` then `npm run typecheck`
Expected: all green. Pages still render (fallback) with an empty DB.

- [ ] **Step 5: Commit**

```bash
git add src/routes/pages.ts test/pages-inject.test.ts
git commit -m "feat(phase2): run every page through the content injector"
```

---

### Task 3: Seed tooling — derive initial content from tagged templates

**Files:**
- Create: `scripts/seed-content.mjs`
- Modify: `package.json` (add `node-html-parser` devDependency + seed scripts)
- Create (generated): `seed/content.sql`

**Interfaces:**
- Produces: `npm run seed:build` → writes `seed/content.sql`; `npm run seed:local` / `npm run seed:remote` → apply it via `wrangler d1 execute`.

- [ ] **Step 1: Add dependency + scripts to `package.json`**

Add to `devDependencies`: `"node-html-parser": "^6.1.13"`. Add to `scripts`:
```json
"seed:build": "node scripts/seed-content.mjs",
"seed:local": "wrangler d1 execute stacknord --local --file=seed/content.sql",
"seed:remote": "wrangler d1 execute stacknord --remote --file=seed/content.sql"
```
Run `npm install`.

- [ ] **Step 2: Write `scripts/seed-content.mjs`**

```js
// Derive initial content rows from the tagged templates. Idempotent: INSERT OR IGNORE
// so it seeds only keys not already present (never clobbers later admin edits).
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { parse } from "node-html-parser";

const TPL = path.resolve("src/templates");
const OUT = path.resolve("seed/content.sql");

const sqlStr = (s) => `'${String(s).replace(/'/g, "''")}'`;

// page tag: global.* keys → page 'global'; else first dotted segment (home/about/...).
function pageOf(key) {
  if (key.startsWith("global.")) return "global";
  return key.split(".")[0] || "page";
}

const rows = new Map(); // key → {value, type, page}  (first occurrence wins; globals dedupe across files)

for (const file of (await readdir(TPL)).filter((f) => f.endsWith(".html"))) {
  const root = parse(await readFile(path.join(TPL, file), "utf8"));

  for (const el of root.querySelectorAll("[data-cms]")) {
    const key = el.getAttribute("data-cms");
    if (!key || rows.has(key)) continue;
    const type = el.getAttribute("data-cms-type") || "text";
    rows.set(key, { value: el.innerHTML.trim(), type, page: pageOf(key) });
  }
  for (const el of root.querySelectorAll("[data-cms-img]")) {
    const key = el.getAttribute("data-cms-img");
    if (!key || rows.has(key)) continue;
    rows.set(key, { value: (el.getAttribute("src") || "").trim(), type: "image", page: pageOf(key) });
  }
  for (const el of root.querySelectorAll("[data-cms-bg]")) {
    const key = el.getAttribute("data-cms-bg");
    if (!key || rows.has(key)) continue;
    const m = /url\(([^)]+)\)/.exec(el.getAttribute("style") || "");
    rows.set(key, { value: m ? m[1].replace(/["']/g, "").trim() : "", type: "image", page: pageOf(key) });
  }
  for (const el of root.querySelectorAll("[data-cms-attr]")) {
    const spec = el.getAttribute("data-cms-attr");
    if (!spec) continue;
    const [key, attr] = spec.split(":");
    if (!key || !attr || rows.has(key)) continue;
    rows.set(key, { value: (el.getAttribute(attr) || "").trim(), type: "url", page: pageOf(key) });
  }
}

const lines = [...rows.entries()].map(
  ([key, r]) =>
    `INSERT OR IGNORE INTO content (key,value,type,page) VALUES (${sqlStr(key)},${sqlStr(r.value)},${sqlStr(r.type)},${sqlStr(r.page)});`
);
await mkdir(path.dirname(OUT), { recursive: true });
await writeFile(OUT, lines.join("\n") + "\n", "utf8");
console.log(`Wrote ${rows.size} content rows to ${OUT}`);
```

- [ ] **Step 3: Dry run (no tags yet → 0 rows, proves the script runs)**

Run: `npm run seed:build`
Expected: prints "Wrote 0 content rows" (templates aren't tagged until Task 4). No crash.

- [ ] **Step 4: Commit the tooling**

```bash
git add package.json package-lock.json scripts/seed-content.mjs
git commit -m "feat(phase2): seed tooling — derive content rows from tagged templates"
```

---

### Task 4: Tag + seed the home page end-to-end (establishes the global keys)

**Files:**
- Modify: `src/templates/index.html` ONLY — tag BOTH the shared header/topbar/footer/newsletter/social (GLOBAL keys) AND the home sections (HOME keys).
- Regenerate: `seed/content.sql`
- Modify: `test/pages-inject.test.ts` (complete the value-override assertion).

**Scope note:** only `index.html` is tagged in this task. It establishes every `global.*` key and every `home.*` key and proves the whole mechanism on the flagship page. Propagating the identical global tags to the other 11 templates + tagging their own sections is Task 5. (The seed script dedups keys, so `global.*` rows are seeded once here and reused when Task 5 propagates the tags.)

**Method (mechanical tagging following the Global-Constraints conventions — not new logic):**
Tag each editable element in `index.html` using the audit's proposed keys. Work section by section; after each, re-render and confirm nothing broke.

Global keys (appear in every template — tag the identical markup in all 12 files, same keys so injection is uniform):
- Topbar: `global.topbar.phone`, `global.topbar.email`, `global.topbar.help`, `global.topbar.support`, `global.topbar.faq`
- Header: logo `data-cms-img="global.header.logo"`, track button `global.header.trackLabel` + `data-cms-attr="global.header.trackHref:href"`
- Footer: `global.footer.logo` (img), `global.footer.about`, `global.footer.address`, `global.footer.phone`, `global.footer.email`, `global.footer.copyright`
- Newsletter: `global.newsletter.title`, `global.newsletter.note`
- Social: `data-cms-attr` on each icon link (`global.social.facebook:href`, `.twitter:href`, `.instagram:href`, `.tiktok:href`)

Home keys (index.html): tag hero slide(s) (`home.hero.eyebrow`, `home.hero.title`, `home.hero.subtitle`, `home.hero.ctaLabel`, bg `home.hero.bg`), about (`home.about.eyebrow`, `home.about.title`, `home.about.body`, images), services heading (`home.services.eyebrow/title/subtitle`), counters (`home.stats.counter1.value` on the `data-count` element via `data-cms-attr="home.stats.counter1.value:data-count"`), CTA band, quote block, testimonials heading, blog heading. (Collection ITEMS — service cards, testimonials, projects, blog posts — are Phase 3, do NOT tag those repeating items here; only the section headings/static bits.)

- [ ] **Step 1: Tag the global markup in `index.html`** (topbar/header/footer/newsletter/social per the keys above), then the home sections. Because a subagent can't open a browser reliably, VERIFY by: (a) the template still parses (no broken tags) and `npm test` stays green with an empty DB (fallback = identical render), and (b) `npm run seed:build` picks up the expected keys.

- [ ] **Step 2: (verification, not extra tagging)** Confirm the tagged `index.html` is still valid HTML — no unclosed tags, no attribute typos — by running `node -e "require('node-html-parser').parse(require('fs').readFileSync('src/templates/index.html','utf8'))"` (throws on malformed input) and re-running `npm test`.

- [ ] **Step 3: Build + apply the seed**

Run: `npm run seed:build` (expect "Wrote N content rows", N = number of tagged keys), then `npm run seed:local`.

- [ ] **Step 4: Complete the end-to-end test — `test/pages-inject.test.ts`**

Add a test that seeds one known key and asserts the injected value appears and that an untagged/absent key still falls back:
```ts
it("injects a seeded global value into the served page", async () => {
  await env.DB.prepare("DELETE FROM content").run();
  await env.DB.prepare("INSERT INTO content (key,value,type,page) VALUES ('global.topbar.phone','+1 555 000','text','global')").run();
  // reset module cache by waiting out TTL is impractical in a unit test; call the loader path via a fresh fetch
  const body = await (await SELF.fetch("https://x.com/")).text();
  expect(body).toContain("+1 555 000");
});
```
If the 30s module cache makes this flaky in-suite, expose and call `_resetContentCache()` in a test setup, or lower TTL to 0 under `import.meta.vitest`/test env. Keep the production TTL at 30s.

- [ ] **Step 5: Verify live path locally**

Run `npm run dev`; edit one `content` row locally (`wrangler d1 execute stacknord --local --command "UPDATE content SET value='CHANGED' WHERE key='global.topbar.phone'"`); reload after the TTL and confirm the change appears on the page. This is the proof the mechanism works.

- [ ] **Step 6: Run full suite + typecheck, then commit**

```bash
git add src/templates seed/content.sql test/pages-inject.test.ts
git commit -m "feat(phase2): tag + seed global components and home page"
```

---

### Task 5: Propagate global tags + tag the remaining pages

**Files:**
- Modify: all 11 non-index templates — propagate the identical `global.*` tags into their shared header/topbar/footer/newsletter/social markup: `src/templates/{about,company,contact,faq,projects,testimonials,project-details,service-details,team-details,blog-grid,blog-details}.html`.
- Additionally tag the OWN section content of the 6 static inner pages: `{about,company,contact,faq,projects,testimonials}.html`.
- Regenerate: `seed/content.sql`

**Part A — propagate globals:** the header/topbar/footer/newsletter/social markup is identical across templates. First confirm this (diff the relevant blocks against the tagged `index.html`); then apply the SAME `global.*` tags to every other template so injection works site-wide. A small propagation approach is fine: copy the exact tagged block from `index.html` and replace the untagged block in each other file (verify each file still parses).

**Part B — inner-page sections:** apply the tagging conventions to each of the 6 static inner pages' own static/section content (page-header eyebrow/title/subtitle, section headings, contact info, quote blocks, CTA bands, page-header background via `data-cms-bg`). Use `<page>.<section>.<field>` keys (e.g. `about.header.title`, `contact.info.address`, `faq.header.title`). Do NOT tag repeating collection items (services/team/projects/testimonials/faq items/blog cards) — those become dynamic collections in Phase 3. The detail templates (`project-details`, `service-details`, `team-details`, `blog-details`) get ONLY the global tags here; their bodies are dynamic-route content in Phase 3.

- [ ] **Step 1:** Tag `about.html`; reload `/about`, confirm unchanged.
- [ ] **Step 2:** Tag `company.html`; reload `/company`.
- [ ] **Step 3:** Tag `contact.html` (including contact-info items) ; reload `/contact`.
- [ ] **Step 4:** Tag `faq.html` (headings/sidebar static); reload `/faq`.
- [ ] **Step 5:** Tag `projects.html` + `testimonials.html` (headings/CTA/promo bands only); reload each.
- [ ] **Step 6:** `npm run seed:build` (row count grows), `npm run seed:local`, then `npm test` + `npm run typecheck`.
- [ ] **Step 7:** Spot-check 2–3 inner pages in `npm run dev` (change a row → see it change).
- [ ] **Step 8: Commit**

```bash
git add src/templates seed/content.sql
git commit -m "feat(phase2): tag + seed remaining inner pages"
```

---

## Deploy (end of phase, after whole-branch review + merge)

- Apply the seed to the live DB: `npm run seed:remote`.
- Merge `feature/phase2-content` → `main` → Workers Builds auto-deploys.
- Verify on the live URL: pages render (now DB-backed); change one `content` row remotely (`wrangler d1 execute stacknord --remote --command "UPDATE …"`) and confirm it appears after the TTL.

## Self-review checklist (run after writing all tasks)
- Fallback path proven by a test (missing + empty value) — Task 1. ✓
- Free-tier read cost bounded by the module cache — Task 1/`content.ts`. ✓
- Seed is idempotent (`INSERT OR IGNORE`) and derived from tags (single source) — Task 3. ✓
- No collection/blog items tagged (correctly deferred to Phase 3) — Tasks 4–5 notes. ✓
- Every tagging task ends with a browser reload verification (guards against silent selector/DOM mistakes — the niche-glossary lesson). ✓

## Phase 2 exit criteria
All ~static/section text + images across the 8 static pages editable from the `content` table, with theme fallback; seed reproduces the current site; changing a DB row changes the page. Collections, blog, forms, and admin remain Phases 3–5.
