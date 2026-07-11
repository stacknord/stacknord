# StackNord Phase 3 — Dynamic Collections + Detail Routes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use `- [ ]`. Work + report CAVEMAN ULTRA. Use codegraph on code tasks if indexed.

**Goal:** Make the theme's repeating lists (services, projects, team, testimonials, sponsors, FAQs, branches, blog posts) come from the database — admin can add/edit/remove items — and give blog/service/project/team their own detail pages at clean URLs. Theme's demo items stay as fallback when a collection is empty.

**Architecture:** Each list container in the theme is tagged `data-cms-list="<collection>"`. On render, the Worker loads that collection's rows from D1 and, via `HTMLRewriter`, replaces the container's inner HTML with one rendered card per DB row (using a per-collection card-render fn). Empty collection → container left untouched (theme fallback). Detail pages are new Hono routes (`/blog/:slug`, `/services/:slug`, `/projects/:slug`, `/team/:slug`) that load one item and render its detail template with Phase-2 field injection.

**Tech:** Cloudflare Workers HTMLRewriter · Hono · D1 (`collection_items` generic table + `blog_posts`) · TypeScript · node-html-parser (seed extraction) · Vitest.

## Global Constraints
- Platform Cloudflare Workers only; Hono; TS strict; compat `2026-07-03`.
- **Fallback mandatory**: empty collection / missing item → theme's original markup renders unchanged (never blank a list).
- **Free-tier**: collection reads go through the same module-cache (TTL) pattern as Phase 2 content (one read per collection per isolate per TTL). No unbounded per-request queries.
- **Data model**: 7 CRUD collections in generic `collection_items` (`collection`, `slug`, `sort_order`, `image`, `data` JSON, `status`); blog in `blog_posts`. Public renders only `status='published'`, ordered by `sort_order` (collections) / `published_at DESC` (blog).
- **Card HTML fidelity**: rendered cards must match the theme's existing card markup/classes exactly (so CSS/sliders/lightbox keep working). Server-render items BEFORE theme JS init (already true — server render).
- **Escaping**: card-render fns MUST HTML-escape text field values (prevent markup break / XSS) except explicitly-rich fields. Blog body is the only richtext.
- **No new collection item tagging in templates beyond the list container** — items come from DB, rendered by code.
- Git: branch `feature/phase3-collections` → merge main (auto-deploy). Never push main mid-task.

## File structure
```
src/lib/
  collections.ts     # loadCollection(env,name) + loadBlogPosts(env) (+ by-slug), module-cached; esc() helper
  cards.ts           # renderCard registry: one fn per collection → card HTML (escaped)
  listinject.ts      # injectLists(res, env): HTMLRewriter [data-cms-list] handler
src/routes/
  pages.ts           # (mod) also run injectLists on listing pages
  detail.ts          # /blog/:slug /services/:slug /projects/:slug /team/:slug
scripts/
  seed-collections.mjs # parse theme demo cards → collection_items + blog_posts seed SQL
seed/collections.sql   # generated
test/ collections.test.ts, listinject.test.ts, cards.test.ts, detail.test.ts
```

---

### Task 1: List-injection engine + services collection end-to-end
Prove the whole mechanism on ONE collection (services), then Task 2 repeats the pattern.

**Files:** create `src/lib/collections.ts`, `src/lib/cards.ts`, `src/lib/listinject.ts`; mod `src/routes/pages.ts`; create `test/collections.test.ts`, `test/listinject.test.ts`.

**Interfaces produced:**
- `type Item = { id:number; collection:string; slug:string|null; sort_order:number; image:string|null; data:Record<string,any>; status:string }`
- `loadCollection(env, name): Promise<Item[]>` (published, sorted, module-cached TTL 30s, `_resetCollectionsCache()` for tests)
- `esc(s): string` HTML-escape (`& < > " '`)
- `renderCard: Record<string,(item:Item)=>string>` (Task 1 defines `services`)
- `injectLists(res: Response, env: Env): Response` — HTMLRewriter on `[data-cms-list]`, replaces inner HTML w/ rendered items when collection non-empty; else leaves fallback.

- [ ] **Step 1 (RED): `test/listinject.test.ts`** — assert: (a) a `<div data-cms-list="services">FALLBACK</div>` with items → inner replaced by rendered cards containing item titles (escaped); (b) empty collection → `FALLBACK` preserved; (c) a title with `<script>` is escaped in output. Use a stub renderCard for `services`.

```ts
import { describe, it, expect } from "vitest";
import { injectLists } from "../src/lib/listinject";
// build a fake env whose loadCollection returns given items — OR seed env.DB.
// Simplest: seed env.DB collection_items and call injectLists(res, env).
```

- [ ] **Step 2:** run → fail (missing files).
- [ ] **Step 3: `src/lib/collections.ts`** — module-cache map keyed by collection; query `SELECT id,collection,slug,sort_order,image,data,status FROM collection_items WHERE collection=? AND status='published' ORDER BY sort_order`; JSON.parse `data`. `esc()` helper. `_resetCollectionsCache()`.
- [ ] **Step 4: `src/lib/cards.ts`** — `renderCard.services(item)` returns the theme's service-card markup (copy exact classes from `src/templates/index.html` services section) with `esc(item.data.title)`, `esc(item.data.body)`, `item.image`, icon, links. Escape all text.
- [ ] **Step 5: `src/lib/listinject.ts`**:

```ts
import type { Env } from "../env";
import { loadCollection } from "./collections";
import { renderCard } from "./cards";

export function injectLists(res: Response, env: Env): Response {
  return new HTMLRewriter()
    .on("[data-cms-list]", {
      async element(el) {
        const name = el.getAttribute("data-cms-list");
        if (!name || !renderCard[name]) return;
        const items = await loadCollection(env, name);
        if (!items.length) return;           // fallback: leave theme demo items
        el.setInnerContent(items.map(renderCard[name]).join(""), { html: true });
      },
    })
    .transform(res);
}
```

- [ ] **Step 6:** tag the services list container in `src/templates/index.html` (and `about.html`, `company.html` where services repeat) with `data-cms-list="services"` (attribute-only on the row that wraps the 3 service cards).
- [ ] **Step 7:** wire `pages.ts` — after `injectContent`, also `injectLists(res, c.env)` (chain: content fields first, then lists). Confirm order safe (lists container has no field tags inside from Phase 2).
- [ ] **Step 8: `test/collections.test.ts`** — loadCollection returns published sorted; excludes draft/archived; cache TTL.
- [ ] **Step 9:** GREEN + typecheck. Manually (dev) seed 2 services rows → `/` shows them; delete rows → theme fallback.
- [ ] **Step 10:** commit `feat(phase3): list-injection engine + services collection`.

---

### Task 2: Remaining listing collections
Repeat Task-1 pattern for: `projects`, `team_members`, `testimonials`, `sponsors`, `faq_items`, `branches`, and blog CARDS (from `blog_posts`, not collection_items).

**Per collection:** add `renderCard.<name>` in `cards.ts` (exact theme card markup, escaped), tag the list container(s) `data-cms-list="<name>"` in the templates where that list appears (from the audit: projects→index+projects; team→index+about+company; testimonials→index+testimonials; sponsors→index; faq→faq; branches→company; blog cards→index+blog-grid). Blog cards read `loadBlogPosts(env)` (own table) — add a `blog` branch in `injectLists` that calls `loadBlogPosts` instead of `loadCollection`.

Field lists (from audit) for each renderCard:
- projects: image, category(+href), title, slug→`/projects/{slug}`
- team_members: photo, name, position, slug→`/team/{slug}`, socials (fb/tw/ig/tt)
- testimonials: photo, name, role, quote, rating(1-5 → N stars)
- sponsors: logoImage, href
- faq_items: question, answer (accordion item markup; unique ids per index)
- branches: flagImage, country, address
- blog cards: image, title, slug→`/blog/{slug}`, excerpt, author, category, date_label
- **company services** (`company.html` uses `.service-card` markup — DIFFERENT from index/about `.service-item`, done in T1): render the SAME `services` collection in company's card style. Add a `renderCard['services-card']` variant + tag company's services row `data-cms-list="services-card"`, OR give `injectLists` a page/style-aware branch. (index + about services already live from T1.)

- [ ] Step per collection: add renderCard, tag container(s), verify fallback + injection (seed a row, see it), tests for each renderCard escaping. FAQ accordion needs unique `id`/`data-bs-target` per item (use item.id) or Bootstrap collapse breaks — generate unique ids.
- [ ] `loadBlogPosts(env)` in `collections.ts`: `SELECT ... FROM blog_posts WHERE status='published' ORDER BY published_at DESC`.
- [ ] Commit per 2-3 collections (`feat(phase3): projects+team+testimonials cards`, etc).

---

### Task 3: Seed collections from theme demo content
**Files:** `scripts/seed-collections.mjs`, `seed/collections.sql`, package.json scripts.

Parse the theme templates (node-html-parser), extract each collection's demo cards into rows: for `collection_items` build `{collection, slug, sort_order, image, data:{...fields}, status:'published'}`; for blog, `blog_posts` rows (title/slug/excerpt/body/image/author/category/date_label). Generate `INSERT OR IGNORE` SQL (escape). Scripts `seedcol:build|local|remote`.

- [ ] Write extractor (per-collection selector→field map, mirrors renderCard fields). Slugs: slugify title (lowercase, hyphenate), ensure unique.
- [ ] `seedcol:build` → row counts sane (services 3, projects ~6, team 4, testimonials 4, sponsors 6, faq 4, branches 5, blog ~6). Inspect SQL.
- [ ] Apply local, verify listing pages now render DB items identical to theme. Commit.

---

### Task 4: Blog detail route `/blog/:slug`
**Files:** `src/routes/detail.ts`, mod `src/index.ts` (register), `test/detail.test.ts`.

`/blog/:slug` → `loadBlogPostBySlug(env, slug)`; 404 (theme-styled) if none/draft. Render `blog-details.html` template: inject post fields (title, author, date, body richtext, image, tags) via a detail render (either Phase-2 `data-cms` field injection with a per-request value map, or a `renderBlogDetail(post)`), plus prev/next (adjacent by published_at) + approved comments (`blog_comments status='approved'`). Comments form posts to `/api/comments` (Phase 4).

- [ ] Add `loadBlogPostBySlug` + `loadAdjacent` + `loadApprovedComments` to `collections.ts`.
- [ ] Tag `blog-details.html` detail fields with `data-cms` keys (title/author/date/body/etc) OR render server-side; inject per-post values.
- [ ] Routes registered BEFORE the `*` assets fallback. Test: seeded post renders at its slug; draft → 404; unknown slug → 404.
- [ ] Commit.

---

### Task 5: Detail routes services/projects/team
Same pattern as Task 4 for `/services/:slug` (service-details.html), `/projects/:slug` (project-details.html), `/team/:slug` (team-details.html) reading `collection_items` by (collection, slug). Team detail also renders bio + skills (data fields). 404 on unknown/unpublished.

- [ ] `loadCollectionItemBySlug(env, collection, slug)`.
- [ ] Per route: register, tag/render detail fields, test (seeded item renders; unknown → 404).
- [ ] Update the listing card links (Task 2 renderCards already point to `/…/{slug}`) — verify they resolve.
- [ ] Commit.

---

## Deploy (end of phase)
- `seedcol:remote` (populate live collections + blog).
- Pre-push graph review → merge `feature/phase3-collections` → main (auto-deploy).
- Live verify: listing pages render DB items; add a blog post row → appears at `/blog` + `/blog/:slug`; delete a service row → count drops; detail pages load; 404 works.

## Self-review checklist
- Fallback proven per collection (empty → theme markup).
- All card text escaped (XSS/markup safety) except blog body richtext.
- FAQ/accordion + sliders still work with DB items (unique ids; server-rendered pre-init).
- Detail routes 404 on unpublished/unknown.
- Free-tier: collection reads module-cached.

## Exit criteria
8 collections DB-driven with fallback; blog + service + project + team detail pages live; admin-ready data model populated. Forms + admin = Phases 4-5.
