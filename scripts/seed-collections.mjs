// Derive initial collection_items + blog_posts rows from the theme's own demo
// cards (the same markup renderCard in src/lib/cards.ts was copied verbatim
// from). Idempotent: INSERT OR IGNORE + deterministic unique slugs, so
// reseeding never duplicates rows or clobbers later admin edits.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parse } from "node-html-parser";

const TPL = path.resolve("src/templates");
const OUT = path.resolve("seed/collections.sql");

const sqlStr = (s) => `'${String(s ?? "").replace(/'/g, "''")}'`;
const cleanText = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

function slugify(s) {
  const base = cleanText(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "item";
}

function uniqueSlug(base, used) {
  let slug = base;
  let n = 2;
  while (used.has(slug)) {
    slug = `${base}-${n}`;
    n++;
  }
  used.add(slug);
  return slug;
}

function required(value, label) {
  if (!value) throw new Error(`seed-collections: missing ${label}`);
  return value;
}

async function loadDom(file) {
  return parse(await readFile(path.join(TPL, file), "utf8"));
}

const collectionRows = []; // {collection, slug, sort_order, image, data, status}
const blogRows = []; // {slug,title,excerpt,body,image,author,category,date_label,status,published_at}

// ---- services (index.html .service-item x3) ----
// Keys mirror renderCard.services reads (cards.ts): data.title, data.body,
// data.icon, data.readMoreLabel. `readMoreHref` is a key renderCard also
// reads, but the theme's demo value ("/services/sample") is one generic
// placeholder shared by all 3 items - seeding it verbatim would make every
// card's Read More link identical instead of per-item. Left unset so
// renderCard's own fallback (`/services/${slug}`) computes a real per-item
// link once P3 T5 adds the detail route (today both 404 the same either way).
{
  const root = await loadDom("index.html");
  const container = required(root.querySelector('[data-cms-list="services"]'), "services container");
  const items = container.querySelectorAll(".service-item");
  const used = new Set();
  items.forEach((el, idx) => {
    const title = cleanText(required(el.querySelector("h3 a"), `services[${idx}] title`).text);
    const body = cleanText(required(el.querySelector(".service-content p"), `services[${idx}] body`).text);
    const icon = required(el.querySelector(".service-icon i"), `services[${idx}] icon`).getAttribute("class") || "";
    const readMoreLabel = cleanText(required(el.querySelector(".read-more"), `services[${idx}] readMoreLabel`).text);
    const image = required(el.querySelector(".service-thumb img"), `services[${idx}] image`).getAttribute("src") || "";
    const slug = uniqueSlug(slugify(title), used);
    collectionRows.push({
      collection: "services",
      slug,
      sort_order: idx,
      image,
      data: { title, body, icon, readMoreLabel },
      status: "published",
    });
  });
}

// ---- projects (projects.html .project-item x6, plain grid - carousel on
// index.html has the same 6 items in the same order, so only one source is
// parsed to avoid double rows) ----
{
  const root = await loadDom("projects.html");
  const container = required(root.querySelector('[data-cms-list="projects"]'), "projects container");
  const items = container.querySelectorAll(".project-item");
  const used = new Set();
  items.forEach((el, idx) => {
    const categoryEl = required(el.querySelector(".category"), `projects[${idx}] category`);
    const category = cleanText(categoryEl.text);
    const categoryHref = categoryEl.getAttribute("href") || "/projects";
    const title = cleanText(required(el.querySelector(".project-content h3 a"), `projects[${idx}] title`).text);
    const image = required(el.querySelector(".project-thumb img"), `projects[${idx}] image`).getAttribute("src") || "";
    const slug = uniqueSlug(slugify(title), used);
    collectionRows.push({
      collection: "projects",
      slug,
      sort_order: idx,
      image,
      data: { category, categoryHref, title },
      status: "published",
    });
  });
}

// ---- team_members (index.html .team-item x4; about.html carries the
// identical 4 demo names/positions, so only index.html is parsed) ----
{
  const root = await loadDom("index.html");
  const container = required(root.querySelector('[data-cms-list="team_members"]'), "team_members container");
  const items = container.querySelectorAll(".team-item");
  const used = new Set();
  items.forEach((el, idx) => {
    const name = cleanText(required(el.querySelector(".team-content h3 a"), `team_members[${idx}] name`).text);
    const position = cleanText(required(el.querySelector(".position"), `team_members[${idx}] position`).text);
    const image = required(el.querySelector(".team-thumb img"), `team_members[${idx}] image`).getAttribute("src") || "";
    const socials = el.querySelectorAll(".team-social li a");
    const [facebook, twitter, instagram, tiktok] = ["#", "#", "#", "#"].map(
      (fallback, i) => socials[i]?.getAttribute("href") || fallback,
    );
    const slug = uniqueSlug(slugify(name), used);
    collectionRows.push({
      collection: "team_members",
      slug,
      sort_order: idx,
      image,
      data: { name, position, facebook, twitter, instagram, tiktok },
      status: "published",
    });
  });
}

// ---- testimonials (testimonials.html .testimonial-item x4) ----
{
  const root = await loadDom("testimonials.html");
  const container = required(root.querySelector('[data-cms-list="testimonials"]'), "testimonials container");
  const items = container.querySelectorAll(".testimonial-item");
  const used = new Set();
  items.forEach((el, idx) => {
    const h3 = required(el.querySelector(".client-info h3"), `testimonials[${idx}] name/role`);
    const roleEl = h3.querySelector("span");
    const role = roleEl ? cleanText(roleEl.text) : "";
    const name = cleanText(cleanText(h3.text).replace(role, ""));
    const quote = cleanText(required(el.querySelector(".testi-content p"), `testimonials[${idx}] quote`).text);
    const rating = el.querySelectorAll(".rattings li").length;
    const image = required(el.querySelector(".testi-thumb img"), `testimonials[${idx}] image`).getAttribute("src") || "";
    const slug = uniqueSlug(slugify(name), used);
    collectionRows.push({
      collection: "testimonials",
      slug,
      sort_order: idx,
      image,
      data: { name, role, quote, rating },
      status: "published",
    });
  });
}

// ---- sponsors (index.html .sponsor-carousel .swiper-slide x6) ----
{
  const root = await loadDom("index.html");
  const container = required(root.querySelector('[data-cms-list="sponsors:carousel"]'), "sponsors container");
  const items = container.querySelectorAll(".swiper-slide");
  const used = new Set();
  items.forEach((el, idx) => {
    const image = required(el.querySelector("img"), `sponsors[${idx}] image`).getAttribute("src") || "";
    const href = el.querySelector("a")?.getAttribute("href") || "#";
    const base = path.basename(image, path.extname(image)) || `sponsor-${idx + 1}`;
    const slug = uniqueSlug(slugify(base), used);
    collectionRows.push({
      collection: "sponsors",
      slug,
      sort_order: idx,
      image,
      data: { href },
      status: "published",
    });
  });
}

// ---- faq_items (faq.html #faq-accordion .accordion-item x4) ----
{
  const root = await loadDom("faq.html");
  const container = required(root.querySelector('[data-cms-list="faq_items"]'), "faq_items container");
  const items = container.querySelectorAll(".accordion-item");
  const used = new Set();
  items.forEach((el, idx) => {
    const question = cleanText(required(el.querySelector(".accordion-button"), `faq_items[${idx}] question`).text);
    const answer = cleanText(required(el.querySelector(".accordion-body p"), `faq_items[${idx}] answer`).text);
    const slug = uniqueSlug(slugify(question), used);
    collectionRows.push({
      collection: "faq_items",
      slug,
      sort_order: idx,
      image: null,
      data: { question, answer },
      status: "published",
    });
  });
}

// ---- branches (company.html .branch-wrapper li x5) ----
{
  const root = await loadDom("company.html");
  const container = required(root.querySelector('[data-cms-list="branches"]'), "branches container");
  const items = container.querySelectorAll("li");
  const used = new Set();
  items.forEach((el, idx) => {
    const country = cleanText(required(el.querySelector("h3"), `branches[${idx}] country`).text);
    const address = cleanText(required(el.querySelector("p"), `branches[${idx}] address`).text);
    const image = required(el.querySelector("img"), `branches[${idx}] image`).getAttribute("src") || "";
    const slug = uniqueSlug(slugify(country), used);
    collectionRows.push({
      collection: "branches",
      slug,
      sort_order: idx,
      image,
      data: { country, address },
      status: "published",
    });
  });
}

// ---- blog (blog-grid.html .post-card x6 -> blog_posts table; index.html's
// "blog:card" teaser repeats the first 3 of these same posts, so only
// blog-grid.html - the full 6-post source - is parsed) ----
{
  const root = await loadDom("blog-grid.html");
  const container = required(root.querySelector('[data-cms-list="blog"]'), "blog container");
  const items = container.querySelectorAll(".post-card");
  const used = new Set();
  items.forEach((el, idx) => {
    const title = cleanText(required(el.querySelector(".post-content h3 a"), `blog[${idx}] title`).text);
    const excerpt = cleanText(required(el.querySelector(".post-content p"), `blog[${idx}] excerpt`).text);
    const image = required(el.querySelector(".post-thumb img"), `blog[${idx}] image`).getAttribute("src") || "";
    const metaLinks = el.querySelectorAll(".post-meta li a");
    const author = cleanText(metaLinks[0]?.text);
    const category = cleanText(metaLinks[1]?.text);
    const time = required(el.querySelector(".post-date time"), `blog[${idx}] date`);
    const daySpan = time.querySelector("span");
    const day = daySpan ? cleanText(daySpan.text) : "";
    const rest = cleanText(cleanText(time.text).replace(day, ""));
    const dateLabel = cleanText(`${day} ${rest}`);
    const slug = uniqueSlug(slugify(title), used);
    // Deterministic descending published_at so ORDER BY published_at DESC
    // (loadBlogPosts, collections.ts) preserves the theme's DOM order without
    // relying on Date.now() (unavailable/nondeterministic in this script).
    const publishedAt = 1000 - idx;
    blogRows.push({
      slug,
      title,
      excerpt,
      body: excerpt,
      image,
      author,
      category,
      date_label: dateLabel,
      status: "published",
      published_at: publishedAt,
    });
  });
}

// ---- render SQL ----
const lines = [];
for (const r of collectionRows) {
  lines.push(
    `INSERT OR IGNORE INTO collection_items (collection,slug,sort_order,image,data,status) VALUES (${sqlStr(r.collection)},${sqlStr(r.slug)},${r.sort_order},${r.image ? sqlStr(r.image) : "NULL"},${sqlStr(JSON.stringify(r.data))},${sqlStr(r.status)});`,
  );
}
for (const r of blogRows) {
  lines.push(
    `INSERT OR IGNORE INTO blog_posts (slug,title,excerpt,body,image,author,category,date_label,status,published_at) VALUES (${sqlStr(r.slug)},${sqlStr(r.title)},${sqlStr(r.excerpt)},${sqlStr(r.body)},${sqlStr(r.image)},${sqlStr(r.author)},${sqlStr(r.category)},${sqlStr(r.date_label)},${sqlStr(r.status)},${r.published_at});`,
  );
}

await mkdir(path.dirname(OUT), { recursive: true });
await writeFile(OUT, lines.join("\n") + "\n", "utf8");

const byCollection = collectionRows.reduce((acc, r) => {
  acc[r.collection] = (acc[r.collection] || 0) + 1;
  return acc;
}, {});
console.log("Row counts:", { ...byCollection, blog: blogRows.length });
console.log(`Wrote ${collectionRows.length + blogRows.length} rows to ${OUT}`);
