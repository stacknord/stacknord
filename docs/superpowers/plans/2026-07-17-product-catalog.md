# StackNord Product Catalog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn `/projects` into `/products`, a paginated product catalog and give each product detail page a photo gallery + TECHNICAL SPECIFICATION table, editable by the client.

**Architecture:** Two new focused libs (`specs.ts`, `gallery.ts`) hold all parsing/rendering. `cards.ts` gains a `services:catalog` variant; `listinject.ts` gains pagination; `detail.ts` richtext-injects the spec table + gallery into `service-details.html`. Data rides on the existing `collection_items.data` JSON — no migration. Admin CRUD already exists; it only needs two new fields.

**Tech Stack:** Cloudflare Workers + Hono + D1 + R2 + TypeScript, HTMLRewriter injection, Vitest + `@cloudflare/vitest-pool-workers`, Pillow (image prep), Imagen 4 on Vertex.

**Spec:** `docs/superpowers/specs/2026-07-17-product-catalog-design.md` — read it before starting.

## Global Constraints

Every task's requirements implicitly include this section.

- **Never** use Rotoriko's prose or photography. Spec *numbers* are facts and are fine; their sentences and images are not.
- Model codes are `SN-*`. **Never** ship a `ROTO*` code — that is the competitor's brand.
- Every seeded spec number is Rotoriko's figure and ships **UNVERIFIED** pending Mitul.
- Corrected source errors — seed these values, not the prose: **Hydraulic Drum Lifter = 300 kg** (not 500), **Scissor Lifter = 380 V** (not 440), Semi-Electric Hand Pallet Truck = `1730x700x1325`, `550/685`, `DC`, `IP68`.
- All card/spec/gallery text renders through `esc()`. Card fields are **plain text**, stored as `textContent`, never innerHTML. **Do not** reintroduce a denylist/raw-HTML sanitiser (proven bypassable).
- Seeded images go to `public/assets/img/products/` via git. **Do not** use `wrangler r2 object put` — it hangs on this network. Admin uploads through the panel (Worker R2 binding) work fine.
- `PAGE_SIZE = 9`.
- Bump `EDIT_ASSET_VERSION` in `src/lib/editmode.ts` on **any** edit-mode.js/css change or admins get a stale cached asset.
- Typecheck with `npx tsc --noEmit` (full). **Never** trust `tsc -b` — it passes files with undefined references when `.tsbuildinfo` is stale.
- Mobile checks use **Playwright at 390 px**. Headless-Edge at 390 px reports a false right-clip — do not trust it.
- No video anywhere.
- Commits: conventional-commit subject + caveman body, trailer `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`, **no** 🤖 footer.
- Branch `feat/product-catalog` → PR → **STOP**. Do not merge to `main`; Mehul merges after testing.

## File Structure

| File | Responsibility |
|---|---|
| `src/lib/specs.ts` (new) | SpecTable type; JSON↔TSV; spec-table HTML |
| `src/lib/gallery.ts` (new) | Gallery URL safety, list parsing, gallery HTML |
| `src/lib/cards.ts` (modify) | `services:catalog` card variant |
| `src/lib/listinject.ts` (modify) | Page slicing + pagination controls |
| `src/routes/pages.ts` (modify) | `/products` route, 301 from `/projects`, thread `?page` into `injectLists` |
| `src/lib/pagevis.ts` (modify) | `HIDEABLE`: `projects` → `products` |
| `src/routes/detail.ts` (modify) | Inject specs + gallery into product detail |
| `src/routes/admin-collections.ts` (modify) | `specs` + `gallery` fields, TSV round-trip |
| `src/routes/admin-inline.ts` (modify) | Bounded `gallery.<n>` indexed writes |
| `src/templates/projects.html` (modify) | Catalog list slot + pagination container |
| `src/templates/service-details.html` (modify) | Gallery + spec sections |
| `public/assets/css/main.css` (modify) | Spec table + gallery styles |
| `public/assets/img/products/*.webp` (new) | Product photos |
| `seed/products.sql` (new) | 12 products, archive hoist + showcase, nav copy |

---

### Task 1: `specs.ts` — spec data + table rendering

**Files:**
- Create: `src/lib/specs.ts`
- Test: `test/specs.test.ts`

**Interfaces:**
- Consumes: `esc` from `src/lib/collections.ts`
- Produces: `type SpecTable = { columns: string[]; rows: string[][] }`, `coerceSpecTable(v: unknown): SpecTable | null`, `parseSpecsTsv(tsv: string): SpecTable | null`, `specsToTsv(s: SpecTable): string`, `renderSpecTable(s: SpecTable): string`

- [ ] **Step 1: Write the failing test**

```ts
// test/specs.test.ts
import { describe, it, expect } from "vitest";
import { coerceSpecTable, parseSpecsTsv, specsToTsv, renderSpecTable } from "../src/lib/specs";

describe("coerceSpecTable", () => {
  it("accepts a well-formed table", () => {
    expect(coerceSpecTable({ columns: ["A", "B"], rows: [["1", "2"]] }))
      .toEqual({ columns: ["A", "B"], rows: [["1", "2"]] });
  });
  it("rejects junk", () => {
    expect(coerceSpecTable(null)).toBeNull();
    expect(coerceSpecTable({})).toBeNull();
    expect(coerceSpecTable({ columns: "A", rows: [] })).toBeNull();
    expect(coerceSpecTable({ columns: ["A"], rows: "x" })).toBeNull();
  });
  it("stringifies non-string cells and pads short rows", () => {
    expect(coerceSpecTable({ columns: ["A", "B"], rows: [[1, null]] }))
      .toEqual({ columns: ["A", "B"], rows: [["1", ""]] });
  });
});

describe("TSV round-trip", () => {
  it("parses a header + rows", () => {
    expect(parseSpecsTsv("Parameter\tUnit\tSN-PT-2500\nCapacity\tkg\t2500"))
      .toEqual({ columns: ["Parameter", "Unit", "SN-PT-2500"], rows: [["Capacity", "kg", "2500"]] });
  });
  it("returns null for empty input", () => {
    expect(parseSpecsTsv("   ")).toBeNull();
  });
  it("round-trips losslessly", () => {
    const t = { columns: ["A", "B"], rows: [["1", "2"], ["3", "4"]] };
    expect(parseSpecsTsv(specsToTsv(t))).toEqual(t);
  });
});

describe("renderSpecTable", () => {
  it("renders a scrollable table with headers and cells", () => {
    const html = renderSpecTable({ columns: ["Parameter", "Unit"], rows: [["Capacity", "kg"]] });
    expect(html).toContain("spec-table-wrap");
    expect(html).toContain("<th>Parameter</th>");
    expect(html).toContain("<td>Capacity</td>");
  });
  it("escapes hostile cells", () => {
    const html = renderSpecTable({ columns: ["<script>alert(1)</script>"], rows: [["<img onerror=x>"]] });
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toContain("<img onerror");
  });
  it("returns empty string for a table with no rows", () => {
    expect(renderSpecTable({ columns: ["A"], rows: [] })).toBe("");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/specs.test.ts`
Expected: FAIL — cannot resolve `../src/lib/specs`

- [ ] **Step 3: Write minimal implementation**

```ts
// src/lib/specs.ts
import { esc } from "./collections";

/** A product's TECHNICAL SPECIFICATION: one header row + N body rows. */
export type SpecTable = { columns: string[]; rows: string[][] };

const str = (v: unknown): string => (v == null ? "" : String(v));

/** Validate/normalise `data.specs` read from D1 (untrusted JSON blob). */
export function coerceSpecTable(v: unknown): SpecTable | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.columns) || !Array.isArray(o.rows)) return null;
  const columns = o.columns.map(str);
  if (!columns.length) return null;
  const rows = o.rows
    .filter(Array.isArray)
    .map((r) => {
      const cells = (r as unknown[]).map(str);
      // Pad/trim so every row matches the header width - a ragged row would
      // otherwise render a broken table.
      while (cells.length < columns.length) cells.push("");
      return cells.slice(0, columns.length);
    });
  return { columns, rows };
}

/** Admin edits specs as TSV (paste from a spec sheet / Excel). Line 1 = header. */
export function parseSpecsTsv(tsv: string): SpecTable | null {
  const lines = String(tsv ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return null;
  const columns = lines[0].split("\t").map((c) => c.trim());
  if (!columns.length) return null;
  const rows = lines.slice(1).map((l) => l.split("\t").map((c) => c.trim()));
  return coerceSpecTable({ columns, rows });
}

/** Render a SpecTable back to TSV for the admin textarea. */
export function specsToTsv(s: SpecTable): string {
  return [s.columns.join("\t"), ...s.rows.map((r) => r.join("\t"))].join("\n");
}

/**
 * Spec table HTML. Every cell is esc()'d - spec text is plain text and must
 * never be parsed as markup. Wrapped in an overflow-x:auto div because spec
 * tables are wide and the page body must never scroll sideways on mobile.
 */
export function renderSpecTable(s: SpecTable): string {
  if (!s.rows.length) return "";
  const head = s.columns.map((c) => `<th>${esc(c)}</th>`).join("");
  const body = s.rows
    .map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`)
    .join("");
  return `<div class="spec-table-wrap"><table class="spec-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/specs.test.ts`
Expected: PASS (10 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/specs.ts test/specs.test.ts
git commit -m "feat(specs): SpecTable type + TSV round-trip + escaped table render

Plain-text model: every cell esc()'d. Ragged rows padded to header width.
overflow-x wrap -> wide spec tables never side-scroll the page body.

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: `gallery.ts` — gallery URLs + rendering

**Files:**
- Create: `src/lib/gallery.ts`
- Test: `test/gallery.test.ts`

**Interfaces:**
- Consumes: `esc` from `src/lib/collections.ts`
- Produces: `isSafeMediaUrl(u: string): boolean`, `parseGalleryList(text: string): string[]`, `coerceGallery(v: unknown): string[]`, `renderGallery(urls: string[], itemId: number): string`

- [ ] **Step 1: Write the failing test**

```ts
// test/gallery.test.ts
import { describe, it, expect } from "vitest";
import { isSafeMediaUrl, parseGalleryList, coerceGallery, renderGallery } from "../src/lib/gallery";

describe("isSafeMediaUrl", () => {
  it("allows same-origin asset + media paths", () => {
    expect(isSafeMediaUrl("/assets/img/products/a.webp")).toBe(true);
    expect(isSafeMediaUrl("/media/products-1.webp")).toBe(true);
  });
  it("rejects everything else", () => {
    expect(isSafeMediaUrl("https://evil.com/a.png")).toBe(false);
    expect(isSafeMediaUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeMediaUrl("//evil.com/a.png")).toBe(false);
    expect(isSafeMediaUrl("/assets/../../etc/passwd")).toBe(false);
    expect(isSafeMediaUrl("")).toBe(false);
  });
});

describe("parseGalleryList", () => {
  it("splits one URL per line and drops unsafe entries", () => {
    expect(parseGalleryList("/media/a.webp\n https://evil.com/x.png \n/assets/img/b.webp\n\n"))
      .toEqual(["/media/a.webp", "/assets/img/b.webp"]);
  });
});

describe("coerceGallery", () => {
  it("keeps only safe strings from a JSON blob", () => {
    expect(coerceGallery(["/media/a.webp", 5, "javascript:x", null])).toEqual(["/media/a.webp"]);
    expect(coerceGallery("nope")).toEqual([]);
  });
});

describe("renderGallery", () => {
  it("renders one venobox anchor per image, tagged for inline edit", () => {
    const html = renderGallery(["/media/a.webp", "/media/b.webp"], 7);
    expect(html).toContain('class="venobox"');
    expect(html).toContain('data-gall="product-7"');
    expect(html).toContain('data-ci-img="services:7:gallery.0"');
    expect(html).toContain('data-ci-img="services:7:gallery.1"');
  });
  it("returns empty string with no images", () => {
    expect(renderGallery([], 1)).toBe("");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/gallery.test.ts`
Expected: FAIL — cannot resolve `../src/lib/gallery`

- [ ] **Step 3: Write minimal implementation**

```ts
// src/lib/gallery.ts
import { esc } from "./collections";

/**
 * Gallery images must be same-origin paths we serve: /assets/* (static, in
 * git) or /media/* (R2, admin uploads). Anything else - absolute URLs,
 * protocol-relative, javascript:, traversal - is rejected. This is an
 * allowlist, not a denylist, so a hostile stored value can never become a
 * live external/script URL.
 */
export function isSafeMediaUrl(u: string): boolean {
  const v = String(u ?? "").trim();
  if (!v.startsWith("/assets/") && !v.startsWith("/media/")) return false;
  if (v.startsWith("//")) return false;
  if (v.includes("..")) return false;
  return true;
}

/** Admin edits the gallery as one URL per line. */
export function parseGalleryList(text: string): string[] {
  return String(text ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(isSafeMediaUrl);
}

/** Validate `data.gallery` read from D1 (untrusted JSON blob). */
export function coerceGallery(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === "string").filter(isSafeMediaUrl);
}

/**
 * Gallery HTML. Anchors carry class="venobox" so the theme's existing
 * lightbox (main.js: $('.venobox').venobox()) picks them up on DOM ready -
 * we server-render before the theme's JS runs, so no re-init is needed.
 * data-ci-img makes each frame inline-editable (see admin-inline.ts).
 */
export function renderGallery(urls: string[], itemId: number): string {
  if (!urls.length) return "";
  const frames = urls
    .map(
      (u, i) => `<div class="col-md-4 col-6">
        <div class="product-gallery-item">
          <a class="venobox" href="${esc(u)}" data-gall="product-${itemId}"><img src="${esc(u)}" alt="img" data-ci-img="services:${itemId}:gallery.${i}" /></a>
        </div>
      </div>`,
    )
    .join("");
  return `<div class="row gy-3 product-gallery">${frames}</div>`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/gallery.test.ts`
Expected: PASS (6 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/gallery.ts test/gallery.test.ts
git commit -m "feat(gallery): allowlisted gallery URLs + venobox frame render

Allowlist /assets/* + /media/* only (no absolute/protocol-rel/traversal).
SSR before theme JS -> existing venobox init picks anchors up, no re-init.

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 3: `services:catalog` card + projects.html slot

**Files:**
- Modify: `src/lib/cards.ts` (add registry entry after the `services` entry, ~line 87)
- Modify: `src/templates/projects.html:206`
- Test: `test/listinject.test.ts` (append)

**Interfaces:**
- Consumes: `Item` type + `esc` from `collections.ts`; the `txt()` helper already in `cards.ts`
- Produces: `renderCard["services:catalog"]` — consumed by `injectLists` in Task 4

- [ ] **Step 1: Write the failing test**

```ts
// test/listinject.test.ts - append inside the existing `describe("injectLists")`
it("renders product catalog cards linking to the service detail page", async () => {
  await env.DB.prepare(
    `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
     ('services','manual-pallet-truck',1,'/assets/img/products/mpt-1.webp',
      '{"title":"Manual Pallet Truck","body":"Move loaded pallets without the strain.","category":"Pallet Trucks"}','published')`,
  ).run();

  const out = await injectLists(res(`<div data-cms-list="services:catalog">FALLBACK</div>`), env).text();

  expect(out).not.toContain("FALLBACK");
  expect(out).toContain("Manual Pallet Truck");
  expect(out).toContain('href="/services/manual-pallet-truck"');
  expect(out).toContain("/assets/img/products/mpt-1.webp");
  expect(out).toContain("Pallet Trucks");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/listinject.test.ts -t "product catalog cards"`
Expected: FAIL — output still contains `FALLBACK` (no `services:catalog` in `renderCard`, so `injectLists` returns early)

- [ ] **Step 3: Write minimal implementation**

Add to `src/lib/cards.ts`, immediately after the `services(i: Item)` entry:

```ts
  // Catalog card for /products: the product grid. Same underlying `services`
  // collection as the `services` entry above (injectLists strips the suffix),
  // but this variant carries the category eyebrow + a "Check details" CTA and
  // omits the icon - it is a product listing, not a service teaser.
  "services:catalog"(i: Item): string {
    const title = txt(i.data.title);
    const category = txt(i.data.category ?? "Products");
    const body = txt(i.data.body);
    const image = i.image || "/assets/img/post-1.jpg";
    const href = i.slug ? `/services/${i.slug}` : "/services/sample";

    return `<div class="col-lg-4 col-md-6">
            <div class="service-item wow fade-in-bottom" data-wow-delay="100ms">
              <div class="service-thumb">
                <img src="${image}" alt="thumb" data-ci-img="services:${i.id}:image" />
              </div>
              <div class="service-content">
                <span class="category" data-ci="services:${i.id}:category">${category}</span>
                <h3><a href="${href}" data-ci="services:${i.id}:title">${title}</a></h3>
                <p data-ci="services:${i.id}:body">${body}</p>
                <a class="read-more" href="${href}">Check details</a>
              </div>
            </div>
          </div>`;
  },
```

Then change `src/templates/projects.html:206`:

```html
        <div class="row gy-4" data-cms-list="services:catalog">
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/listinject.test.ts`
Expected: PASS (all existing tests + the new one)

- [ ] **Step 5: Commit**

```bash
git add src/lib/cards.ts src/templates/projects.html test/listinject.test.ts
git commit -m "feat(catalog): services:catalog card variant, /products renders products

/products list slot projects -> services:catalog. Cards link real /services/:slug.
Category eyebrow + Check details CTA; no icon (product listing, not teaser).

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 4: Pagination

**Files:**
- Modify: `src/lib/listinject.ts` (whole file)
- Modify: `src/routes/pages.ts:43`
- Modify: `src/templates/projects.html` (add container after the list row's closing `</div>`)
- Test: `test/listinject.test.ts` (append)

**Interfaces:**
- Consumes: `renderCard["services:catalog"]` (Task 3)
- Produces: `injectLists(res: Response, env: Env, page?: number): Response`, `PAGE_SIZE = 9`, `paginate<T>(items: T[], page: number, size: number): { slice: T[]; page: number; totalPages: number }`

- [ ] **Step 1: Write the failing test**

```ts
// test/listinject.test.ts - append
import { injectLists, paginate, PAGE_SIZE } from "../src/lib/listinject";

describe("paginate", () => {
  const items = Array.from({ length: 12 }, (_, i) => i);
  it("slices page 1", () => {
    expect(paginate(items, 1, 9)).toEqual({ slice: items.slice(0, 9), page: 1, totalPages: 2 });
  });
  it("slices the last page", () => {
    expect(paginate(items, 2, 9)).toEqual({ slice: items.slice(9), page: 2, totalPages: 2 });
  });
  it("clamps an over-range page to the last page", () => {
    expect(paginate(items, 99, 9).page).toBe(2);
  });
  it("clamps garbage/zero/negative to page 1", () => {
    expect(paginate(items, 0, 9).page).toBe(1);
    expect(paginate(items, -3, 9).page).toBe(1);
    expect(paginate(items, NaN, 9).page).toBe(1);
  });
  it("reports 1 total page when empty", () => {
    expect(paginate([], 1, 9)).toEqual({ slice: [], page: 1, totalPages: 1 });
  });
});

describe("catalog pagination", () => {
  async function seed(n: number) {
    for (let i = 1; i <= n; i++) {
      await env.DB.prepare(
        `INSERT INTO collection_items (collection,slug,sort_order,data,status)
         VALUES ('services',?,?,?,'published')`,
      ).bind(`p${i}`, i, JSON.stringify({ title: `Product ${i}`, body: "b" })).run();
    }
  }
  const page = (n?: number) =>
    injectLists(
      res(`<div data-cms-list="services:catalog">FALLBACK</div><div data-cms-pagination="services:catalog"></div>`),
      env,
      n,
    ).text();

  it("shows only PAGE_SIZE cards and renders controls when over the limit", async () => {
    await seed(12);
    const out = await page(1);
    expect(out).toContain("Product 1");
    expect(out).toContain("Product 9");
    expect(out).not.toContain("Product 10");
    expect(out).toContain('href="/products?page=2"');
  });

  it("renders the remainder on the last page", async () => {
    await seed(12);
    const out = await page(2);
    expect(out).toContain("Product 10");
    expect(out).not.toContain("Product 1<");
  });

  it("renders NO controls at or under the limit", async () => {
    await seed(9);
    const out = await page(1);
    expect(out).toContain("Product 9");
    expect(out).not.toContain("?page=2");
  });

  it("redirects the old /projects URL to /products, keeping ?page", async () => {
    // Registered in pages.ts, so this asserts via the real app - see the
    // pages.test.ts pattern for building it.
    const r1 = await app.request("/projects", {}, env);
    expect(r1.status).toBe(301);
    expect(r1.headers.get("location")).toBe("/products");
    const r2 = await app.request("/projects?page=2", {}, env);
    expect(r2.headers.get("location")).toBe("/products?page=2");
  });

  it("does not paginate non-catalog lists", async () => {
    await seed(12);
    const out = await injectLists(res(`<div data-cms-list="services">FALLBACK</div>`), env, 1).text();
    expect(out).toContain("Product 12");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/listinject.test.ts`
Expected: FAIL — `paginate` / `PAGE_SIZE` are not exported

- [ ] **Step 3: Write minimal implementation**

Replace `src/lib/listinject.ts` entirely:

```ts
import type { Env } from "../env";
import { loadCollection, loadBlogPosts } from "./collections";
import { renderCard } from "./cards";

export const PAGE_SIZE = 9;

// Only the product catalog paginates. Every other list (index carousels, the
// services teaser grid, blog) renders in full - slicing those would silently
// hide cards the theme expects to show.
const PAGINATED_LISTS = new Set(["services:catalog"]);
const LIST_BASE_PATH: Record<string, string> = { "services:catalog": "/products" };

export function paginate<T>(
  items: T[],
  page: number,
  size: number,
): { slice: T[]; page: number; totalPages: number } {
  const totalPages = Math.max(1, Math.ceil(items.length / size));
  // Garbage/out-of-range never 404s and never yields an empty grid - clamp.
  const p = Math.min(Math.max(Math.trunc(Number(page)) || 1, 1), totalPages);
  return { slice: items.slice((p - 1) * size, p * size), page: p, totalPages };
}

/** Theme .pagination-wrap markup, real hrefs. Empty when there's one page. */
export function renderPagination(page: number, totalPages: number, basePath: string): string {
  if (totalPages <= 1) return "";
  const href = (n: number) => (n === 1 ? basePath : `${basePath}?page=${n}`);
  const items: string[] = [];
  if (page > 1) items.push(`<li><a href="${href(page - 1)}" aria-label="Previous page"><i class="fa-regular fa-arrow-left"></i></a></li>`);
  for (let n = 1; n <= totalPages; n++) {
    items.push(
      n === page
        ? `<li><span class="active" aria-current="page">${n}</span></li>`
        : `<li><a href="${href(n)}">${n}</a></li>`,
    );
  }
  if (page < totalPages) items.push(`<li><a href="${href(page + 1)}" aria-label="Next page"><i class="fa-regular fa-arrow-right"></i></a></li>`);
  return `<ul class="pagination-wrap">${items.join("")}</ul>`;
}

export function injectLists(res: Response, env: Env, page = 1): Response {
  // Both handlers need the same page-slice maths; remember what the list
  // handler computed so the pagination handler agrees with it.
  let lastTotalPages = 1;
  let lastPage = 1;

  return new HTMLRewriter()
    .on("[data-cms-list]", {
      async element(el) {
        const name = el.getAttribute("data-cms-list");
        if (!name || !renderCard[name]) return;
        const collection = name.split(":")[0];
        const items = collection === "blog" ? await loadBlogPosts(env) : await loadCollection(env, collection);
        if (!items.length) return; // fallback: leave theme demo cards

        let shown = items;
        if (PAGINATED_LISTS.has(name)) {
          const r = paginate(items, page, PAGE_SIZE);
          shown = r.slice;
          lastTotalPages = r.totalPages;
          lastPage = r.page;
        }
        el.setInnerContent(shown.map(renderCard[name]).join(""), { html: true });
      },
    })
    .on("[data-cms-pagination]", {
      element(el) {
        const name = el.getAttribute("data-cms-pagination");
        if (!name || !PAGINATED_LISTS.has(name)) return;
        el.setInnerContent(renderPagination(lastPage, lastTotalPages, LIST_BASE_PATH[name] ?? "/"), { html: true });
      },
    })
    .transform(res);
}
```

Add the container to `src/templates/projects.html`, immediately after the `</div>` that closes `<div class="row gy-4" data-cms-list="services:catalog">`:

```html
        <div class="pagination-area" data-cms-pagination="services:catalog"></div>
```

Update `src/routes/pages.ts:43`:

```ts
      const page = Number(c.req.query("page")) || 1;
      let response = injectLists(injectContent(html(template), content), c.env, page);
```

**Rename the route to `/products` and 301 the old one** (Mehul, 17 Jul: the word "project" must not appear in any user-visible place). In `src/routes/pages.ts`, change the `STATIC_PAGES` key — the template filename stays `projects.html`, only the URL changes:

```ts
  "/products": projects,
```

Then register the redirect. Put it INSIDE `registerPages`, after the `STATIC_PAGES` loop:

```ts
  // /projects is the pre-17-Jul URL for this page. Old links, bookmarks and
  // any external inbound links must keep working -> permanent redirect,
  // preserving ?page so a deep-linked catalog page survives the move.
  app.get("/projects", (c) => {
    const page = c.req.query("page");
    return c.redirect(page ? `/products?page=${encodeURIComponent(page)}` : "/products", 301);
  });
```

Page visibility keys off the route slug, so it moves too. In `src/lib/pagevis.ts`, change the `HIDEABLE` constant entry `"projects"` → `"products"`:

```ts
export const HIDEABLE = ["about", "company", "contact", "faq", "products", "testimonials", "blog"] as const;
```

⚠ There is **no `pages` table** — visibility rides the `content` table as `page.<slug>.hidden`. Leaving `HIDEABLE` on `"projects"` means `/products` can never be hidden AND the client's existing toggle points at a dead slug. Task 10's seed migrates the matching `content` row. Also update the file's header comment, which lists "Projects" as a hideable page.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/listinject.test.ts`
Expected: PASS

- [ ] **Step 5: Verify the whole suite + types still pass**

Run: `npm test && npx tsc --noEmit`
Expected: all tests PASS, tsc silent. `detail.ts` also calls `injectLists(...)` with 2 args — the `page = 1` default keeps it compiling.

- [ ] **Step 6: Commit**

```bash
git add src/lib/listinject.ts src/routes/pages.ts src/templates/projects.html test/listinject.test.ts
git commit -m "feat(catalog): server-side pagination on /products

PAGE_SIZE=9, ?page=N. Only services:catalog paginates (other lists render full).
Garbage/over-range page CLAMPS - never 404, never an empty grid.
Controls render only when totalPages>1. HTMLRewriter has no request access ->
page threaded from pages.ts explicitly.

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 5: Product detail — gallery + spec table

**Files:**
- Modify: `src/routes/detail.ts` (imports + `setServiceFields`, ~line 117-124)
- Modify: `src/templates/service-details.html` (insert after the `service.body` `<p>`, ~line 219)
- Modify: `public/assets/css/main.css` (append)
- Test: `test/detail.test.ts` (append)

**Interfaces:**
- Consumes: `coerceSpecTable`, `renderSpecTable` (Task 1); `coerceGallery`, `renderGallery` (Task 2)
- Produces: content keys `service.specs`, `service.gallery`

- [ ] **Step 1: Write the failing test**

```ts
// test/detail.test.ts - append. Follow this file's existing app/env setup.
it("renders the spec table and gallery on a product page", async () => {
  await env.DB.prepare(
    `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
     ('services','manual-pallet-truck',1,'/assets/img/products/mpt-1.webp',?,'published')`,
  )
    .bind(
      JSON.stringify({
        title: "Manual Pallet Truck",
        body: "Move loaded pallets without the strain.",
        specs: { columns: ["Parameter", "Unit", "SN-PT-2500"], rows: [["Capacity", "kg", "2500"]] },
        gallery: ["/assets/img/products/mpt-1.webp", "/assets/img/products/mpt-2.webp"],
      }),
    )
    .run();

  const res = await app.request("/services/manual-pallet-truck", {}, env);
  expect(res.status).toBe(200);
  const html = await res.text();

  expect(html).toContain("SN-PT-2500");
  expect(html).toContain("<td>Capacity</td>");
  expect(html).toContain("spec-table-wrap");
  expect(html).toContain('data-gall="product-');
  expect(html).toContain("/assets/img/products/mpt-2.webp");
  expect(html).not.toContain("ROTOPT"); // competitor codes must never ship
});

it("falls back gracefully when a product has no specs or gallery", async () => {
  await env.DB.prepare(
    `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
     ('services','bare',1,'/assets/img/products/x.webp','{"title":"Bare","body":"b"}','published')`,
  ).run();

  const res = await app.request("/services/bare", {}, env);
  expect(res.status).toBe(200);
  const html = await res.text();
  expect(html).toContain("Specification sheet available on request");
  expect(html).not.toContain("spec-table-wrap");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/detail.test.ts -t "spec table"`
Expected: FAIL — no `SN-PT-2500` in output (template has no slot, `setServiceFields` sets no keys)

- [ ] **Step 3: Write minimal implementation**

In `src/routes/detail.ts`, add imports:

```ts
import { coerceSpecTable, renderSpecTable } from "../lib/specs";
import { coerceGallery, renderGallery } from "../lib/gallery";
```

Replace `setServiceFields`:

```ts
function setServiceFields(content: Map<string, CmsValue>, item: Item) {
  // service-details.html's page-header h2 is the title slot (same slot
  // pattern as post.title on blog-details.html), .service-featured-img the
  // image, and the first paragraph under it the body.
  content.set("service.title", { value: item.data.title ?? "", type: "text" });
  content.set("service.body", { value: item.data.body ?? "", type: "richtext" });
  if (item.image) content.set("service.image", { value: item.image, type: "image" });

  // Specs/gallery are nested structures, not plain slots - build the HTML and
  // richtext-inject the whole block (same trick member.skills uses). An empty
  // value leaves the template's own fallback copy in place (proven behaviour),
  // so a product with no spec sheet reads "available on request" rather than
  // rendering an empty table.
  const specs = coerceSpecTable(item.data.specs);
  if (specs) content.set("service.specs", { value: renderSpecTable(specs), type: "richtext" });

  // Gallery falls back to the hero image so the section is never a lone empty
  // row; hero is de-duped if it is already listed.
  const listed = coerceGallery(item.data.gallery);
  const urls = listed.length ? listed : item.image ? [item.image] : [];
  if (urls.length) content.set("service.gallery", { value: renderGallery(urls, item.id), type: "richtext" });
}
```

In `src/templates/service-details.html`, insert immediately after the `<p data-cms="service.body" …>…</p>` block (before `<div class="service-features">`):

```html
                <div class="product-gallery-section">
                  <h3>Product Gallery</h3>
                  <div data-cms="service.gallery" data-cms-type="richtext"></div>
                </div>

                <div class="product-specs-section">
                  <h3>Technical Specification</h3>
                  <div data-cms="service.specs" data-cms-type="richtext">
                    <p>Specification sheet available on request — please contact us.</p>
                  </div>
                </div>
```

Append to `public/assets/css/main.css`:

```css
/* ---- Product catalog: spec table + gallery (17 Jul 2026) ---------------- */
/* Spec tables are wide; scroll THEM, never the page body. */
.spec-table-wrap {
  overflow-x: auto;
  margin: 0 0 30px;
  -webkit-overflow-scrolling: touch;
}
.spec-table {
  width: 100%;
  min-width: 520px;
  border-collapse: collapse;
  font-size: 15px;
}
.spec-table th,
.spec-table td {
  border: 1px solid #e3e6ef;
  padding: 10px 14px;
  text-align: left;
  vertical-align: top;
}
.spec-table thead th {
  background: #1b2a5f;
  color: #fff;
  font-weight: 600;
  white-space: nowrap;
}
.spec-table tbody tr:nth-child(even) {
  background: #f7f8fc;
}
.product-gallery-section,
.product-specs-section {
  margin-top: 40px;
}
.product-gallery-item img {
  width: 100%;
  height: 180px;
  object-fit: cover;
  border-radius: 6px;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/detail.test.ts && npx tsc --noEmit`
Expected: PASS, tsc silent

- [ ] **Step 5: Commit**

```bash
git add src/routes/detail.ts src/templates/service-details.html public/assets/css/main.css test/detail.test.ts
git commit -m "feat(detail): product gallery + technical specification table

specs/gallery are nested -> build HTML + richtext-inject (member.skills trick).
No specs -> template fallback 'available on request', no empty table.
Gallery falls back to hero img. Spec table scrolls itself, never the body.

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 6: Admin — specs (TSV) + gallery fields

**Files:**
- Modify: `src/routes/admin-collections.ts` (`COLLECTION_FIELDS` ~line 46, `TEXTAREA_FIELDS` ~line 56, the item form ~line 110-125, the save handler ~line 330-345)
- Test: `test/admin-collections.test.ts` (append)

**Interfaces:**
- Consumes: `parseSpecsTsv`, `specsToTsv`, `coerceSpecTable` (Task 1); `parseGalleryList` (Task 2)
- Produces: admin form fields `data_specs` (TSV) + `data_gallery` (one URL per line)

**Context:** Add/edit/delete already exist at `/admin/collections/services`, and delete is already a soft delete (`status='archived'`, restorable). Only the two fields are missing.

- [ ] **Step 1: Write the failing test**

```ts
// test/admin-collections.test.ts - append. Reuse this file's login helper.
it("saves specs as TSV -> structured JSON and renders them back as TSV", async () => {
  const app = buildApp();
  const cookie = await login(app);

  const body = new URLSearchParams({
    slug: "manual-pallet-truck",
    sort_order: "1",
    image: "/assets/img/products/mpt-1.webp",
    status: "published",
    data_title: "Manual Pallet Truck",
    data_body: "Move loaded pallets without the strain.",
    data_specs: "Parameter\tUnit\tSN-PT-2500\nCapacity\tkg\t2500",
    data_gallery: "/assets/img/products/mpt-1.webp\nhttps://evil.com/x.png\n/media/mpt-2.webp",
  });

  const save = await app.request(
    "/admin/collections/services/save",
    { method: "POST", body, headers: { cookie, "content-type": "application/x-www-form-urlencoded" } },
    env,
  );
  expect(save.status).toBe(302);

  const row = await env.DB.prepare("SELECT data FROM collection_items WHERE collection='services' AND slug=?")
    .bind("manual-pallet-truck")
    .first<{ data: string }>();
  const data = JSON.parse(row!.data);

  expect(data.specs).toEqual({ columns: ["Parameter", "Unit", "SN-PT-2500"], rows: [["Capacity", "kg", "2500"]] });
  expect(data.gallery).toEqual(["/assets/img/products/mpt-1.webp", "/media/mpt-2.webp"]); // evil.com dropped

  const id = await env.DB.prepare("SELECT id FROM collection_items WHERE slug='manual-pallet-truck'").first<{ id: number }>();
  const edit = await app.request(`/admin/collections/services/${id!.id}/edit`, { headers: { cookie } }, env);
  const html = await edit.text();
  expect(html).toContain("Parameter\tUnit\tSN-PT-2500");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/admin-collections.test.ts -t "specs as TSV"`
Expected: FAIL — `data.specs` is the raw TSV string, not `{columns, rows}` (the generic handler stores `data_*` verbatim)

- [ ] **Step 3: Write minimal implementation**

In `src/routes/admin-collections.ts`, add imports:

```ts
import { parseSpecsTsv, specsToTsv, coerceSpecTable } from "../lib/specs";
import { parseGalleryList } from "../lib/gallery";
```

Extend the field lists:

```ts
const COLLECTION_FIELDS: Record<CollectionName, string[]> = {
  services: ["title", "body", "category", "icon", "readMoreLabel", "specs", "gallery"],
```

```ts
const TEXTAREA_FIELDS = new Set(["body", "quote", "answer", "specs", "gallery"]);
```

In the item-form builder, render these two fields from their structured value. Where the form currently computes `val` for a `data_*` field, special-case them:

```ts
      // specs/gallery are structured in D1 but edited as plain text: specs as
      // TSV (paste straight from a spec sheet / Excel), gallery as one URL per
      // line. Anything else in the form stays a verbatim string.
      let val = esc(String(item?.data?.[key] ?? ""));
      if (key === "specs") {
        const t = coerceSpecTable(item?.data?.specs);
        val = esc(t ? specsToTsv(t) : "");
      } else if (key === "gallery") {
        const g = Array.isArray(item?.data?.gallery) ? item.data.gallery : [];
        val = esc(g.join("\n"));
      }
```

In the save handler, convert before writing `dataJson`:

```ts
    // Text -> structured. Unparseable/empty specs are DROPPED rather than
    // stored half-parsed: the detail page then shows its "available on
    // request" fallback instead of a broken table.
    if ("specs" in data) {
      const parsed = parseSpecsTsv(String(data.specs ?? ""));
      if (parsed) data.specs = parsed;
      else delete data.specs;
    }
    if ("gallery" in data) {
      const urls = parseGalleryList(String(data.gallery ?? ""));
      if (urls.length) data.gallery = urls;
      else delete data.gallery;
    }
```

Add help text + the upload button to the two textareas in the form markup (the existing `data-upload` attribute already wires the media-library uploader; `data-upload-append` appends a line rather than replacing the value):

```ts
      const hint =
        key === "specs"
          ? `<small>One row per line, columns separated by a TAB. First line = column headings. Paste straight from Excel.</small>`
          : key === "gallery"
            ? `<small>One image URL per line. Use Upload to add a photo.</small>`
            : "";
```

For `gallery`, add `data-upload-append` to the textarea so the existing uploader appends the returned `/media/<key>` URL on its own line instead of overwriting the field.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/admin-collections.test.ts && npx tsc --noEmit`
Expected: PASS, tsc silent

- [ ] **Step 5: Manually verify the real admin path**

Run: `npm run db:migrate:local && npm run dev`
Then in a browser at `http://localhost:8787/admin/collections/services`: add a product, paste a TSV spec block, upload a gallery image, save, reopen the edit form (TSV must round-trip), delete it, and confirm the row is `status='archived'` not gone:

```bash
CI=1 npx wrangler d1 execute stacknord --local --command "SELECT slug,status FROM collection_items WHERE collection='services'"
```

- [ ] **Step 6: Commit**

```bash
git add src/routes/admin-collections.ts test/admin-collections.test.ts
git commit -m "feat(admin): product specs (TSV) + gallery fields

COLLECTION_FIELDS.services += category/specs/gallery; both textareas.
TSV<->{columns,rows} round-trip; gallery = 1 URL/line, allowlist-filtered.
Unparseable -> field DROPPED (detail page shows fallback, never a broken table).
Add/edit/delete already existed; delete already soft (archived, restorable).

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 7: Inline editing of gallery frames

**Files:**
- Modify: `src/routes/admin-inline.ts` (the field-write branch, ~line 129-155)
- Modify: `src/lib/editmode.ts` (`EDIT_ASSET_VERSION`)
- Test: `test/inline-item.test.ts` (append)

**Interfaces:**
- Consumes: the `data-ci-img="services:<id>:gallery.<n>"` refs emitted by `renderGallery` (Task 2)
- Produces: bounded indexed writes — `gallery.<n>` only, existing indices only

- [ ] **Step 1: Write the failing test**

```ts
// test/inline-item.test.ts - append. Reuse this file's app/login helpers.
it("updates one gallery frame by index", async () => {
  await env.DB.prepare(
    `INSERT INTO collection_items (collection,slug,sort_order,image,data,status) VALUES
     ('services','p',1,'/media/a.webp','{"title":"P","gallery":["/media/a.webp","/media/b.webp"]}','published')`,
  ).run();
  const id = (await env.DB.prepare("SELECT id FROM collection_items WHERE slug='p'").first<{ id: number }>())!.id;

  const ok = await saveInline(`services:${id}:gallery.1`, "/media/c.webp");
  expect(ok).toBe(true);

  const row = await env.DB.prepare("SELECT data FROM collection_items WHERE id=?").bind(id).first<{ data: string }>();
  expect(JSON.parse(row!.data).gallery).toEqual(["/media/a.webp", "/media/c.webp"]);
});

it("rejects an out-of-bounds, negative, or non-numeric gallery index", async () => {
  await env.DB.prepare(
    `INSERT INTO collection_items (collection,slug,sort_order,data,status) VALUES
     ('services','q',1,'{"title":"Q","gallery":["/media/a.webp"]}','published')`,
  ).run();
  const id = (await env.DB.prepare("SELECT id FROM collection_items WHERE slug='q'").first<{ id: number }>())!.id;

  expect(await saveInline(`services:${id}:gallery.9`, "/media/x.webp")).toBe(false);
  expect(await saveInline(`services:${id}:gallery.-1`, "/media/x.webp")).toBe(false);
  expect(await saveInline(`services:${id}:gallery.x`, "/media/x.webp")).toBe(false);
  expect(await saveInline(`services:${id}:specs.0`, "hack")).toBe(false); // only gallery is indexable
});

it("rejects an unsafe gallery URL", async () => {
  await env.DB.prepare(
    `INSERT INTO collection_items (collection,slug,sort_order,data,status) VALUES
     ('services','r',1,'{"title":"R","gallery":["/media/a.webp"]}','published')`,
  ).run();
  const id = (await env.DB.prepare("SELECT id FROM collection_items WHERE slug='r'").first<{ id: number }>())!.id;
  expect(await saveInline(`services:${id}:gallery.0`, "https://evil.com/x.png")).toBe(false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/inline-item.test.ts -t "gallery frame"`
Expected: FAIL — returns `false`; `hasOwnProperty(data, "gallery.1")` is false so the write is refused

- [ ] **Step 3: Write minimal implementation**

In `src/routes/admin-inline.ts`, add the import:

```ts
import { isSafeMediaUrl } from "../lib/gallery";
```

Insert this branch immediately **before** the existing `if (!Object.prototype.hasOwnProperty.call(data, field)) return false;` guard:

```ts
  // Indexed gallery write: "gallery.<n>". Deliberately narrow - ONLY the
  // gallery array, ONLY an existing index, ONLY a safe same-origin URL. No
  // key creation and no other dotted path, so this cannot be used to graft
  // arbitrary structure into the data blob.
  const idx = field.match(/^gallery\.(\d+)$/);
  if (idx) {
    if (!Array.isArray(data.gallery)) return false;
    const n = Number(idx[1]);
    if (!Number.isInteger(n) || n < 0 || n >= data.gallery.length) return false;
    if (!isSafeMediaUrl(edit.value)) return false;
    data.gallery[n] = edit.value;
    const result = await env.DB.prepare("UPDATE collection_items SET data=?, updated_at=? WHERE collection=? AND id=?")
      .bind(JSON.stringify(data), now, collection, id)
      .run();
    return result.success;
  }
```

Bump the cache-buster in `src/lib/editmode.ts` (gallery frames are newly clickable, so the admin browser must not serve a stale edit-mode asset):

```ts
const EDIT_ASSET_VERSION = "20260717-1";
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/inline-item.test.ts && npm test && npx tsc --noEmit`
Expected: PASS, tsc silent

- [ ] **Step 5: Commit**

```bash
git add src/routes/admin-inline.ts src/lib/editmode.ts test/inline-item.test.ts
git commit -m "feat(edit-mode): inline-editable gallery frames

Bounded indexed write: gallery.<n> ONLY, existing index ONLY, safe URL ONLY.
No key creation, no other dotted path -> cannot graft structure into data.
EDIT_ASSET_VERSION bumped (new clickable frames; stale asset would break).

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 8: Real product photos → static assets

**Files:**
- Create: `scripts/build-product-images.mjs`
- Create: `public/assets/img/products/*.webp`
- Modify: `.gitignore` (ignore raw PNG working dir)

**Interfaces:**
- Produces: `/assets/img/products/<slug>-<n>.webp` paths consumed by the Task 10 seed

**Source:** `C:\Users\Pramukh\Workspace\Clients\mitul\Assets\STACKNORD\ALL PRODUCT\drive-download-20260710T054541Z-2-001` (29 studio cutouts of StackNord-branded machines).

**Classification** (from the 17 Jul vision audit — ~6-8 distinct machines × 3-5 angles):

| Product slug | Source files |
|---|---|
| `manual-pallet-truck` | `_DSC4294`, `_DSC4306`, `_DSC4312`, `_DSC4317` |
| `manual-pallet-truck-high-capacity` | `_DSC4292-Photoroom`, `_DSC4302`, `_DSC4313-Photoroom` |
| `manual-stacker` | `_DSC4186-Photoroom`, `_DSC4194 manual staker`, `_DSC4202`, `_DSC4204` |
| `manual-stacker-high-capacity` | `_DSC4263-Photoroom`, `_DSC4266`, `_DSC4270`, `_DSC4273` |
| `semi-electric-stacker` | `_DSC4232`, `_DSC4237`, `_DSC4250`, `_DSC4256 semi manual stcker-Photoroom` |
| `electric-stacker` | `_DSC4208`, `_DSC4221`, `_DSC4274`, `_DSC4228`, `_DSC4246`, `_DSC4277`, `_DSC4280-Photoroom`, `_DSC4282`, `_DSC4283` |
| `stand-on-electric-stacker` | `_DSC4218 electric staker` |

⚠ First file listed per product = hero. `stand-on-electric-stacker` is **pending Mitul's confirmation** that `_DSC4218` (fold-down platform) is a stand-on unit — if he says no, that product falls back to Task 9's Imagen output.

- [ ] **Step 1: Write the conversion script**

```js
// scripts/build-product-images.mjs
// Real StackNord photos -> web-ready WebP in public/assets/img/products/.
// Static assets (git), NOT R2: `wrangler r2 object put` hangs on this network.
import { execFileSync } from "node:child_process";
import { mkdirSync, existsSync } from "node:fs";
import path from "node:path";

const SRC = String.raw`C:\Users\Pramukh\Workspace\Clients\mitul\Assets\STACKNORD\ALL PRODUCT\drive-download-20260710T054541Z-2-001`;
const OUT = path.join(process.cwd(), "public", "assets", "img", "products");

const MAP = {
  "manual-pallet-truck": ["_DSC4294.png", "_DSC4306.png", "_DSC4312.png", "_DSC4317.png"],
  "manual-pallet-truck-high-capacity": ["_DSC4292-Photoroom.png", "_DSC4302.png", "_DSC4313-Photoroom.png"],
  "manual-stacker": ["_DSC4186-Photoroom.png", "_DSC4194 manual staker.png", "_DSC4202.png", "_DSC4204.png"],
  "manual-stacker-high-capacity": ["_DSC4263-Photoroom.png", "_DSC4266.png", "_DSC4270.png", "_DSC4273.png"],
  "semi-electric-stacker": ["_DSC4232.png", "_DSC4237.png", "_DSC4250.png", "_DSC4256 semi manual stcker-Photoroom.png"],
  "electric-stacker": ["_DSC4208.png", "_DSC4221.png", "_DSC4274.png", "_DSC4228.png", "_DSC4246.png"],
  "stand-on-electric-stacker": ["_DSC4218 electric staker.png"],
};

mkdirSync(OUT, { recursive: true });
const py = `
import sys, os
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src)
if im.mode == "RGBA":
    bg = Image.new("RGB", im.size, (255, 255, 255))
    bg.paste(im, mask=im.split()[3])
    im = bg
else:
    im = im.convert("RGB")
im.thumbnail((1200, 1200), Image.LANCZOS)
q = 82
while True:
    im.save(out, "WEBP", quality=q, method=6)
    if os.path.getsize(out) <= 256000 or q <= 60:
        break
    q -= 6
print(os.path.getsize(out))
`;

for (const [slug, files] of Object.entries(MAP)) {
  files.forEach((f, i) => {
    const src = path.join(SRC, f);
    if (!existsSync(src)) throw new Error(`missing source: ${src}`);
    const dst = path.join(OUT, `${slug}-${i + 1}.webp`);
    const bytes = execFileSync("python", ["-c", py, src, dst]).toString().trim();
    console.log(`${slug}-${i + 1}.webp  ${bytes} bytes`);
  });
}
```

- [ ] **Step 2: Run it**

Run: `node scripts/build-product-images.mjs`
Expected: one line per file, **every size ≤ 256000**. 26 files written.

- [ ] **Step 3: Verify the output visually**

Open 3-4 of the generated `.webp` files (hero of each product) and confirm: correct machine, no crop of the mast/forks, white background, no watermark. ⚠ Client-supplied "free" images have shipped with Vecteezy watermarks before — check before publishing.

- [ ] **Step 4: Verify they serve**

Run: `npm run dev`, then `curl -sI http://localhost:8787/assets/img/products/manual-pallet-truck-1.webp | head -1`
Expected: `HTTP/1.1 200 OK`

- [ ] **Step 5: Commit**

```bash
git add scripts/build-product-images.mjs public/assets/img/products/
git commit -m "feat(images): real StackNord product photos -> webp static assets

29 studio cutouts -> 26 webp (<=250KB, 1200px, white-matted).
STATIC ASSETS not R2: wrangler r2 object put hangs on this net (LESSONS).
Admin uploads still go R2 via panel (Worker binding, works).

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 9: Imagen 4 images for the 5 photo-less products

**Files:**
- Create: `scripts/gen-product-images.py`
- Create: `public/assets/img/products/{self-loading-stacker,hydraulic-drum-lifter,scissor-lifter,full-electric-hand-pallet-truck,semi-electric-hand-pallet-truck}-1.webp`
- Modify: `.gitignore` (raw PNGs)

**Interfaces:**
- Produces: `/assets/img/products/<slug>-1.webp` for the 5 products with no StackNord photo

**Context:** Approved 17 Jul (~$0.25 of the Vertex $300 credit). These are **placeholders** — Mitul's real photos replace them before stacknord.com goes live (spec Open item #3). Rotoriko's photos are **not** an option.

**Prerequisites:** ADC auth (service-account JSON keys are blocked by org policy):

```bash
export PATH="/c/Users/Pramukh/google-cloud-sdk/bin:$PATH"
gcloud auth application-default login
gcloud auth application-default set-quota-project my-free-300-project
export GOOGLE_CLOUD_PROJECT=my-free-300-project
export GOOGLE_CLOUD_LOCATION=us-central1
unset GOOGLE_APPLICATION_CREDENTIALS
```

- [ ] **Step 1: Write the generation script**

```python
# scripts/gen-product-images.py
# Imagen 4 placeholders for products with no StackNord photo.
# Style matches the July ctx-* pass so the catalog looks like one shoot.
# NO brand names in prompts - the safety filter blocks trademarks and the
# error surfaces as a raw KeyError 'bytesBase64Encoded'.
import base64, os, subprocess, sys
import requests

PROJECT = os.environ["GOOGLE_CLOUD_PROJECT"]
LOCATION = os.environ.get("GOOGLE_CLOUD_LOCATION", "us-central1")
MODEL = "imagen-4.0-generate-001"
OUT = os.path.join("public", "assets", "img", "products")
RAW = os.path.join("assets", "genimg")

STYLE = ("Studio product photograph on a clean white background, industrial "
         "material-handling equipment, yellow and blue machine livery, sharp "
         "focus, even soft lighting, full machine in frame, no text, no logos, "
         "no people.")

PROMPTS = {
    "self-loading-stacker": "A compact self-loading pallet stacker with a mast and forks. " + STYLE,
    "hydraulic-drum-lifter": "A hydraulic drum lifter for handling steel barrels, with a lifting mast and drum clamp. " + STYLE,
    "scissor-lifter": "A heavy-duty scissor lift platform, scissor mechanism extended, safety rails on the platform. " + STYLE,
    "full-electric-hand-pallet-truck": "A full-electric hand pallet truck with a powered tiller head and battery housing. " + STYLE,
    "semi-electric-hand-pallet-truck": "A semi-electric hand pallet truck with a battery box and control handle. " + STYLE,
}

def token() -> str:
    return subprocess.check_output(
        ["gcloud", "auth", "application-default", "print-access-token"], text=True
    ).strip()

def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(RAW, exist_ok=True)
    url = (f"https://{LOCATION}-aiplatform.googleapis.com/v1/projects/{PROJECT}"
           f"/locations/{LOCATION}/publishers/google/models/{MODEL}:predict")
    hdrs = {"Authorization": f"Bearer {token()}", "Content-Type": "application/json"}
    for slug, prompt in PROMPTS.items():
        body = {"instances": [{"prompt": prompt}],
                "parameters": {"sampleCount": 1, "aspectRatio": "1:1"}}
        r = requests.post(url, headers=hdrs, json=body, timeout=300)
        r.raise_for_status()
        preds = r.json().get("predictions") or []
        if not preds or "bytesBase64Encoded" not in preds[0]:
            # Almost always a safety-filter block, not a transport error.
            print(f"NO IMAGE for {slug}: {r.json()}", file=sys.stderr)
            sys.exit(1)
        raw = os.path.join(RAW, f"{slug}.png")
        with open(raw, "wb") as f:
            f.write(base64.b64decode(preds[0]["bytesBase64Encoded"]))
        print("generated", raw)

if __name__ == "__main__":
    main()
```

- [ ] **Step 2: Generate**

Run: `python scripts/gen-product-images.py`
Expected: `generated assets/genimg/<slug>.png` × 5. On `NO IMAGE`, reword the prompt to drop anything trademark-adjacent and retry.

- [ ] **Step 3: Look at every generated image**

Open all 5 PNGs. Reject and regenerate any that show the wrong machine type, mangled geometry, text/logos, or people. AI struggles with industrial equipment — do not skip this.

- [ ] **Step 4: Convert to WebP**

```bash
python -c "
import glob, os
from PIL import Image
for f in glob.glob('assets/genimg/*.png'):
    slug = os.path.splitext(os.path.basename(f))[0]
    im = Image.open(f).convert('RGB'); im.thumbnail((1200,1200), Image.LANCZOS)
    out = f'public/assets/img/products/{slug}-1.webp'
    im.save(out, 'WEBP', quality=82, method=6)
    print(out, os.path.getsize(out))
"
```

Expected: 5 files, each ≤ 256000 bytes.

- [ ] **Step 5: Ignore the raw PNGs**

Append to `.gitignore`:

```
assets/genimg/*.png
```

- [ ] **Step 6: Commit**

```bash
git add scripts/gen-product-images.py public/assets/img/products/ .gitignore
git commit -m "feat(images): Imagen 4 placeholders for 5 photo-less products

self-loading / drum-lifter / scissor-lifter / full+semi-electric pallet truck.
PLACEHOLDERS ONLY -> Mitul's real photos replace before stacknord.com live.
Rotoriko photos NOT used (copyright; declined 17 Jul). Raw PNGs gitignored.
No brand names in prompts (safety filter -> KeyError bytesBase64Encoded).

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 10: Seed the catalog

**Files:**
- Create: `seed/products.sql`
- Reference: `docs/reference/rotoriko-products.json` (spec source)

**Interfaces:**
- Consumes: image paths from Tasks 8-9; `data.specs`/`data.gallery` shape from Tasks 1-2
- Produces: 12 published `services` rows; hoist + showcase archived; nav copy → Products

**Rules for this task:**
- Every model code is `SN-*`. **Zero** `ROTO*` strings may appear in the SQL.
- Seed **300 kg** for the drum lifter and **380 V** for the scissor lifter. Seed the corrected semi-electric pallet-truck readings (`1730x700x1325`, `550/685`, `DC`, `IP68`).
- Existing rows 1, 2, 3, 34, 35 keep their `id`, `slug` and existing `body` copy — only add `category`, `specs`, `gallery`, and repoint `image`.
- New products need **original** description copy in StackNord's voice. Do **not** reword Rotoriko's sentences. Write from the spec facts (capacity, lift height, power) plus StackNord's existing tone.

- [ ] **Step 1: Write the seed SQL**

Create `seed/products.sql`. Structure (repeat the pattern for all 12 — write each out in full, no shorthand):

```sql
-- StackNord product catalog seed (17 Jul 2026).
-- Specs = re-coded from docs/reference/rotoriko-products.json. All numbers
-- ship UNVERIFIED pending Mitul (spec Open item #1). Model codes are SN-*;
-- a ROTO* code must never appear here (competitor brand).

-- 1) Hide-don't-delete: hoist has no photo + no spec source; the old photo
--    showcase is superseded by the catalog (its frames are now galleries).
UPDATE collection_items SET status='archived', updated_at=unixepoch()*1000
  WHERE collection='services' AND slug='wire-rope-hoist';
UPDATE collection_items SET status='archived', updated_at=unixepoch()*1000
  WHERE collection='projects';

-- 2) Existing products: add category/specs/gallery, repoint to real photos.
UPDATE collection_items SET
  image='/assets/img/products/manual-pallet-truck-1.webp',
  data=json_patch(data, json('{
    "category":"Pallet Trucks",
    "specs":{"columns":["Parameter","Unit","SN-PT-2500","SN-PT-3000"],
             "rows":[["Capacity","kg","2500","3000"],
                     ["Minimum fork height","mm","80","80"],
                     ["Maximum fork height","mm","200","200"],
                     ["Lift","mm","115","115"],
                     ["Fork length","mm","1200","1200"],
                     ["Inside width","mm","230","230"],
                     ["Outer width","mm","550","550"],
                     ["Single fork weight","mm","160","160"],
                     ["Load wheel (single)","mm","80*70","80*70"],
                     ["Steering wheel","mm","200*50","200*50"],
                     ["Wheel type","","Nylon","Nylon"]]},
    "gallery":["/assets/img/products/manual-pallet-truck-1.webp",
               "/assets/img/products/manual-pallet-truck-2.webp",
               "/assets/img/products/manual-pallet-truck-3.webp",
               "/assets/img/products/manual-pallet-truck-4.webp"]
  }')),
  updated_at=unixepoch()*1000
  WHERE collection='services' AND slug='manual-pallet-truck';

-- 3) New products: original copy, SN-* codes, corrected values.
INSERT INTO collection_items (collection,slug,sort_order,image,data,status,created_at,updated_at)
VALUES ('services','hydraulic-drum-lifter',9,'/assets/img/products/hydraulic-drum-lifter-1.webp',
  json('{
    "title":"Hydraulic Drum Lifter",
    "category":"Drum Handling",
    "body":"Lift, move and tip steel drums without a second pair of hands. The hydraulic mast raises a 300 kg drum to 1600 mm and the clamp holds it square through the whole travel, so pouring stays controlled and your team keeps their backs out of it.",
    "specs":{"columns":["Parameter","Unit","SN-DL-300"],
             "rows":[["Rated capacity","kg","300"],
                     ["Lifting height","mm","1600"],
                     ["Overall height","mm","2100"],
                     ["Width","mm","1000"],
                     ["Length","mm","1300"],
                     ["Self weight","kg","150"],
                     ["Brake wheel","inch","6 x 2"],
                     ["Leg wheel","inch","6 x 2"]]},
    "gallery":["/assets/img/products/hydraulic-drum-lifter-1.webp"]
  }'),'published',unixepoch()*1000,unixepoch()*1000);
```

Continue for: `manual-pallet-truck-high-capacity` (SN-PT-3000B/SN-PT-5000), `manual-stacker` (SN-MS-1610/1620), `manual-stacker-high-capacity`, `self-loading-stacker` (SN-SLS-1000), `semi-electric-stacker` (SN-SES-2000), `electric-stacker` (SN-FES-W1500), `stand-on-electric-stacker` (SN-FES-S2000), `scissor-lifter` (SN-SL-500, **380 V**), `full-electric-hand-pallet-truck` (SN-EPT-3000), `semi-electric-hand-pallet-truck` (SN-SPT-3000, corrected readings). `sort_order` 1-12.

Finally, the nav/header copy:

```sql
-- Page show/hide rides the `content` table (key page.<slug>.hidden), NOT a
-- `pages` table. The route slug just moved projects->products, so migrate the
-- flag row or the client's Pages toggle silently stops controlling this page.
-- (The matching HIDEABLE constant in src/lib/pagevis.ts is updated in Task 4.)
UPDATE content SET key='page.products.hidden', updated_at=unixepoch()*1000
  WHERE key='page.projects.hidden';

UPDATE content SET value='Products', updated_at=unixepoch()*1000
  WHERE key IN ('global.nav.projects','projects.header.title');
UPDATE content SET value='Our Products', updated_at=unixepoch()*1000
  WHERE key='projects.eyebrow';
```

Before writing those three, list the real keys and match them:

```bash
CI=1 npx wrangler d1 execute stacknord --local --command \
  "SELECT key,value FROM content WHERE key LIKE 'projects.%' OR value LIKE '%Project%'"
```

- [ ] **Step 2: Guard against competitor codes**

Run: `grep -c "ROTO" seed/products.sql`
Expected: `0`. Any hit is a bug — fix before applying.

- [ ] **Step 3: Apply locally and verify**

```bash
npm run db:migrate:local
CI=1 npx wrangler d1 execute stacknord --local --file seed/products.sql
CI=1 npx wrangler d1 execute stacknord --local --command \
  "SELECT slug,sort_order,json_extract(data,'$.category') cat,
          json_array_length(json_extract(data,'$.gallery')) imgs,
          json_array_length(json_extract(data,'$.specs.rows')) specrows
   FROM collection_items WHERE collection='services' AND status='published' ORDER BY sort_order"
```

Expected: exactly **12** rows, every one with a category, `imgs >= 1`, `specrows >= 8`. No `wire-rope-hoist`.

- [ ] **Step 4: Verify in the browser**

Run: `npm run dev`, open `http://localhost:8787/products`
Expected: 9 product cards + pagination; page 2 shows the remaining 3. Open a product: gallery frames open the lightbox, spec table renders and scrolls sideways on narrow screens without moving the page.

- [ ] **Step 5: Apply to remote**

```bash
CI=1 npx wrangler d1 execute stacknord --remote --file seed/products.sql
CI=1 npx wrangler d1 execute stacknord --remote --command \
  "SELECT COUNT(*) n FROM collection_items WHERE collection='services' AND status='published'"
```

Expected: `n = 12`. ⚠ A multi-statement `--remote --file` has **silently aborted mid-way on this machine before**, reporting success while writing only some rows — always re-verify a sample row after, and re-apply if short.

- [ ] **Step 6: Commit**

```bash
git add seed/products.sql
git commit -m "feat(seed): 12-product catalog, specs + galleries, hoist archived

All 10 Rotoriko categories (client ask). SN-* codes only, ZERO ROTO* strings.
Corrected source errors: drum lifter 300kg (not 500), scissor 380V (not 440),
semi-elec PT typos. Numbers ship UNVERIFIED -> Mitul confirms before launch.
New product copy = original StackNord voice, no Rotoriko sentences.
Hoist + old photo showcase -> archived (restorable). Nav copy -> Products.

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 11: Full verification + PR

**Files:** none (verification only)

- [ ] **Step 1: Tests + full typecheck**

```bash
npm test
npx tsc --noEmit
```

Expected: all PASS; tsc silent. **Do not** substitute `tsc -b` — it passes broken files off a stale `.tsbuildinfo`.

- [ ] **Step 2: Deploy preview and walk every page in a real browser**

Visit `/products` (both pages) and all 12 `/services/:slug` pages. Confirm on each: gallery lightbox opens, spec table renders, no console errors, no `ROTO*` code anywhere, no broken images. A clean typecheck is not proof it runs.

- [ ] **Step 3: Confirm the hoist is gone**

```bash
curl -s http://localhost:8787/products | grep -c "wire-rope-hoist\|Wire-rope"   # expect 0
curl -s -o /dev/null -w "%{http_code}" http://localhost:8787/services/wire-rope-hoist  # expect 404
```

- [ ] **Step 4: Prove no user-visible "project" survives**

```bash
curl -s -o /dev/null -w "%{http_code} %{redirect_url}
" http://localhost:8787/projects   # expect 301 .../products
curl -s http://localhost:8787/products | grep -oiE "project[s]?" | sort -u                 # expect NO output
curl -s http://localhost:8787/ | grep -oiE ">[^<]*project[s]?[^<]*<" | sort -u             # expect NO output (nav)
```

Any hit is a miss — the nav, header, breadcrumb, page title and link labels must all read "Products". Internal identifiers (`projects.html`, the `projects` DB collection, `project.*` content keys) are NOT user-visible and are expected to remain.

- [ ] **Step 5: Mobile at 390 px**

Run the Playwright capture (`slate-capture/stacknord-mob.mjs`) against `/products` and one product page.
Expected: horizontal overflow **0**. The spec table must scroll inside its own wrapper. Headless-Edge at 390 px shows a false right-clip — trust Playwright only.

- [ ] **Step 6: Content-integrity scans**

```bash
node scripts/scan-tag-leaks.mjs http://localhost:8787/products http://localhost:8787/services/manual-pallet-truck
node scripts/audit-editability.mjs http://localhost:8787/products http://localhost:8787/services/manual-pallet-truck
```

Expected: 0 tag leaks; no new uneditable text/img.

- [ ] **Step 7: Exercise the real admin path end-to-end**

Logged in at `/admin/collections/services`: add a product → edit its specs (TSV) → upload a gallery image → view it live → delete it → confirm `status='archived'`, not deleted. Then on the live page in edit-mode, click a gallery frame and swap the image.

- [ ] **Step 8: Push and open the PR — then STOP**

```bash
git push -u origin feat/product-catalog
"C:\Program Files\GitHub CLI\gh.exe" pr create --repo Mehul773/stacknord \
  --base main --head feat/product-catalog \
  --title "Product catalog: /products grid, spec tables, galleries, admin editing" \
  --body-file docs/superpowers/plans/pr-body.md
```

Write `docs/superpowers/plans/pr-body.md` first, covering: what shipped; that all spec numbers are **UNVERIFIED** and need Mitul; that 5 products use **AI placeholder images** pending his real photos; that the hoist is archived (restorable); and the open questions (SN-* codes, blue vs yellow stacker, `_DSC4218`).

**Do not merge.** Mehul merges after testing.

---

## Self-Review

**Spec coverage:** `/products` catalog → Task 3. Pagination → Task 4. Gallery → Tasks 2, 5. Spec tables → Tasks 1, 5. Data model → Tasks 1, 2 (no migration, as specified). Escaping → Tasks 1, 2 + tests. Images/static-assets → Task 8. Imagen → Task 9. Admin add/update/remove + specs/gallery → Task 6. Inline gallery editing → Task 7. Seed + hoist archival + nav copy → Task 10. Verification (tsc, Playwright 390px, scans, browser walk) → Task 11. Risks/open items → carried into the PR body (Task 11 Step 7).

**Type consistency:** `SpecTable` defined in Task 1, consumed with the same shape in Tasks 5, 6. `coerceSpecTable`/`renderSpecTable`/`parseSpecsTsv`/`specsToTsv` names match across Tasks 1, 5, 6. `isSafeMediaUrl`/`parseGalleryList`/`coerceGallery`/`renderGallery` match across Tasks 2, 5, 6, 7. `injectLists(res, env, page = 1)` — the default keeps `detail.ts`'s existing 2-arg calls compiling (checked in Task 4 Step 5). `renderCard["services:catalog"]` produced in Task 3, consumed in Task 4. Gallery ref format `services:<id>:gallery.<n>` is identical in Task 2 (emit) and Task 7 (parse).

**Known gaps, deliberate:** `stand-on-electric-stacker`'s photo depends on Mitul confirming `_DSC4218` (Task 8 falls back to Task 9 output). `manual-stacker-high-capacity` assumes the blue stacker is a distinct capacity, not a colourway — flagged as spec Open item #5 and surfaced in the PR body.
