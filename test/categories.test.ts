import { describe, it, expect } from "vitest";
import type { Item } from "../src/lib/collections";
import {
  groupSlugForCategory,
  groupBySlug,
  categoryCounts,
  filterItemsByGroup,
  renderCategoryList,
  renderProductFilterBar,
} from "../src/lib/categories";

// Minimal Item stubs - only data.category matters to this module.
const item = (category: string): Item => ({ data: { category } }) as unknown as Item;

const CATALOG = [
  item("Pallet Trucks"),
  item("Full-Electric Pallet Trucks"),
  item("Semi-Electric Pallet Trucks"),
  item("Manual Stackers"),
  item("Walkie Electric Stackers"),
  item("Stand-On Electric Stackers"),
  item("Semi-Electric Stackers"),
  item("Self-Loading Stackers"),
  item("Scissor Lifts"),
  item("Drum Handling"),
];

describe("groupSlugForCategory", () => {
  it("rolls every granular category into a broad group", () => {
    expect(groupSlugForCategory("Pallet Trucks")).toBe("pallet-trucks");
    expect(groupSlugForCategory("Full-Electric Pallet Trucks")).toBe("pallet-trucks");
    expect(groupSlugForCategory("Manual Stackers")).toBe("stackers");
    expect(groupSlugForCategory("Walkie Electric Stackers")).toBe("stackers");
    expect(groupSlugForCategory("Scissor Lifts")).toBe("lifting-equipment");
    expect(groupSlugForCategory("Drum Handling")).toBe("lifting-equipment");
  });
  it("is case-insensitive and defaults unknowns to lifting-equipment", () => {
    expect(groupSlugForCategory("PALLET TRUCK")).toBe("pallet-trucks");
    expect(groupSlugForCategory("")).toBe("lifting-equipment");
    expect(groupSlugForCategory("Something New")).toBe("lifting-equipment");
  });
});

describe("categoryCounts", () => {
  it("counts products per group in display order", () => {
    expect(categoryCounts(CATALOG)).toEqual([
      { slug: "pallet-trucks", label: "Pallet Trucks", count: 3 },
      { slug: "stackers", label: "Stackers", count: 5 },
      { slug: "lifting-equipment", label: "Lifting Equipment", count: 2 },
    ]);
  });
  it("drops groups with zero products", () => {
    const counts = categoryCounts([item("Scissor Lifts")]);
    expect(counts).toEqual([{ slug: "lifting-equipment", label: "Lifting Equipment", count: 1 }]);
  });
});

describe("filterItemsByGroup", () => {
  it("keeps only the matching group", () => {
    expect(filterItemsByGroup(CATALOG, "pallet-trucks")).toHaveLength(3);
    expect(filterItemsByGroup(CATALOG, "stackers")).toHaveLength(5);
    expect(filterItemsByGroup(CATALOG, "lifting-equipment")).toHaveLength(2);
  });
  it("returns all items for an unknown/absent slug (no filter, never 404)", () => {
    expect(filterItemsByGroup(CATALOG, "bogus")).toHaveLength(CATALOG.length);
    expect(filterItemsByGroup(CATALOG, undefined)).toHaveLength(CATALOG.length);
    expect(filterItemsByGroup(CATALOG, "")).toHaveLength(CATALOG.length);
  });
});

describe("groupBySlug", () => {
  it("resolves known slugs, rejects unknown", () => {
    expect(groupBySlug("stackers")?.label).toBe("Stackers");
    expect(groupBySlug("bogus")).toBeUndefined();
    expect(groupBySlug(undefined)).toBeUndefined();
  });
});

describe("renderCategoryList", () => {
  it("renders real labels, zero-padded counts, and filter links", () => {
    const html = renderCategoryList(CATALOG);
    expect(html).toContain('<a href="/products?category=pallet-trucks">Pallet Trucks</a><span>03</span>');
    expect(html).toContain('<a href="/products?category=stackers">Stackers</a><span>05</span>');
    expect(html).toContain('<a href="/products?category=lifting-equipment">Lifting Equipment</a><span>02</span>');
    expect(html).not.toContain('href="#"');
  });
});

describe("renderProductFilterBar", () => {
  it("shows the active category + count, with a view-all link", () => {
    const html = renderProductFilterBar(CATALOG, "stackers");
    expect(html).toContain("<strong>Stackers</strong> (5)");
    expect(html).toContain('href="/products"');
  });
  it("is empty when there is no known active filter", () => {
    expect(renderProductFilterBar(CATALOG, undefined)).toBe("");
    expect(renderProductFilterBar(CATALOG, "bogus")).toBe("");
  });
});
