import { esc } from "./collections";

/**
 * Gallery images must be same-origin paths we serve: /assets/* (static, in
 * git) or /media/* (R2, admin uploads). Anything else - absolute URLs,
 * protocol-relative, javascript:, traversal - is rejected. This is an
 * allowlist, not a denylist, so a hostile stored value can never become a
 * live external/script URL.
 *
 * The URL parser is used to normalize the path, collapsing ".." dot-segments
 * when the path separators are literal slashes. Encoded separators (%2f, %5c)
 * and encoded percents (%25, entry point for double-encoding) are NOT decoded
 * by the URL parser, so they bypass normalization. We reject them outright
 * rather than attempting to out-decode an attacker: our legitimate paths
 * (e.g. /assets/img/products/a.webp) have no need for encoded separators.
 */
export function isSafeMediaUrl(u: string): boolean {
  const v = String(u ?? "").trim();
  // Must be a root-relative path. Rejects "javascript:…", "https://…",
  // and anything else carrying a scheme, before the parser sees it.
  if (!v.startsWith("/")) return false;
  // Encoded path separators (%2f, %5c) and encoded percents (%25, the entry
  // point for double-encoding) have NO legitimate use in our image paths. The
  // URL parser does NOT decode them into separators, so a dot-segment hidden
  // behind them survives normalization and defeats the prefix check below.
  // Reject outright rather than trying to out-decode an attacker.
  if (/%(?:2f|5c|25)/i.test(v)) return false;
  const BASE = "http://local.invalid";
  let parsed: URL;
  try {
    parsed = new URL(v, BASE);
  } catch {
    return false;
  }
  // A protocol-relative value ("//evil.com/x") parses to a DIFFERENT origin -
  // reject anything that escaped our own.
  if (parsed.origin !== BASE) return false;
  // Check the NORMALIZED pathname: the parser has already collapsed ".."
  // dot-segments (since they use literal slashes), so the value now resolves
  // inside one of these two prefixes or not at all.
  const p = parsed.pathname;
  return p.startsWith("/assets/") || p.startsWith("/media/");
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
          <a class="venobox" href="${esc(u)}" data-gall="product-${itemId}"><img loading="lazy" decoding="async" src="${esc(u)}" alt="img" data-ci-img="services:${itemId}:gallery.${i}" /></a>
        </div>
      </div>`,
    )
    .join("");
  return `<div class="row gy-3 product-gallery">${frames}</div>`;
}
