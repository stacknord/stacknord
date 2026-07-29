import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const SEED_DIR = join(ROOT, "seed");
const MEDIA_OUT_DIR = join(SEED_DIR, "media");

const REMOTE_HOST = "https://stacknord.chovatiyamehul2003.workers.dev";

// Create output directory if it doesn't exist
if (!existsSync(MEDIA_OUT_DIR)) {
  mkdirSync(MEDIA_OUT_DIR, { recursive: true });
}

function loadJson(file) {
  try {
    return JSON.parse(readFileSync(join(SEED_DIR, file), "utf8"));
  } catch {
    return [];
  }
}

// Find all media URLs
const mediaKeys = new Set();

function scan(val) {
  if (typeof val === "string" && val.startsWith("/media/")) {
    mediaKeys.add(val.slice(7));
  } else if (val && typeof val === "object") {
    for (const k of Object.keys(val)) {
      scan(val[k]);
    }
  }
}

scan(loadJson("remote-content.json"));
scan(loadJson("remote-collection-items.json"));
scan(loadJson("remote-blog-posts.json"));

console.log(`Found ${mediaKeys.size} media files to download:`);
for (const key of mediaKeys) {
  console.log(`  - ${key}`);
}

async function download(key) {
  const url = `${REMOTE_HOST}/media/${key}`;
  const dest = join(MEDIA_OUT_DIR, key.replace(/\//g, "-"));
  console.log(`Downloading ${url} -> ${dest}…`);
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Status ${res.status}`);
    const buf = await res.arrayBuffer();
    writeFileSync(dest, Buffer.from(buf));
    console.log(`  ✓ Saved`);
  } catch (err) {
    console.error(`  ✗ Failed to download ${key}:`, err.message);
  }
}

async function main() {
  for (const key of mediaKeys) {
    await download(key);
  }
  console.log(`\nAll media files downloaded to ${MEDIA_OUT_DIR}`);
}

main();
