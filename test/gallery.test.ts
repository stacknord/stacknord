import { describe, it, expect } from "vitest";
import { isSafeMediaUrl, parseGalleryList, coerceGallery, renderGallery } from "../src/lib/gallery";

describe("isSafeMediaUrl", () => {
  it("allows same-origin asset + media paths", () => {
    expect(isSafeMediaUrl("/assets/img/products/a.webp")).toBe(true);
    expect(isSafeMediaUrl("/media/products-1.webp")).toBe(true);
    expect(isSafeMediaUrl("/media/a.webp?v=2")).toBe(true);
  });
  it("rejects everything else", () => {
    expect(isSafeMediaUrl("https://evil.com/a.png")).toBe(false);
    expect(isSafeMediaUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeMediaUrl("//evil.com/a.png")).toBe(false);
    expect(isSafeMediaUrl("/assets/../../etc/passwd")).toBe(false);
    expect(isSafeMediaUrl("")).toBe(false);
  });
  it("rejects encoded traversal attacks", () => {
    expect(isSafeMediaUrl("/media/%2e%2e/%2e%2e/site/brochure.pdf")).toBe(false);
    expect(isSafeMediaUrl("/assets/%2e%2e/%2e%2e/admin")).toBe(false);
  });
  it("rejects backslash traversal", () => {
    expect(isSafeMediaUrl("/assets\\..\\..\\evil")).toBe(false);
  });
  it("rejects scheme smuggling", () => {
    expect(isSafeMediaUrl("javascript:/assets/x")).toBe(false);
  });
  it("rejects encoded path separators (%2f, %5c) that bypass dot-segment normalization", () => {
    expect(isSafeMediaUrl("/assets/%2e%2e%2f%2e%2e%2fadmin")).toBe(false);
    expect(isSafeMediaUrl("/media/..%2f..%2fadmin")).toBe(false);
    expect(isSafeMediaUrl("/assets/..%5c..%5cadmin")).toBe(false);
    expect(isSafeMediaUrl("/assets/%252e%252e/%252e%252e/admin")).toBe(false);
    expect(isSafeMediaUrl("/media/%2E%2E%2F%2E%2E%2Fadmin")).toBe(false);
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
