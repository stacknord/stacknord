# StackNord product catalog — /projects → real catalog + spec-driven product pages

Date: 2026-07-17 · Status: approved (design) · Supersedes the "Projects = photo showcase" treatment from the 2026-07-14 reshape.

## Goal

Client (Mitul) wants the site to sell the machines: a real product catalog with a **description** and a **TECHNICAL SPECIFICATION** table per product, matching the category range of rotoriko.com (competitor, same industry), plus full add/update/remove control from the admin panel. No video.

## Locked decisions (Mehul, 17 Jul 2026)

1. **`/products` = catalog grid** (Mehul, 17 Jul, mid-execution: *"do not use a project but use products in all places like header, links and all other places"*). **Supersedes** the earlier "keep `/projects`" decision. `/projects` → **301** to `/products` (old links keep working). The word "project" must not appear in any user-visible place: URL, nav, header, breadcrumb, page title, link label. Product detail stays at `/services/:slug` (contains no "project"; every "Check Details" link already points there). Internal identifiers — the `projects`/`services` DB collection names, `project.*` content keys, template filenames — are NOT user-visible and stay as they are (renaming them is migration risk for zero client benefit).
2. **Catalog = Rotoriko's full 10-category range** ("we want them all which rotoriko have"). Treated as the client confirming he stocks them — see Risks.
3. **Specs = scraped Rotoriko values as seeded defaults**, re-coded to StackNord model numbers, shipping **UNVERIFIED** pending Mitul.
4. **Pagination** built; controls render only when `total > 9` → with 12 cards it renders (2 pages).
5. **Gallery per product** (multi-photo, theme's venobox lightbox).
6. **Existing product copy reused** and trimmed for cards; **new products get fresh original copy**. No Rotoriko sentences, ever.
7. **Admin can add / update / remove products**, and change gallery images + spec text.
8. **Rotoriko's product photographs are NOT used.** Missing photos → Imagen 4 generation (~$0.25 Vertex credit), replaced by Mitul's real photos before handoff.
9. Wire-rope hoist excluded (Mehul is removing it).

## Copyright / accuracy position (settled)

- Spec **numbers** = facts (dimensions, capacities, voltages) → not copyrightable → safe to reuse.
- **Model codes MUST be re-coded.** `ROTOPT2525` / `ROTOMSTCK1601` / `ROTOFESTCKW3515` carry Rotoriko's brand (`ROTO*`) → trademark exposure + reads as copy-paste to any buyer who searches the code.
- **Rotoriko's marketing prose stays off-limits** (competitor + copyright) — DON'T-list in `.superpowers/sdd/rotoriko-tone-notes.md`.
- **Rotoriko's product photos stay off-limits.** Raised 17 Jul and declined: the site is already public (no auth, no staging step), Rotoriko is the one party certain to recognise its own studio photography on a rival's sales page, and the photos depict *their* machines — so cards would misrepresent what StackNord ships. Placeholder-now-swap-later does not change that. Imagen 4 is the agreed substitute.
- **Accuracy is the real risk, not copyright.** Every seeded number is Rotoriko's machine's figure and ships UNVERIFIED. Project rule "NO invented company facts/numbers" still holds.

### Known source contradictions — LIVE, must not be propagated blindly
These two products are now in scope, so the errors matter (an earlier draft wrongly called them moot):
- **Hydraulic Drum Lifter** — prose says 500 kg, spec table says **300 kg**. Seed 300 (the table is more precise and model code `ROTODL300` corroborates). Flag for Mitul.
- **Scissor Lifter** — prose says 440 V, spec table says **380 V** (3 kW/380V50hz). Seed 380. Flag for Mitul.
- Semi Electric Hand Pallet Truck table has transcription typos (`1730%700x1325`, `5650/685`, `bC`, `P68`). Seed the corrected readings (`1730x700x1325`, `550/685`, `DC`, `IP68`) — each matches the Full-Electric variant's equivalent row — and flag.

## Catalog — 10 categories / 12 product rows

`collection_items`, `collection='services'`. Existing rows keep their ids, slugs and copy.

| # | Product | Row | Photo source |
|---|---|---|---|
| 1 | Manual Pallet Truck | id 1 (existing) | Real — hand pallet truck shots |
| 2 | Manual Pallet Truck – High Capacity | id 2 (existing) | Real |
| 3 | Manual Stacker | id 3 (existing) | Real — yellow stacker |
| 4 | Manual Stacker – High Capacity | NEW | Real — blue stacker (pending Mitul's confirm it's a distinct capacity, not a colourway) |
| 5 | Self-Loading Stacker | NEW | **Imagen 4** |
| 6 | Semi-Automatic Electric Stacker | id 34 (existing) | Real — yellow semi-electric |
| 7 | Walkie Full-Electric Stacker | id 35 (existing) | Real — blue walkie |
| 8 | Stand-On Full-Electric Stacker | NEW | `_DSC4218` (has a fold-down stand-on platform) if Mitul confirms; else **Imagen 4** |
| 9 | Hydraulic Drum Lifter | NEW | **Imagen 4** |
| 10 | Scissor Lifter | NEW | **Imagen 4** |
| 11 | Full-Electric Hand Pallet Truck | NEW | **Imagen 4** |
| 12 | Semi-Electric Hand Pallet Truck | NEW | **Imagen 4** |

Spec source per row = the matching table in `docs/reference/rotoriko-products.json`, re-coded to `SN-*` model numbers. **Proposed scheme (placeholder, needs Mitul's confirmation):** `SN-PT-2500`, `SN-PT-3000`, `SN-PT-3000B`, `SN-PT-5000`, `SN-MS-1610`, `SN-MS-1620`, `SN-SLS-1000`, `SN-SES-2000`, `SN-FES-W1500`, `SN-FES-S2000`, `SN-DL-300`, `SN-SL-500`, `SN-EPT-3000`, `SN-SPT-3000`.

**Excluded:** wire-rope hoist (`services` id 36, `projects` id 9) → `status='archived'`. ⚠ Verified 17 Jul: both rows are still `published` and rendering live — Mehul's removal did not persist.

**Photo audit** (29 files, `Assets/STACKNORD/ALL PRODUCT/drive-download-20260710T054541Z-2-001`): ~6-8 distinct StackNord-branded machines, each shot from 3-5 angles (the angles feed the galleries). Covers manual hand pallet trucks (all **manual** — none powered), manual stackers (yellow + blue), semi-electric stackers, full-electric walkie stackers, and one possible stand-on unit. No drum lifter / scissor lifter / self-loading / electric-pallet-truck frames.

## Architecture

### Catalog listing — `/projects`
- `src/templates/projects.html`: list slot `data-cms-list="projects"` → **`data-cms-list="services:catalog"`**.
- `src/lib/cards.ts`: new `renderCard["services:catalog"]` — product card (photo, title, category, card blurb, "Check details" → `/services/:slug`). Follows the existing `<coll>:<variant>` suffix convention (`:carousel`/`:card`).
- Page-header + nav copy: "Projects"/"Our Projects"/"Product Showcase" → **Products** (content keys, no template churn).
- `projects` showcase rows (ids 4-9) → `status='archived'`; their photos are reused as product gallery frames.

### Pagination
- Server-side, `?page=N`, `PAGE_SIZE = 9`.
- `injectLists(res, env)` gains a `page` arg → `injectLists(res, env, page)`; `pages.ts` reads `c.req.query("page")`. HTMLRewriter has no request access, so the page number must be threaded in explicitly.
- Controls render into a re-added `.pagination-wrap` container **only when `total > PAGE_SIZE`** (the theme's dummy paginator was deleted 14 Jul — re-add markup, real links this time).
- Out-of-range/garbage `page` clamps to a valid page (never 404, never an empty grid).

### Product detail — `/services/:slug`
`src/templates/service-details.html` gains two sections mirroring Rotoriko's *structure* (not its words):
- **PRODUCT GALLERY** — venobox lightbox. `venobox.min.css` + `venobox.min.js` are **already loaded** on this template (verified) → wiring only, no new library.
- **TECHNICAL SPECIFICATION** — HTML `<table>` inside an `overflow-x:auto` wrapper (spec tables are wide; the page body must never scroll sideways on mobile).

`setServiceFields()` in `src/routes/detail.ts` builds both as HTML strings and richtext-injects them — the pattern `member.skills` already uses. Empty/missing specs → slot unset → theme fallback stands (nothing blank, nothing 500s).

### Data model — no migration
Reuses `collection_items.data` (JSON blob):

```
data.specs   = { columns: ["Parameter","Unit","SN-PT-2500", …],
                 rows:    [["Capacity","kg","2500"], …] }
data.gallery = ["/assets/img/products/manual-pallet-truck-1.webp", …]
```

Shape matches `docs/reference/rotoriko-products.json` → seeding is a direct transform.

### Escaping (non-negotiable)
Every spec cell + gallery URL renders through `esc()`. Card/spec fields stay **plain text**, stored as `textContent`, never innerHTML — per the locked plain-text card model. A denylist/raw-HTML sanitiser must NOT be reintroduced (proven bypassable — global LESSONS). Gallery URLs are attribute-escaped and validated as same-origin `/assets/` or `/media/` paths.

## Images

- 29 real photos → vision-classify per product → 1 hero + 3-5 gallery frames each → WebP, ~250 KB cap (Pillow).
- **Seeded photos ship as static assets** in `public/assets/img/products/` via git — **not** `wrangler r2 object put`, which hangs repeatedly on this network (global LESSONS). Static assets are served free by Workers, never touching the Worker.
- **Admin uploads still go to R2** through the panel's media library — that path uses the Worker's R2 binding and works fine. The hang is CLI-only. `/assets/…` and `/media/…` URLs render identically.
- **Imagen 4** (`imagen-4.0-generate-001`, us-central1, Vertex $300 credit, ~$0.04/img) for the 5-6 photo-less products. Reuse the July prompt style (red-polo workers, yellow/blue machines, clean warehouse) for visual consistency. ⚠ No brand names in prompts (safety filter → raw `KeyError 'bytesBase64Encoded'`). Raw PNGs gitignored; WebP committed.
- Hero replaces the current AI `ctx-*.webp` on cards that now have real machine photos.

## Admin — add / update / remove products (already exists; extend)

`/admin/collections/services` **already** provides Add new / edit / Delete, and Delete is a **soft delete** (`status='archived'`, excluded from every public + admin list, restorable) — verified 17 Jul, matches the hide-don't-delete rule. Work needed:

- `COLLECTION_FIELDS.services` (`src/routes/admin-collections.ts`) currently `["title","body","icon","readMoreLabel"]` → add **`specs`** + **`gallery`**; add both to `TEXTAREA_FIELDS`. This alone gives the new fields inputs on the existing add/edit forms.
- **Specs = TSV textarea.** Mitul pastes tab-separated rows from a spec sheet/Excel; parsed to `{columns, rows}` on save, rendered back as TSV on edit. Chosen over JSON (non-technical client) and over a grid editor (YAGNI).
- **Gallery = one URL per line**, plus an **"Upload & append"** button reusing the existing media-upload endpoint → uploads to R2, appends the returned `/media/<key>` URL. This is what makes images client-changeable rather than Claude-seeded.
- **Inline edit-mode**: gallery frames get `data-ci-img="services:<id>:gallery.<n>"`. `src/routes/admin-inline.ts` requires a flat, pre-existing key (`hasOwnProperty(data, field)`), so it gains **bounded** indexed-path support: `gallery.<n>` only, integer index, must be within the existing array's bounds, no key creation. Spec cells are **not** inline-editable (nested table; the admin panel is the editor) — deliberate scope line.
- ⚠ Any new editable nested inside a `[data-cms-bg]` hits the tap-routing trap; the existing capture-phase guard is general but must be verified.
- Bump `EDIT_ASSET_VERSION` in `editmode.ts` on any edit-mode.js/css change or admins get a stale cached asset.

## Verification

- **Vitest**: catalog card count; pagination boundaries (page 1, last page, `?page=99` clamps, `?page=abc`); spec table renders from `data.specs`; missing specs → fallback, no crash; `esc()` on a hostile spec cell / gallery URL; TSV round-trip (parse → render → parse); archived rows absent; `/services/:slug` still 200s; gallery index write rejects out-of-bounds.
- **`npx tsc --noEmit`** (full, non-incremental) — `tsc -b` passes files with undefined references when `.tsbuildinfo` is stale (global LESSONS).
- **Real browser walk** of `/projects` (both pages) + every detail page — a clean typecheck is not proof it runs.
- **Playwright at 390 px** (`slate-capture/stacknord-mob.mjs`), overflow must be 0. Headless-Edge at 390 px reports a false right-clip — trust Playwright.
- `node scripts/scan-tag-leaks.mjs <urls>` → 0. `node scripts/audit-editability.mjs <urls>` → no new uneditable text/img.
- Confirm hoist archival: no hoist on `/projects` or nav; `/services/wire-rope-hoist` 404s.
- Exercise the real admin path end-to-end: add a product, edit its specs, upload a gallery image, delete it, restore it.

## Risks

1. **Stock risk (client-owned).** Listing all 10 Rotoriko categories assumes Mitul stocks all 10. If he doesn't, the site advertises machines he cannot ship. Raised 17 Jul; Mehul confirmed the range. Mitul should sanity-check the list before launch.
2. **Spec accuracy.** All numbers are Rotoriko's. See Open items #1 — this is the item that can make the site factually wrong about its own products.
3. **AI product imagery.** Generated images depict plausible-but-not-actual machines. Acceptable only as a pre-handoff placeholder; must be replaced with Mitul's photos before stacknord.com goes live.

## Non-goals

- No new routes, no `/products` URL, no redirects, no template restructuring.
- No video (explicitly excluded).
- No spec-cell inline editing on the live page.
- No Rotoriko prose or photography, ever.

## Open items → client (Mitul), before handoff

1. **Verify every seeded spec number** against the real machines. All ship UNVERIFIED.
2. **Confirm or replace the proposed `SN-*` model codes.**
3. **Send real photos** for: self-loading stacker, hydraulic drum lifter, scissor lifter, full-electric hand pallet truck, semi-electric hand pallet truck (AI placeholders until then).
4. **Confirm the 10-category range** matches what StackNord actually stocks.
5. **Blue vs yellow manual stacker** — distinct capacities (2 products) or one product in two colours? Built as two pending his answer.
6. **`_DSC4218`** — is that the stand-on full-electric stacker?
7. Wire-rope hoist: send photo + spec sheet to restore it (one status flip).
