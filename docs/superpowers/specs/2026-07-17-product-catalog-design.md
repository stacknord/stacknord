# StackNord product catalog — /projects → real catalog + spec-driven product pages

Date: 2026-07-17 · Status: approved (design) · Supersedes the "Projects = photo showcase" treatment from the 2026-07-14 reshape.

## Goal

Client (Mitul) wants the site to sell the machines: a real product catalog with a **description** and a **TECHNICAL SPECIFICATION** table per product, using StackNord's own studio product photos. Reference structure = rotoriko.com (competitor, same industry). No video.

## Locked decisions (Mehul, 17 Jul 2026)

1. **`/projects` = catalog grid.** Product detail stays at the existing `/services/:slug`. No URL changes, no redirects — every "Check Details" link on the site already points at `/services/:slug`.
2. **Specs = scraped Rotoriko values as seeded defaults**, re-coded to StackNord model numbers, **flagged for Mitul to verify** against his real machines before handoff.
3. **Catalog = 5 photo-backed products.** Wire-rope hoist NOT included.
4. **Pagination built, controls render only when `total > 9`** → invisible today (5 products), automatic when the client adds more.
5. **Gallery per product** (multi-photo, theme's venobox lightbox).
6. **Card copy = existing StackNord DB copy**, trimmed to card length. No new marketing copy, no Rotoriko sentences.
7. **Admin must be able to change gallery images AND spec text** (not just seeded by Claude).

## Copyright / accuracy position (settled)

- Spec **numbers** = facts (dimensions, capacities, voltages) → not copyrightable → safe to reuse. Earlier caution dropped.
- **Model codes MUST be re-coded.** `ROTOPT2525` / `ROTOMSTCK1601` / `ROTOFESTCKW3515` etc. carry Rotoriko's brand (`ROTO*`) → trademark exposure + reads as copy-paste to any buyer who searches the code.
- **Rotoriko's marketing prose is still off-limits** (competitor + copyright) — see the DON'T-list in `.superpowers/sdd/rotoriko-tone-notes.md`. Card/detail copy comes from StackNord's existing original body text.
- **Accuracy risk is the real risk, not copyright.** These are Rotoriko's machines' numbers. If StackNord's units differ, the site advertises specs its machines don't meet. Every seeded number ships **UNVERIFIED** and is listed in "Open items → client" below. Project rule "NO invented company facts/numbers" still holds.
- The two source pages with internal contradictions (drum lifter 300 vs 500 kg; scissor lifter 380 vs 440 V) map to products **not in this catalog** → moot. Not seeded, not published.

## Catalog (5 products, all photo-backed)

Existing `collection_items` rows, `collection='services'` — no new products invented:

| id | slug | Spec source (Rotoriko table → re-coded) |
|---|---|---|
| 1 | `manual-pallet-truck` | Manual Pallet Truck, standard columns (`ROTOPT2525`/`ROTOPT0303`) |
| 2 | `manual-pallet-truck-high-capacity` | Manual Pallet Truck, heavy columns (`ROTOPTB0303`/`ROTOPT0505`) |
| 3 | `manual-stacker` | Manual Stacker (`ROTOMSTCK1601`/`1602`) |
| 34 | `semi-electric-stacker` | Semi Automatic Electric Stacker (`ROTOSESTCK0302`) |
| 35 | `electric-stacker` (full-electric walkie) | Walkie Type Full Electric Stacker (`ROTOFESTCKW3515`) |

**Proposed StackNord model codes** (needs Mitul's confirmation — placeholder scheme, not a fact):
`SN-PT-2500`, `SN-PT-3000`, `SN-PT-3000B`, `SN-PT-5000`, `SN-MS-1610`, `SN-MS-1620`, `SN-SES-2000`, `SN-FES-W1500`.

**Excluded, with reason:**
- **Wire-rope hoist** (`services` id 36, `projects` id 9) — real product but **no photo anywhere in Assets** and no spec source. Both rows → `status='archived'` (hide-don't-delete; restorable). ⚠ Mitul believed he had removed it; verified 17 Jul it is still `published` and rendering live.
- **Drum lifter / scissor lifter / self-loading stacker / stand-on stacker / electric+semi-electric hand pallet trucks** — Rotoriko sells them; **no StackNord photos exist and no evidence StackNord stocks them**. Adding = inventing company facts + faking product photos. Excluded.

Photo audit (29 files, `Assets/STACKNORD/ALL PRODUCT/drive-download-20260710T054541Z-2-001`): all studio cutouts of StackNord-branded machines. Coverage = manual hand pallet trucks (~7, blue/yellow/orange colour variants, **all manual — none powered**), manual stackers (~9, yellow + blue), semi-electric stackers (~4), full-electric walkie stackers (~9). Zero hoist/drum/scissor frames.

## Architecture

### Catalog listing — `/projects`
- `src/templates/projects.html`: list slot `data-cms-list="projects"` → **`data-cms-list="services:catalog"`**.
- `src/lib/cards.ts`: new `renderCard["services:catalog"]` — product card (photo, title, category, card blurb, "Check details" → `/services/:slug`). Follows the existing `<coll>:<variant>` suffix convention already used for `:carousel`/`:card`.
- Page-header + nav copy: "Projects"/"Our Projects"/"Product Showcase" → **Products** (content keys, no template churn).
- `projects` showcase rows (ids 4-9) → `status='archived'`; their photos are reused as product gallery frames.

### Pagination
- Server-side, `?page=N`, `PAGE_SIZE = 9`.
- `injectLists(res, env)` gains a `page` arg → `injectLists(res, env, page)`; `pages.ts` reads `c.req.query("page")`. HTMLRewriter has no request access, so the page number must be threaded in explicitly.
- Controls render into a re-added `.pagination-wrap` container **only when `total > PAGE_SIZE`** (the theme's dummy paginator was deleted on 14 Jul — re-add markup, real links this time).
- Out-of-range `page` clamps to the last valid page (never 404, never an empty grid).

### Product detail — `/services/:slug`
`src/templates/service-details.html` gains two sections mirroring Rotoriko's structure:
- **PRODUCT GALLERY** — venobox lightbox (already in theme, same mechanism the old showcase used).
- **TECHNICAL SPECIFICATION** — HTML `<table>`, horizontally scrollable on mobile (`overflow-x:auto` wrapper — spec tables are wide; page body must never scroll sideways).

`setServiceFields()` in `src/routes/detail.ts` builds both as HTML strings and richtext-injects them — the exact pattern `member.skills` already uses. Empty/missing specs → slot unset → theme fallback stands (nothing blank, nothing 500s), consistent with the existing fallback contract.

### Data model — no migration
Reuses `collection_items.data` (JSON blob):

```
data.specs   = { columns: ["Parameter","Unit","SN-PT-2500", …],
                 rows:    [["Capacity","kg","2500"], …] }
data.gallery = ["/assets/img/products/manual-pallet-truck-1.webp", …]
```

Shape matches `docs/reference/rotoriko-products.json` → seeding is a direct transform.

### Escaping (non-negotiable)
Every spec cell + gallery URL renders through `esc()`. Card/spec fields stay **plain text**, stored as `textContent`, never innerHTML — per the locked plain-text card model. A denylist/raw-HTML sanitiser must NOT be reintroduced here (proven bypassable — see global LESSONS). Gallery URLs are attribute-escaped and validated as same-origin `/assets/` or `/media/` paths.

## Images

- 29 photos → vision-classify per product → pick 1 hero + 3-5 gallery frames each → WebP, ~250 KB cap, via Pillow.
- **Seeded photos ship as static assets** in `public/assets/img/products/` via git — **not** `wrangler r2 object put`, which hangs repeatedly on this network (global LESSONS). Static assets are served free by Workers, never touching the Worker.
- **Admin uploads still go to R2** through the panel's media library — that path uses the Worker's R2 binding and works fine. The hang is CLI-only. Both `/assets/…` and `/media/…` URLs render identically.
- Hero replaces the current AI `ctx-*.webp` on each product card (real machines > generated art).

## Admin editing (client-facing requirement)

- `COLLECTION_FIELDS.services` (in `src/routes/admin-collections.ts`) gains `specs` + `gallery`; both added to `TEXTAREA_FIELDS`.
- **Specs = TSV textarea.** Mitul pastes tab-separated rows straight from a spec sheet/Excel; parsed to `{columns, rows}` on save, rendered back as TSV on edit. Chosen over a JSON textarea (non-technical client) and over a grid editor (YAGNI for 5 products).
- **Gallery = one URL per line**, plus an **"Upload & append"** button reusing the existing media-upload endpoint → uploads to R2 and appends the returned `/media/<key>` URL. This is what makes images client-changeable, not just seeded.
- **Inline edit-mode**: gallery frames get `data-ci-img="services:<id>:gallery.<n>"`. `src/routes/admin-inline.ts` currently requires a flat, pre-existing key (`hasOwnProperty(data, field)`), so it gains **bounded** indexed-path support: `gallery.<n>` only, integer index, must be within the existing array's bounds, no key creation. Spec-table cells are **not** inline-editable (nested table; admin panel is the editor) — a deliberate scope line.
- ⚠ Any new editable nested inside a `[data-cms-bg]` hits the tap-routing trap; the existing capture-phase guard is general and covers it, but verify.
- Bump `EDIT_ASSET_VERSION` in `editmode.ts` on any edit-mode.js/css change or admins get a stale cached asset.

## Verification

- **Vitest**: catalog card count; pagination boundaries (page 1, last page, `?page=99` clamps, `?page=abc`); spec table renders from `data.specs`; missing specs → theme fallback (no crash); `esc()` on a hostile spec cell / gallery URL; archived rows absent from the grid; `/services/:slug` still 200s.
- **`npx tsc --noEmit`** (full, non-incremental) — `tsc -b` passes files with undefined references when `.tsbuildinfo` is stale (global LESSONS).
- **Real browser walk** of `/projects` + all 5 detail pages — a clean typecheck is not proof it runs.
- **Playwright at 390 px** (`slate-capture/stacknord-mob.mjs`), overflow must be 0. Headless-Edge at 390 px reports a false right-clip — trust Playwright.
- `node scripts/scan-tag-leaks.mjs <urls>` → must be 0. `node scripts/audit-editability.mjs <urls>` → no new uneditable text/img.
- Confirm hoist archival: `/projects` and nav show no hoist; `/services/wire-rope-hoist` 404s.

## Non-goals

- No new routes, no `/products` URL, no redirects, no template restructuring.
- No video (explicitly excluded by client).
- No spec-cell inline editing on the live page.
- No new products beyond the 5 photo-backed ones.
- No Rotoriko prose, ever.

## Open items → client (Mitul), before handoff

1. **Verify every seeded spec number** against the real machines. All ship UNVERIFIED. This is the one item that can make the site factually wrong about its own products.
2. **Confirm or replace the proposed `SN-*` model codes.**
3. **Wire-rope hoist**: send a real photo + spec sheet to restore it (one status flip from `archived`).
4. Optional: confirm whether the yellow vs blue stackers are distinct SKUs or colour variants (treated as colour variants of one product here).
