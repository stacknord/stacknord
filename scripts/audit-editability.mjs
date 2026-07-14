// Deterministic editability audit. Fetches a rendered page, walks the DOM, and
// flags every visible CONTENT element (text / image / icon) that has NO editable
// tag on itself or an ancestor. 100% coverage - no LLM guessing.
// Usage: node scripts/audit-editability.mjs <url> [url2 ...]
import { parse } from "node-html-parser";

const EDIT_ATTRS = [
  "data-cms", "data-cms-img", "data-cms-bg", "data-cms-icon",
  "data-cms-attr", "data-ci", "data-ci-img", "data-cms-list",
];
// Regions that are site structure/UI, legitimately not "content to edit".
const SKIP_ANCESTOR_CLASS = [
  "nav-menu", "top-header-nav", "header-social-share", "menu-right-item",
  "mobile-navigation-menu", "footer-menu", "footer-links", "swiper-pagination",
  "slider-pagination", "scroll-top", "pagination", "post-pagination",
  "breadcrumb", "social-share", "team-social", "tags", "widget-tags",
  "categories", "category-list", "recent-post-widget", "sidebar-search",
];
const SKIP_ID = ["popup-search-box", "cms-toolbar", "cms-icon-picker", "cms-toast"];
const TEXT_TAGS = new Set([
  "h1","h2","h3","h4","h5","h6","p","span","a","li","button","strong","b",
  "em","blockquote","figcaption","label","td","th","small","cite","div","h",
]);

function hasEditableSelfOrAncestor(node) {
  let n = node;
  while (n && n.getAttribute) {
    for (const a of EDIT_ATTRS) if (n.getAttribute(a) != null) return true;
    n = n.parentNode;
  }
  return false;
}
function inSkippedRegion(node) {
  let n = node;
  while (n && n.getAttribute) {
    const id = n.getAttribute("id");
    if (id && SKIP_ID.includes(id)) return true;
    const cls = (n.getAttribute("class") || "").split(/\s+/);
    for (const c of cls) if (SKIP_ANCESTOR_CLASS.includes(c)) return true;
    n = n.parentNode;
  }
  return false;
}
function ownText(node) {
  return node.childNodes
    .filter((c) => c.nodeType === 3)
    .map((c) => c.rawText)
    .join("")
    .replace(/&nbsp;| /g, " ")
    .trim();
}
function snippet(node) {
  return (node.text || "").replace(/\s+/g, " ").trim().slice(0, 50);
}
function sectionOf(node) {
  let n = node.parentNode, best = "";
  while (n && n.getAttribute) {
    const cls = n.getAttribute("class") || "";
    const m = cls.match(/\b([a-z]+-(section|area|wrap|wrapper|block|content|header|footer|banner|item))\b/);
    if (m && !best) best = m[1];
    n = n.parentNode;
  }
  return best;
}

async function auditUrl(url) {
  const html = await (await fetch(url)).text();
  const root = parse(html, { comment: false });
  const body = root.querySelector("body") || root;
  const found = [];
  for (const el of body.querySelectorAll("*")) {
    const tag = el.tagName ? el.tagName.toLowerCase() : "";
    if (inSkippedRegion(el)) continue;
    let kind = null, label = "";
    if (tag === "img") { kind = "image"; label = (el.getAttribute("src") || "").split("/").pop(); }
    else if (tag === "i") {
      const cls = el.getAttribute("class") || "";
      if (/\blogis\b|\bfa-/.test(cls) && ownText(el) === "") { kind = "icon"; label = cls; }
    } else if (TEXT_TAGS.has(tag)) {
      const t = ownText(el);
      if (t.length >= 2 && !/^[|/•·–—-]+$/.test(t)) { kind = "text"; label = t.slice(0, 50); }
    }
    if (!kind) continue;
    if (hasEditableSelfOrAncestor(el)) continue;
    found.push({ kind, tag, label, section: sectionOf(el) });
  }
  return { url, uneditable: found.length, items: found };
}

const urls = process.argv.slice(2);
const out = [];
for (const u of urls) {
  try { out.push(await auditUrl(u)); }
  catch (e) { out.push({ url: u, error: e.message }); }
}
console.log(JSON.stringify(out, null, 2));
