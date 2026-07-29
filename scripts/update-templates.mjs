#!/usr/bin/env node
/**
 * update-templates.mjs
 *
 * Reads the remote production database JSON (remote-content.json)
 * and updates the static HTML templates using pure regex-based matching.
 * This preserves all HTML formatting, self-closing slashes (/), comments,
 * and whitespace exactly as-is.
 *
 * Usage: node scripts/update-templates.mjs
 */

import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const SEED_DIR = join(ROOT, "seed");
const TEMPLATES_DIR = join(ROOT, "src", "templates");

/* ───────────────────────────── Data Loader ──────────────────────────── */

const map = new Map();
try {
  const contentList = JSON.parse(readFileSync(join(SEED_DIR, "remote-content.json"), "utf8"));
  for (const row of contentList) {
    map.set(row.key, { value: row.value, type: row.type });
  }
} catch (err) {
  console.error("Error loading remote-content.json:", err.message);
  process.exit(1);
}

console.log(`Loaded ${map.size} content entries from remote database`);

/* ──────────────────────────── HTML Helpers ──────────────────────────── */

function escHtml(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function escRe(s) {
  return String(s ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Find the opening-tag boundaries for the element whose tag text contains
 * a specific attribute=value pair, searching from `from`.
 * Returns { tagStart, tagEnd, tag } where tagEnd is after the closing ">".
 */
function findTag(html, from, attr, val) {
  const needle = `${attr}="${val}"`;
  const idx = html.indexOf(needle, from);
  if (idx === -1) return null;

  let s = idx;
  while (s > 0 && html[s] !== "<") s--;

  let e = idx + needle.length;
  let inQ = false, qc = "";
  while (e < html.length) {
    const c = html[e];
    if (inQ) { if (c === qc) inQ = false; }
    else if (c === '"' || c === "'") { inQ = true; qc = c; }
    else if (c === ">") break;
    e++;
  }
  return { tagStart: s, tagEnd: e + 1, tag: html.slice(s, e + 1) };
}

/**
 * Starting right after the opening tag (at `pos`), find the matching
 * closing </tagName>. Handles same-name nesting.
 */
function findClose(html, pos, tagName) {
  const lc = tagName.toLowerCase();
  let depth = 1;
  let i = pos;
  while (i < html.length && depth > 0) {
    const lt = html.indexOf("<", i);
    if (lt === -1) break;
    const rest = html.slice(lt);
    const cm = rest.match(new RegExp(`^<\\/${lc}\\s*>`, "i"));
    if (cm) {
      depth--;
      if (depth === 0) return { contentEnd: lt, closeEnd: lt + cm[0].length };
      i = lt + cm[0].length;
      continue;
    }
    const om = rest.match(new RegExp(`^<${lc}[\\s>/]`, "i"));
    if (om) {
      // walk to end of this tag to check self-closing
      let te = lt + om[0].length;
      let inQ2 = false, qc2 = "";
      while (te < html.length) {
        const c = html[te];
        if (inQ2) { if (c === qc2) inQ2 = false; }
        else if (c === '"' || c === "'") { inQ2 = true; qc2 = c; }
        else if (c === ">") break;
        te++;
      }
      if (html[te - 1] !== "/" && html.slice(lt, te + 1).slice(-2) !== "/>") depth++;
      i = te + 1;
      continue;
    }
    i = lt + 1;
  }
  return null;
}

/* Pre-compute data-cms-list container ranges so the inner-content pass
   can cheaply check whether a position falls inside one. */
function listRanges(html) {
  const ranges = [];
  let from = 0;
  while (true) {
    const idx = html.indexOf("data-cms-list=", from);
    if (idx === -1) break;
    // find opening tag
    let s = idx; while (s > 0 && html[s] !== "<") s--;
    const tn = (html.slice(s).match(/^<(\w+)/) || [])[1];
    if (!tn) { from = idx + 1; continue; }
    // find end of opening tag
    let e = idx + 14;
    let inQ = false, qc = "";
    while (e < html.length) {
      const c = html[e];
      if (inQ) { if (c === qc) inQ = false; }
      else if (c === '"' || c === "'") { inQ = true; qc = c; }
      else if (c === ">") break;
      e++;
    }
    e++;
    const cl = findClose(html, e, tn);
    if (cl) ranges.push([e, cl.closeEnd]);
    from = cl ? cl.closeEnd : e;
  }
  return ranges;
}
function insideList(ranges, pos) {
  return ranges.some(([a, b]) => pos >= a && pos < b);
}

/* ──────────────────────── Replacement passes ───────────────────────── */

/** Replace src= on elements carrying data-cms-img="key" */
function passImg(html, map) {
  let out = html;
  const hits = [];
  let from = 0;
  while (true) {
    const idx = out.indexOf('data-cms-img="', from);
    if (idx === -1) break;
    const keyEnd = out.indexOf('"', idx + 14);
    if (keyEnd === -1) break;
    const key = out.slice(idx + 14, keyEnd);
    const entry = map.get(key);
    if (entry && entry.value) {
      const ti = findTag(out, idx, "data-cms-img", key);
      if (ti) hits.push({ ...ti, key, newSrc: entry.value });
    }
    from = keyEnd + 1;
  }
  // apply from end to start
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    const newTag = replaceAttr(h.tag, "src", h.newSrc);
    out = out.slice(0, h.tagStart) + newTag + out.slice(h.tagEnd);
  }
  return out;
}

/** Replace class= on elements carrying data-cms-icon="key" */
function passIcon(html, map) {
  let out = html;
  const hits = [];
  let from = 0;
  while (true) {
    const idx = out.indexOf('data-cms-icon="', from);
    if (idx === -1) break;
    const keyEnd = out.indexOf('"', idx + 15);
    if (keyEnd === -1) break;
    const key = out.slice(idx + 15, keyEnd);
    const entry = map.get(key);
    if (entry && entry.value) {
      const ti = findTag(out, idx, "data-cms-icon", key);
      if (ti) {
        const val = entry.value.trim();
        const isImage = /^(https?:\/\/|\/|data:)/.test(val);
        if (!isImage) {
          hits.push({ ...ti, key, newClass: val });
        }
      }
    }
    from = keyEnd + 1;
  }
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    const newTag = replaceAttr(h.tag, "class", h.newClass);
    out = out.slice(0, h.tagStart) + newTag + out.slice(h.tagEnd);
  }
  return out;
}

/** Update/add background-image on elements carrying data-cms-bg="key" */
function passBg(html, map) {
  let out = html;
  const hits = [];
  let from = 0;
  while (true) {
    const idx = out.indexOf('data-cms-bg="', from);
    if (idx === -1) break;
    const keyEnd = out.indexOf('"', idx + 13);
    if (keyEnd === -1) break;
    const key = out.slice(idx + 13, keyEnd);
    const entry = map.get(key);
    if (entry && entry.value) {
      const ti = findTag(out, idx, "data-cms-bg", key);
      if (ti) hits.push({ ...ti, key, url: entry.value });
    }
    from = keyEnd + 1;
  }
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    let tag = h.tag;
    const styleMatch = tag.match(/style="([^"]*)"/);
    if (styleMatch) {
      let existing = styleMatch[1].replace(/background-image\s*:[^;]+(;|$)/g, "").trim();
      if (existing && !existing.endsWith(";")) existing += ";";
      const newStyle = `${existing} background-image: url(${h.url});`.trim();
      tag = tag.replace(/style="[^"]*"/, `style="${newStyle}"`);
    } else {
      tag = tag.replace(/>$/, ` style="background-image: url(${h.url});">`);
      tag = tag.replace(/\/>$/, ` style="background-image: url(${h.url});"/>`);
    }
    out = out.slice(0, h.tagStart) + tag + out.slice(h.tagEnd);
  }
  return out;
}

/** Update attributes specified by data-cms-attr="key:attrName" */
function passAttr(html, map) {
  let out = html;
  const hits = [];
  let from = 0;
  while (true) {
    const idx = out.indexOf('data-cms-attr="', from);
    if (idx === -1) break;
    const keyEnd = out.indexOf('"', idx + 15);
    if (keyEnd === -1) break;
    const spec = out.slice(idx + 15, keyEnd);
    const colon = spec.indexOf(":");
    if (colon === -1) { from = keyEnd + 1; continue; }
    const key = spec.slice(0, colon);
    const attr = spec.slice(colon + 1);
    const entry = map.get(key);
    if (entry && entry.value !== undefined) {
      const ti = findTag(out, idx, "data-cms-attr", spec);
      if (ti) hits.push({ ...ti, attr, newVal: entry.value });
    }
    from = keyEnd + 1;
  }
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    const newTag = replaceAttr(h.tag, h.attr, h.newVal);
    out = out.slice(0, h.tagStart) + newTag + out.slice(h.tagEnd);
  }
  return out;
}

/**
 * Replace inner content of elements carrying data-cms="key".
 * Skips elements inside data-cms-list containers.
 */
function passText(html, map) {
  const ranges = listRanges(html);
  let out = html;

  const hits = [];
  let from = 0;
  while (true) {
    const idx = out.indexOf('data-cms="', from);
    if (idx === -1) break;
    const keyEnd = out.indexOf('"', idx + 10);
    if (keyEnd === -1) break;
    const key = out.slice(idx + 10, keyEnd);
    from = keyEnd + 1;

    const entry = map.get(key);
    if (!entry || entry.value === "") continue;
    if (insideList(ranges, idx)) continue;

    const ti = findTag(out, idx, "data-cms", key);
    if (!ti || ti.tag.endsWith("/>")) continue;

    const tn = (ti.tag.match(/^<(\w+)/) || [])[1];
    if (!tn) continue;

    const cl = findClose(out, ti.tagEnd, tn);
    if (!cl) continue;

    const newContent = entry.type === "richtext" ? entry.value : escHtml(entry.value);
    hits.push({
      contentStart: ti.tagEnd,
      contentEnd: cl.contentEnd,
      newContent,
    });
  }

  // Apply from end to start
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    out = out.slice(0, h.contentStart) + h.newContent + out.slice(h.contentEnd);
  }
  return out;
}

/** Replace a single attribute value inside a tag string */
function replaceAttr(tag, name, newVal) {
  // Try double-quoted
  const dq = new RegExp(`(${escRe(name)}\\s*=\\s*")([^"]*)(")`, "i");
  if (dq.test(tag)) return tag.replace(dq, `$1${newVal}$3`);
  // Try single-quoted
  const sq = new RegExp(`(${escRe(name)}\\s*=\\s*')([^']*)(')`, "i");
  if (sq.test(tag)) return tag.replace(sq, `$1${newVal}$3`);
  return tag;
}

/* ─────────────────────────── Main Routine ──────────────────────────── */

function main() {
  const templates = readdirSync(TEMPLATES_DIR).filter((f) => f.endsWith(".html"));
  console.log(`Processing ${templates.length} templates with pure regex replacements…\n`);

  let totalChanges = 0;

  for (const file of templates) {
    const path = join(TEMPLATES_DIR, file);
    const original = readFileSync(path, "utf8");
    let html = original;

    html = passImg(html, map);
    html = passIcon(html, map);
    html = passBg(html, map);
    html = passAttr(html, map);
    html = passText(html, map);

    if (html !== original) {
      writeFileSync(path, html, "utf8");
      // count approximate change lines
      const origLines = original.split("\n");
      const newLines = html.split("\n");
      let diffs = 0;
      const max = Math.max(origLines.length, newLines.length);
      for (let i = 0; i < max; i++) {
        if (origLines[i] !== newLines[i]) diffs++;
      }
      console.log(`  ✓ ${file}  (${diffs} lines changed)`);
      totalChanges += diffs;
    } else {
      console.log(`  · ${file}  (no changes needed)`);
    }
  }

  console.log(`\nDone — ${totalChanges} total lines updated across templates.`);
}

main();
