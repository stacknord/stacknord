import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const SEED_DIR = join(ROOT, "seed");

function fetchTable(tableName, query) {
  console.log(`Fetching ${tableName} from remote D1 stacknord…`);
  try {
    const raw = execSync(`npx wrangler d1 execute stacknord --remote --command "${query}" --json`, {
      cwd: ROOT,
      maxBuffer: 20 * 1024 * 1024,
      encoding: "utf8"
    });
    // Parse the output as JSON
    const parsed = JSON.parse(raw);
    const results = parsed[0]?.results || [];
    const dest = join(SEED_DIR, `remote-${tableName}.json`);
    writeFileSync(dest, JSON.stringify(results, null, 2), "utf8");
    console.log(`  ✓ Saved ${results.length} rows to ${dest}`);
  } catch (err) {
    console.error(`  ✗ Error fetching ${tableName}:`, err.message);
    process.exit(1);
  }
}

fetchTable("content", "SELECT key, value, type FROM content WHERE value IS NOT NULL AND value != ''");
fetchTable("collection-items", "SELECT id, collection, slug, sort_order, image, data, status FROM collection_items WHERE status = 'published' ORDER BY sort_order");
fetchTable("blog-posts", "SELECT id, slug, title, excerpt, body, image, author, category, date_label, tags, status, published_at FROM blog_posts WHERE status = 'published' ORDER BY published_at DESC");
