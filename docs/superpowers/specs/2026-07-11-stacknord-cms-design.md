# StackNord — Dynamic CMS on Cloudflare — Design Spec

**Date:** 2026-07-11
**Client:** Mitul (StackNord logistics site)
**Source theme:** `../new/` — 10-page jQuery + GSAP + Bootstrap + Swiper static logistics theme
**Goal:** Turn the static theme into a database-driven site with a single admin panel where the client can edit *all* marketing text and images, manage a dynamic blog, and receive form leads — deployed entirely on Cloudflare, running at $0/month at low traffic.

---

## 1. Constraints & decisions (locked in brainstorming)

| Decision | Choice |
|---|---|
| Edit scope | **All marketing content, organized by section** (not every DOM node individually) |
| Blog | **Full dynamic blog** — admin creates/edits/deletes posts; build the `blog-details` route |
| Forms | **Save to DB + email the client** on submit; leads viewable in admin |
| Admin auth | **Simple built-in password** (hashed) + signed session cookie. No external identity provider |
| Hosting | **Cloudflare Workers** (all-Cloudflare stack) |
| Domain | Owned at **GoDaddy**; move **nameservers to Cloudflare** (DNS + SSL free). Registration stays at GoDaddy |
| Reuse | Keep the theme's HTML/CSS/JS as-is; inject content at the edge. **No framework rebuild** |

---

## 2. Architecture

```
GoDaddy domain (NS → Cloudflare)
        │
        ▼
Cloudflare Worker (Hono router)
  ├── Static assets binding  ── theme CSS / JS / images  (free, unlimited, no Worker invocation)
  ├── Public renderer        ── fetch theme HTML asset → HTMLRewriter injects content from D1 → cache
  ├── Dynamic routes         ── /blog, /blog/:slug, /services/:slug, /projects/:slug
  ├── Form API               ── /api/contact /api/quote /api/subscribe /api/comments
  └── /admin/*               ── password-gated dashboard (content, collections, blog, media, leads)
        │
        ├── D1 (SQLite)  ── content, blog_posts, collection_items, submissions, blog_comments, subscribers, admin
        └── R2           ── uploaded/replaced images (zero egress)
```

**Stack:** Cloudflare Workers + Static Assets · [Hono](https://hono.dev) router · Wrangler (build/deploy) · TypeScript · D1 · R2 · `HTMLRewriter` (built into Workers) · Resend (email) · Turnstile (spam).

**Why this shape:** the theme is a bought static template with no build system. The cheapest, lowest-risk path is to **keep the exact HTML/CSS/JS and inject dynamic content at the edge**, rather than port ~200 content strings into a framework. Static assets (CSS/JS/images) are served directly by Cloudflare — free and unlimited, and they never invoke the Worker. Only HTML page renders run through the Worker.

---

## 3. Content model (grounded in the real theme)

Measured by mapping all 10 pages:

- **Global (shared header / topbar / footer / newsletter / social):** ~35 text fields + 2 image slots (logos) — stored **once**, rendered on every page.
- **Per-page section content:** hero sliders, about, services headings, counters, process, CTA bands, quote blocks, page headers, contact info, etc.
- **Total unique editable text fields:** **~208**
- **Total image slots:** **~34** (includes CSS background images, not just `<img>`)

### Editing model
Each editable spot in the theme HTML gets a stable attribute:
- `data-cms="hero.title"` — inner text/HTML replaced from `content` table
- `data-cms-img="about.imageMain"` — `src` replaced (value = R2 URL)
- `data-cms-bg="pageHeader.bgImage"` — inline `background-image` / CSS variable injected
- `data-cms-attr="header.trackBtnUrl:href"` — a specific attribute replaced (key:attr, colon separator)

**The original theme text/image is the fallback.** If a key is missing or empty, the theme's built-in value renders — nothing ever breaks, and pages stay SEO-valid (real content in the served HTML, no flash-of-empty-content).

### Dynamic collections (admin add / edit / delete / reorder) — 8
`services`, `projects`, `team_members`, `testimonials`, `sponsors`, `faq_items`, `branches`, `blog_posts`.

Collections that also power a `/…/:slug` detail page carry extra fields:
- **`services`** (card + detail): image, icon, title, slug, summary, body (rich-text).
- **`projects`** (card + detail): image, category, title, slug, client_name, project_cost, handover_date, intro/body (rich-text), feature bullets, gallery images[]. Prev/next auto-derived by sort order.
- **`team_members`** (card + detail): photo, name, position, slug, socials (facebook/twitter/instagram/tiktok), **bio (rich-text)**, **skills (list of {label, percent})**. *(bio + skills are new fields the detail template needs beyond the card.)*

### Fixed-count sections (editable in place, no add/remove)
Hero slides, counters/stats, process steps, marquee items, promo icon blocks, feature tabs, skill bars, contact-info items. These are managed as grouped content fields, not full CRUD collections.

---

## 4. Data model (Cloudflare D1)

| Table | Purpose | Key columns |
|---|---|---|
| `content` | Every flat text/image/background field | `key` PK, `value`, `type` (text\|richtext\|image\|url), `page`, `updated_at` |
| `blog_posts` | Blog (grid cards, home teasers, sidebar recent, detail page) | `id`, `slug` UNIQUE, `title`, `excerpt`, `body` (rich HTML), `image`, `author`, `category`, `date_label`, `tags`, `status`, `published_at`, timestamps |
| `collection_items` | Generic CRUD store for the 8 collections | `id`, `collection`, `sort_order`, `image`, `data` (JSON blob of item fields), `status`, timestamps |
| `submissions` | Contact + quote leads | `id`, `form_type`, `name`, `email`, `phone`, `departure`, `destination`, `weight`, `freight_type`, `message`, `ip`, `status`, `created_at` |
| `blog_comments` | Reader comments (moderated) | `id`, `post_id`, `parent_id`, `name`, `email`, `comment`, `status` (pending\|approved\|spam), `created_at` |
| `subscribers` | Newsletter signups (replaces dead Mailchimp) | `id`, `email` UNIQUE, `status`, `created_at` |
| `admin` | Single CMS login | `id`, `username` UNIQUE, `email`, `password_hash`, `reset_token`, `reset_expires`, `last_login`, `created_at` |

One generic `collection_items` table (JSON `data` per item) avoids table sprawl across 8 collections while keeping queries simple (`WHERE collection = ? ORDER BY sort_order`). Migrations managed via Wrangler D1 migrations.

**Status / visibility (supports the hide-don't-delete rule in §7):** `blog_posts.status` and `collection_items.status` take `published | hidden | archived`; public queries filter `status = 'published'`, admin excludes `archived` from default lists. Per-page visibility is stored as boolean `hidden` flags in the `content` table (keys like `page.about.hidden`); the router and nav renderer treat a hidden page as non-existent publicly while preserving its content. No row is ever hard-deleted from the admin UI — "delete" sets `archived`, restorable from an Archive view.

---

## 5. Rendering & caching

1. Request hits the Worker. Static asset (`.css/.js/.png/...`)? → served directly by the assets binding, Worker not invoked.
2. HTML route → Worker fetches the theme HTML template via `env.ASSETS.fetch()`.
3. Load the content map for that page from D1 (one query) + any collections it needs.
4. Stream through `HTMLRewriter`, swapping `data-cms*` targets.
5. Cache the rendered HTML in the **Cache API**, keyed with a global `content_version` stamp.
6. **On any admin save → bump `content_version`** → all cached pages invalidate instantly. Edits go live immediately, and steady-state traffic mostly serves from edge cache (D1 barely touched).

**Special handling (from theme audit):**
- **Odometer counters** — write the `data-count` integer attribute (the visible `00` is a JS placeholder), not the text.
- **Swiper/Slick sliders** (hero, projects, testimonials, sponsors) — inject items server-side *before* the theme JS initializes so sliders don't render collapsed.
- **CSS backgrounds** (page-header hero, quote/CTA bands) — inject inline style / CSS custom property, verified against `main.css`.
- **Obfuscated emails** — theme uses Cloudflare `__cf_email__` obfuscation; store plain email in CMS, output plain (or re-obfuscate) so it doesn't render garbled.

---

## 6. Dynamic routes (templates, not flat pages)

- `/blog` → `blog-grid.html` + `blog_posts` (paginated); sidebar recent auto-derived from latest posts.
- `/blog/:slug` → `blog-details.html` + post body + threaded approved comments; prev/next auto-linked. **Real permalinks the theme never had.**
- `/services/:slug` → `service-details.html` + a `services` collection item (body = one rich-text field).
- `/projects/:slug` → `project-details.html` (now supplied) + a `projects` collection item.
- `/team/:slug` → `team-details.html` (now supplied) + a `team_members` collection item. **In v1** (was deferred; template now provided).

All are **server-rendered** by the Worker (template filled → HTML served), so the theme's `main.js` runs on a complete DOM and sliders / animations / skill-bars need **no re-init**. Confirmed against both detail templates.

---

## 7. Admin panel (`/admin`)

Server-rendered (Hono JSX / HTML templates — no heavy SPA). Sections:
- **Login** — username + password (hashed with a slow KDF: PBKDF2/scrypt via Web Crypto), HMAC-signed httpOnly session cookie. Password is never stored or logged in plaintext; the production hash is set as a Wrangler secret / seeded into `admin.password_hash`.
- **Change / reset password** — Settings → change password (verify current → set new hash). **Forgot password**: request a reset → a one-time `reset_token` (short expiry) is emailed to `admin.email` via Resend → sets a new hash. The password itself is never recoverable (hash is one-way) but is always resettable; a manual owner/agency reset (re-seed the hash) is the backstop.
- **Site content** — grouped by section (Global, Home, About, Company, Contact, FAQ, …). Text inputs / textareas / rich-text where needed. Live edit of all ~208 fields.
- **Media** — drag-drop image replace per image slot; uploads to R2; picker reused across fields. Icon fields use an **icon-picker** mapped to the theme's icon-font classes (not image upload).
- **Pages** — Show/Hide toggle per page (**no hard delete** — see visibility rule below).
- **Collections** — add / edit / reorder / **hide** / archive-with-restore for the 8 collections (no instant hard delete).
- **Blog** — post list + create/edit (title, slug, cover, rich-text body, category, tags, status draft/published/archived), hide/restore, comment moderation.
- **Leads inbox** — read + mark contact/quote submissions; newsletter subscriber list export.
- **Settings** — admin email (for reset); site-identity fields (unify the currently-inconsistent topbar vs footer phone/email into one source).

### Visibility rule — hide, don't delete (safety by default)
- **Whole pages are never hard-deletable.** Each page has a `hidden` flag. Hidden ⇒ removed from nav + route returns 404 (or redirect home); content is preserved and restored with one toggle. The site cannot be structurally broken from the admin.
- **Collection items + blog posts use `status`** for the everyday hide: `published` (live), `hidden` (off the public site, still listed in admin), `archived` (soft-deleted). "Delete" in the UI sets `archived` and moves the item to an **Archive/Trash** view with a **Restore** action — no instant permanent removal. (A permanent purge, if ever needed, is a separate deliberate action from the Archive view.)
- Public rendering shows only `published` items and non-hidden pages; admin lists default to `published`+`hidden` and expose Archive separately.

---

## 8. Forms (rebuilt — current PHP endpoints are dead on Cloudflare)

| Form | New endpoint | Store | Notify |
|---|---|---|---|
| Contact | `POST /api/contact` | `submissions` | Email client (Resend) |
| Quote / quick booking | `POST /api/quote` | `submissions` | Email client (Resend) |
| Newsletter | `POST /api/subscribe` | `subscribers` | — |
| Blog comment | `POST /api/comments` | `blog_comments` (pending) | — |

- Validation + **Cloudflare Turnstile** (free) on public forms for spam protection.
- Theme's jQuery submit handlers repointed to these endpoints (fetch → JSON response, existing success/error UI reused).
- Email via **Resend** free tier (3,000/mo, 100/day — ample for leads).
- Site keyword-search overlay has no backend → v1: client-side blog filter or hide the search icon.

---

## 9. Deployment

- **Repo:** existing `stacknord` GitHub repo → **Cloudflare Workers Builds** auto-deploy on push to `main` (agency workflow: PR → Mehul merges → deploy).
- **Domain:** add the GoDaddy domain as a Cloudflare zone; switch GoDaddy nameservers to Cloudflare; attach the Worker as a custom domain. Free universal SSL.
- **Secrets (Wrangler secrets, never committed):** `ADMIN_PASSWORD_HASH`, `SESSION_SECRET`, `RESEND_API_KEY`, `TURNSTILE_SECRET`.
- **Bindings:** D1 database, R2 bucket, Static Assets, env vars.
- **Migrations + seed:** Wrangler D1 migrations create tables; a seed script imports the theme's current text/images as initial `content` + `collection_items` so the live site looks identical on day one, then becomes editable.

---

## 10. Cost (verified against Cloudflare docs, 2026-07-11)

At low traffic, **recurring infrastructure = $0/month**.

| Service | Free tier | Move to paid when |
|---|---|---|
| Workers | 100,000 dynamic page renders **/day** (~3M/mo); static assets free & unlimited | Sustained >100k renders/day, or need cron/queues → **$5/mo** Workers Paid |
| D1 | 5M row-reads/day, 100k writes/day, 5 GB | Far beyond this site's needs; effectively never for a marketing site |
| R2 | 10 GB storage, egress free | Hundreds of images fit; unlikely to exceed |
| Resend (email) | 3,000/mo, 100/day | High lead volume |
| Turnstile | Free | — |
| DNS + SSL | Free on Cloudflare | — |
| Domain | Existing GoDaddy renewal (unchanged) | — |

Only HTML renders count against the Workers free daily cap; CSS/JS/images don't. A logistics SMB site realistically stays on free tier for a long time.

---

## 11. Build risks / gotchas (carry into the plan)

1. Odometer counters → edit `data-count` attribute, not visible text.
2. Sliders must be server-rendered before init (else collapsed/blank).
3. CSS-background fields ≠ `<img>` → inject inline style/variable; verify each in `main.css`.
4. `project-details.html` + `team-details.html` never shipped → build project-details as a dynamic route; team detail out of v1.
5. `service-details` / `blog-details` are single-item **templates** → dynamic routes, body = one rich-text field (not ~11 itemised strings).
6. Contact info inconsistent across topbar/footer/quote → unify to one site-identity source.
7. Obfuscated footer email → store + render plain.
8. Icon glyphs → icon-picker field, not image upload.
9. Copyright line editable; year auto-injected (never goes stale). Remove hardcoded "Design By Mitul Topiya".
10. Fix theme typos on rebuild ("Send Massage", "Headquoters", "Newslatter", "benifits"); clean the freight-type `<select>` leftover values.
11. Sidebar "recent articles" auto-derives from latest `blog_posts` (no double entry).
12. Newsletter/search were `action="#"` placeholders → wire newsletter to `/api/subscribe`; search client-side or drop.
13. Favicon excluded from content unless client asks to manage it.
14. Both detail templates carry theme-author junk to strip **site-wide**: "Logisko" / "ThemeEaster" credits, `meta author`, a hardcoded **Cloudflare Insights beacon token**, and `__cf_email__` email obfuscation (store + render plain emails, or they show "[email protected]" off the theme's edge).
15. `project-details` sidebar references a **missing `banner-add.jpg`** and hardcoded category counts → fix/remove or make dynamic. Project hero is a fixed CSS banner (`page-banner.jpg`) shared across projects; per-project hero is optional (inject inline background). **v1 default:** shared banner, project's featured image shown in-body.
16. `team_members` collection must gain **bio** + **skills** fields for the detail page; `position` renders on the card, not the detail template.

---

## 12. Out of scope (v1) / Phase 2 candidates

- Multi-user admin / roles (single admin only).
- Multi-language.
- Advanced analytics dashboard (Cloudflare Web Analytics free is enough for v1).
- Cloudflare Access as an alternative admin gate (optional hardening).

---

## 13. Testing

- **Migrations/seed:** apply to a local + preview D1; confirm seeded site is pixel-identical to the static theme.
- **Rendering:** each page renders with injected content and correct fallback when a key is empty; sliders/counters/backgrounds work.
- **Admin:** edit a field → save → bump version → change visible on the public page after reload.
- **Forms:** submit contact/quote → row in `submissions` + email received + Turnstile blocks a bot; comment enters `pending`.
- **Blog:** create/publish a post → appears in grid, home teaser, sidebar, and at `/blog/:slug`; draft hidden.
- **Auth:** unauthenticated `/admin/*` redirects to login; session cookie required for write APIs.
- **Deploy:** push → Workers build succeeds → custom domain serves over HTTPS.

---

## 14. Scope summary

| Metric | Count |
|---|---|
| Pages | 10 |
| Editable text fields | ~208 |
| Image slots | ~34 |
| Admin-managed collections | 8 |
| Fixed-count editable sections | ~10 |
| Forms rebuilt | 4 |
| Dynamic route templates | 5 (blog list, blog detail, service detail, project detail, team detail) |
| D1 tables | 7 |
