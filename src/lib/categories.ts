import { esc } from "./collections";
import type { Item } from "./collections";

/**
 * Product categories for the sidebar "Categories" widget and the /products
 * filter. The catalog's own `data.category` field is granular (10 values,
 * mostly 1-2 products each) - too sparse to list one-per-line in a sidebar.
 * So we roll them up into a few BROAD, clean top-level groups, derived by
 * keyword so a newly-added product self-classifies with no config change:
 *   - anything "...Pallet Truck..."  -> Pallet Trucks
 *   - anything "...Stacker..."       -> Stackers
 *   - everything else                -> Lifting Equipment (scissor lift, drum)
 * Each group links to /products?category=<slug>, which filters the grid.
 */
export type ProductCategoryGroup = { slug: string; label: string };

// Display order.
export const PRODUCT_CATEGORY_GROUPS: ProductCategoryGroup[] = [
  { slug: "pallet-trucks", label: "Pallet Trucks" },
  { slug: "stackers", label: "Stackers" },
  { slug: "lifting-equipment", label: "Lifting Equipment" },
];

/** Map a product's granular `data.category` string to a broad group slug. */
export function groupSlugForCategory(category: string): string {
  const c = (category || "").toLowerCase();
  if (c.includes("pallet truck")) return "pallet-trucks";
  if (c.includes("stacker")) return "stackers";
  return "lifting-equipment";
}

export function groupBySlug(slug: string | null | undefined): ProductCategoryGroup | undefined {
  return PRODUCT_CATEGORY_GROUPS.find((g) => g.slug === slug);
}

/**
 * Count published products per group, in display order, dropping empty groups
 * so the widget never shows a category with 0 products.
 */
export function categoryCounts(items: Item[]): (ProductCategoryGroup & { count: number })[] {
  const counts = new Map<string, number>();
  for (const it of items) {
    const slug = groupSlugForCategory(String(it.data?.category ?? ""));
    counts.set(slug, (counts.get(slug) ?? 0) + 1);
  }
  return PRODUCT_CATEGORY_GROUPS.map((g) => ({ ...g, count: counts.get(g.slug) ?? 0 })).filter(
    (g) => g.count > 0,
  );
}

/** Filter items to one group. Unknown/absent slug -> all items (no filter). */
export function filterItemsByGroup(items: Item[], slug: string | null | undefined): Item[] {
  if (!groupBySlug(slug)) return items;
  return items.filter((it) => groupSlugForCategory(String(it.data?.category ?? "")) === slug);
}

/**
 * The <li> list for the theme's `.category-list` widget: real group labels,
 * real counts (zero-padded to 2 digits to match the theme's "05" style), each
 * linking to the filtered products page.
 */
export function renderCategoryList(items: Item[]): string {
  return categoryCounts(items)
    .map((g) => {
      const n = String(g.count).padStart(2, "0");
      return `<li><a href="/products?category=${g.slug}">${esc(g.label)}</a><span>${n}</span></li>`;
    })
    .join("");
}

/**
 * The little "Showing X (n) · View all" bar above the /products grid when a
 * category filter is active. Empty when there's no active/known filter.
 */
export function renderProductFilterBar(items: Item[], slug: string | null | undefined): string {
  const group = groupBySlug(slug);
  if (!group) return "";
  const n = filterItemsByGroup(items, slug).length;
  return `<div class="products-filter-note"><span>Showing <strong>${esc(group.label)}</strong> (${n})</span><a href="/products">View all products</a></div>`;
}
