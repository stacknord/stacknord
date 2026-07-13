// Derive initial content rows from the tagged templates. Idempotent: INSERT OR IGNORE
// so it seeds only keys not already present (never clobbers later admin edits).
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { parse } from "node-html-parser";

const TPL = path.resolve("src/templates");
const OUT = path.resolve("seed/content.sql");

const sqlStr = (s) => `'${String(s).replace(/'/g, "''")}'`;

// page tag: global.* keys → page 'global'; else first dotted segment (home/about/...).
function pageOf(key) {
  if (key.startsWith("global.")) return "global";
  return key.split(".")[0] || "page";
}

const rows = new Map(); // key → {value, type, page}  (first occurrence wins; globals dedupe across files)

// index.html is the reference-tagged template for global.* keys (Task 4) — process it
// first so its default text always wins the "first occurrence" dedupe below, regardless
// of readdir's (alphabetical) order. Without this, a page whose per-page markup differs
// from index.html's for a shared global key (e.g. a Cloudflare-obfuscated email link, or
// a page-specific copyright variant) could win the race just because its filename sorts
// earlier than "index.html", silently seeding the wrong site-wide default.
const files = (await readdir(TPL))
  .filter((f) => f.endsWith(".html"))
  .sort((a, b) => (a === "index.html" ? -1 : b === "index.html" ? 1 : a.localeCompare(b)));

for (const file of files) {
  const root = parse(await readFile(path.join(TPL, file), "utf8"));

  for (const el of root.querySelectorAll("[data-cms]")) {
    const key = el.getAttribute("data-cms");
    if (!key || rows.has(key)) continue;
    const type = el.getAttribute("data-cms-type") || "text";
    rows.set(key, { value: el.innerHTML.trim(), type, page: pageOf(key) });
  }
  for (const el of root.querySelectorAll("[data-cms-img]")) {
    const key = el.getAttribute("data-cms-img");
    if (!key || rows.has(key)) continue;
    rows.set(key, { value: (el.getAttribute("src") || "").trim(), type: "image", page: pageOf(key) });
  }
  for (const el of root.querySelectorAll("[data-cms-bg]")) {
    const key = el.getAttribute("data-cms-bg");
    if (!key || rows.has(key)) continue;
    const m = /url\(([^)]+)\)/.exec(el.getAttribute("style") || "");
    rows.set(key, { value: m ? m[1].replace(/["']/g, "").trim() : "", type: "image", page: pageOf(key) });
  }
  for (const el of root.querySelectorAll("[data-cms-icon]")) {
    const key = el.getAttribute("data-cms-icon");
    if (!key || rows.has(key)) continue;
    rows.set(key, { value: (el.getAttribute("class") || "").trim(), type: "icon", page: pageOf(key) });
  }
  for (const el of root.querySelectorAll("[data-cms-attr]")) {
    const spec = el.getAttribute("data-cms-attr");
    if (!spec) continue;
    const [key, attr] = spec.split(":");
    if (!key || !attr || rows.has(key)) continue;
    rows.set(key, { value: (el.getAttribute(attr) || "").trim(), type: "url", page: pageOf(key) });
  }
}

const lines = [...rows.entries()].map(
  ([key, r]) =>
    `INSERT OR IGNORE INTO content (key,value,type,page) VALUES (${sqlStr(key)},${sqlStr(r.value)},${sqlStr(r.type)},${sqlStr(r.page)});`
);
await mkdir(path.dirname(OUT), { recursive: true });
await writeFile(OUT, lines.join("\n") + "\n", "utf8");
console.log(`Wrote ${rows.size} content rows to ${OUT}`);
