// Page Show/Hide: admin can hide a whole top-level page (About, Company,
// Contact, FAQ, Projects, Testimonials, Blog). Hidden = 404 on that route +
// dropped from every page's nav. Home ("/") is never hideable - it's simply
// not in HIDEABLE, so isHidden() can never return true for it.
//
// PONYTAIL: no schema change. Visibility rides the same `content` table
// every other CMS field already uses - one row per page, key
// `page.<slug>.hidden`, value '1' (hidden) or '' (visible/absent).
// hiddenPages() reads through loadContent()'s existing 30s cache (the same
// cache the public pages already pay for), so a hide/show toggled in admin
// can take up to ~30s to reach the live site. (The admin toggle UI itself
// reads/writes D1 directly - see admin-pages.ts - so it always reflects the
// real state instantly; only the public-facing render lags.)
import type { Env } from "../env";
import { loadContent } from "./content";

export const HIDEABLE = ["about", "company", "contact", "faq", "projects", "testimonials", "blog"] as const;
export type HideableSlug = (typeof HIDEABLE)[number];

/** content table key holding a hideable page's visibility flag. */
export function hiddenKey(slug: string): string {
  return `page.${slug}.hidden`;
}

/** Slugs currently hidden (content row page.<slug>.hidden === '1'). */
export async function hiddenPages(env: Env): Promise<Set<string>> {
  const content = await loadContent(env).catch(() => new Map());
  const hidden = new Set<string>();
  for (const slug of HIDEABLE) {
    if (content.get(hiddenKey(slug))?.value === "1") hidden.add(slug);
  }
  return hidden;
}

/** route = "/about" etc. Home ("/") -> slug "" -> never in HIDEABLE -> always false. */
export function isHidden(hidden: Set<string>, route: string): boolean {
  return hidden.has(route.replace(/^\//, ""));
}

// Same look as index.ts's asset-fallback 404 (dark themed card, back-home
// link) - a hidden page 404s exactly like a truly-missing URL would.
const NOT_FOUND_HTML = `<!doctype html><meta charset="utf-8"><title>Page not found · StackNord</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;min-height:100vh;margin:0;display:flex;align-items:center;justify-content:center;background:#0f172a;color:#e2e8f0;text-align:center}a{color:#818cf8;text-decoration:none}a:hover{text-decoration:underline}h1{font-size:72px;margin:0}</style>
<div><h1>404</h1><p>Sorry, this page doesn't exist.</p><p><a href="/">&larr; Back to home</a></p></div>`;

export function hiddenPage404(): Response {
  return new Response(NOT_FOUND_HTML, { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
}

/**
 * Appends a tiny inline script before </body> that hides the <li> of any
 * nav link pointing at a hidden route. Client-side cosmetics only - the real
 * enforcement is hiddenPage404() above; this just keeps every page's menu in
 * sync so a hidden page doesn't linger as a dead link.
 */
export function injectNavHide(res: Response, hidden: Set<string>): Response {
  if (hidden.size === 0) return res;
  const routes = JSON.stringify([...hidden].map((s) => `/${s}`));
  const script =
    `<script>(function(){var HIDDEN=${routes};` +
    `document.querySelectorAll('a[href]').forEach(function(a){` +
    `try{if(HIDDEN.indexOf(new URL(a.href, location.origin).pathname)!==-1){` +
    `var li=a.closest('li');(li||a).style.display='none';}}catch(e){}});})();</script>`;
  return new HTMLRewriter()
    .on("body", {
      element(el) {
        el.append(script, { html: true });
      },
    })
    .transform(res);
}
