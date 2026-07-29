import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const SEED_DIR = join(ROOT, "seed");
const PUBLIC_MEDIA_DIR = join(ROOT, "public", "media");

const REMOTE_HOST = "https://stacknord.chovatiyamehul2003.workers.dev";

// Create output directory if it doesn't exist
if (!existsSync(PUBLIC_MEDIA_DIR)) {
  mkdirSync(PUBLIC_MEDIA_DIR, { recursive: true });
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

console.log(`Downloading ${mediaKeys.size} production media files directly to public/media/…`);

async function download(key) {
  const url = `${REMOTE_HOST}/media/${key}`;
  const dest = join(PUBLIC_MEDIA_DIR, key);
  
  // Make sure subdirectory exists if key contains slashes
  const destDir = dirname(dest);
  if (!existsSync(destDir)) {
    mkdirSync(destDir, { recursive: true });
  }

  console.log(`  Downloading ${url} -> ${dest}…`);
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Status ${res.status}`);
    const buf = await res.arrayBuffer();
    writeFileSync(dest, Buffer.from(buf));
    console.log(`    ✓ Saved`);
  } catch (err) {
    console.error(`    ✗ Failed to download ${key}:`, err.message);
  }
}

async function main() {
  for (const key of mediaKeys) {
    await download(key);
  }
  console.log(`\nAll production media files saved to ${PUBLIC_MEDIA_DIR} and ready for deployment!`);
}

main();
