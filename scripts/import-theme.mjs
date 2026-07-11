// Copies the source theme into the project and rewrites URLs.
// - ../new/assets  -> public/assets  (served directly by Cloudflare)
// - ../new/*.html  -> src/templates/*.html  with links rewritten
import { cp, readFile, writeFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";

const SRC = path.resolve("../new");
const ASSETS_OUT = path.resolve("public/assets");
const TPL_OUT = path.resolve("src/templates");

// Map theme .html filenames to pretty routes for link rewriting.
const ROUTE_MAP = {
  "index.html": "/",
  "about.html": "/about",
  "company.html": "/company",
  "contact.html": "/contact",
  "faq.html": "/faq",
  "projects.html": "/projects",
  "project-details.html": "/projects/sample",
  "service-details.html": "/services/sample",
  "testimonials.html": "/testimonials",
  "team-details.html": "/team/sample",
  "blog-grid.html": "/blog",
  "blog-details.html": "/blog/sample",
};

function rewrite(html) {
  // 1) Root-absolute asset URLs: href/src="assets/..." -> "/assets/..."
  html = html.replace(/(href|src)=("|')(\.\.\/)*assets\//g, '$1=$2/assets/');
  // 1b) srcset="assets/foo.jpg 1x, assets/bar.jpg 2x" (and relative "../assets/…" forms)
  html = html.replace(/(srcset=)("|')([^"']*)\2/g, (m, attr, quote, value) => {
    const rewritten = value.replace(/(^|,\s*)(\.\.\/)*assets\//g, "$1/assets/");
    return `${attr}${quote}${rewritten}${quote}`;
  });
  // 1c) CSS url(...) references, with or without quotes, with or without leading ../
  html = html.replace(/url\((\s*)(["']?)(\.\.\/)*assets\//g, "url($1$2/assets/");
  // 2) Page links: "xxx.html" (and "./xxx.html") -> pretty route
  for (const [file, route] of Object.entries(ROUTE_MAP)) {
    const re = new RegExp(`(href=)("|')(\\./)?${file.replace(".", "\\.")}`, "g");
    html = html.replace(re, `$1$2${route}`);
  }
  // 3) Remove theme-author Cloudflare Insights beacon + email-decode script tags.
  html = html.replace(/<script[^>]*beacon\.min\.js[^>]*><\/script>/g, "");
  html = html.replace(/<script[^>]*email-decode\.min\.js[^>]*><\/script>/g, "");
  // 3b) Remove theme-author's stale Cloudflare challenge-platform inline script
  // (injects a hidden iframe + __CF$cv$params ray id left over from the theme author's own CF account).
  html = html.replace(
    /<script[^>]*>(?:(?!<\/script>)[\s\S])*?__CF\$cv\$params(?:(?!<\/script>)[\s\S])*?<\/script>/g,
    ""
  );
  return html;
}

// Idempotent: wipe previous outputs before re-copying/re-writing.
await rm(ASSETS_OUT, { recursive: true, force: true });
await rm(TPL_OUT, { recursive: true, force: true });
await mkdir(ASSETS_OUT, { recursive: true });
await mkdir(TPL_OUT, { recursive: true });
await cp(path.join(SRC, "assets"), ASSETS_OUT, { recursive: true });

for (const file of Object.keys(ROUTE_MAP)) {
  const raw = await readFile(path.join(SRC, file), "utf8");
  await writeFile(path.join(TPL_OUT, file), rewrite(raw), "utf8");
}
console.log("Imported theme: assets -> public/assets, templates -> src/templates");
