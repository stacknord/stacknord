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
