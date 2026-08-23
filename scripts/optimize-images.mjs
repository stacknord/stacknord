// One-off: re-encode every raster under public/ to WebP and repoint every
// reference at the new filename.
//
// Why this exists: the client uploads straight off a camera, so the homepage
// was pulling 42MB of photos. Nothing on the site displays wider than the
// hero, so anything past 1920px on the long edge is bytes nobody can see.
//
// Run:  node scripts/optimize-images.mjs [--dry]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const DRY = process.argv.includes("--dry");
const MAX = 1920;
const Q = 82;
const ROOT = process.cwd();
const IMG_DIRS = ["public/media", "public/assets/img"];
// Favicons stay put: WebP favicon support is still patchy, and the file is
// 2KB anyway so there is nothing to win.
const SKIP = new Set(["favicon.png"]);
const EXT = /\.(jpe?g|png)$/i;

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (EXT.test(e.name) && !SKIP.has(e.name)) out.push(p);
  }
  return out;
}

const files = IMG_DIRS.flatMap((d) => (fs.existsSync(d) ? walk(d) : []));
console.log(`${files.length} raster files to convert`);

// Pillow does the encode; it is already on this machine and needs no new dep.
const PY = `
import sys, os
from PIL import Image
MAX, Q = ${MAX}, ${Q}
for src in sys.argv[1:]:
    dst = os.path.splitext(src)[0] + '.webp'
    im = Image.open(src)
    w, h = im.size
    if max(w, h) > MAX:
        s = MAX / max(w, h)
        im = im.resize((round(w * s), round(h * s)), Image.LANCZOS)
    if im.mode == 'P':
        im = im.convert('RGBA' if 'transparency' in im.info else 'RGB')
    elif im.mode not in ('RGB', 'RGBA'):
        im = im.convert('RGB')
    im.save(dst, 'WEBP', quality=Q, method=6)
    print('%s\t%d\t%d' % (dst, os.path.getsize(src), os.path.getsize(dst)))
`;

if (!DRY) {
  let before = 0, after = 0;
  for (let i = 0; i < files.length; i += 20) {
    const batch = files.slice(i, i + 20);
    const out = execFileSync("python", ["-c", PY, ...batch], { encoding: "utf8" });
    for (const line of out.trim().split("\n")) {
      const [, b, a] = line.split("\t");
      before += +b;
      after += +a;
    }
  }
  console.log(
    `bytes ${(before / 1048576).toFixed(2)}MB -> ${(after / 1048576).toFixed(2)}MB ` +
      `(-${(100 * (1 - after / before)).toFixed(1)}%)`,
  );
}

// Repoint every reference. Only the basenames we actually converted get
// rewritten, so an unrelated .jpg string in the codebase is left alone.
const renamed = new Map(
  files.map((f) => [path.basename(f), path.basename(f).replace(EXT, ".webp")]),
);
const TEXT_GLOBS = [
  "src/templates",
  "src/lib",
  "src/routes",
  "public/assets/css",
  "public/assets/js",
];
function textFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...textFiles(p));
    else if (/\.(html|ts|js|css)$/.test(e.name)) out.push(p);
  }
  return out;
}
let touched = 0, hits = 0;
for (const f of TEXT_GLOBS.flatMap((d) => (fs.existsSync(d) ? textFiles(d) : []))) {
  let s = fs.readFileSync(f, "utf8");
  const orig = s;
  for (const [from, to] of renamed) {
    if (s.includes(from)) {
      s = s.split(from).join(to);
      hits++;
    }
  }
  if (s !== orig) {
    touched++;
    if (!DRY) fs.writeFileSync(f, s);
  }
}
console.log(`rewrote ${hits} references across ${touched} files`);

if (!DRY) for (const f of files) fs.unlinkSync(f);
console.log(DRY ? "(dry run, nothing written)" : `removed ${files.length} originals`);
