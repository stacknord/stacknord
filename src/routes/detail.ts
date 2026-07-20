import type { Hono } from "hono";
import type { Env } from "../env";
import { html } from "../lib/render";
import { loadContent } from "../lib/content";
import { injectContent } from "../lib/inject";
import type { CmsValue } from "../lib/inject";
import { injectLists } from "../lib/listinject";
import { isAdminRequest, injectEditMode } from "../lib/editmode";
import { hiddenPages, injectNavHide } from "../lib/pagevis";
import {
  loadBlogPostBySlug,
  loadAdjacentPosts,
  loadApprovedComments,
  loadCollectionItemBySlug,
  esc,
  type BlogPost,
  type BlogComment,
  type Item,
} from "../lib/collections";
import { coerceSpecTable, renderSpecTable } from "../lib/specs";
import { coerceGallery, renderGallery } from "../lib/gallery";

import blogDetails from "../templates/blog-details.html";
import serviceDetails from "../templates/service-details.html";
import projectDetails from "../templates/project-details.html";
import teamDetails from "../templates/team-details.html";

export function registerDetail(app: Hono<{ Bindings: Env }>) {
  app.get("/blog/:slug", async (c) => {
    const slug = c.req.param("slug");
    const post = await loadBlogPostBySlug(c.env, slug).catch(() => null);
    if (!post) return c.text("Not found", 404);

    // D1 hiccup on any of these → empty/blank → injector leaves theme
    // fallback (page-header stub text, static demo comments) so the page
    // still renders instead of 500ing.
    const [globals, adjacent, comments, hidden] = await Promise.all([
      loadContent(c.env).catch(() => new Map<string, CmsValue>()),
      loadAdjacentPosts(c.env, post.published_at).catch(() => ({ prev: null, next: null })),
      loadApprovedComments(c.env, post.id).catch(() => []),
      hiddenPages(c.env).catch(() => new Set<string>()),
    ]);

    const content = new Map<string, CmsValue>(globals);
    setPostFields(content, post, comments.length);
    setAdjacent(content, "prev", adjacent.prev, "Previous", "fa-arrow-left");
    setAdjacent(content, "next", adjacent.next, "Next", "fa-arrow-right");

    let response = injectNavHide(injectLists(injectContent(html(blogDetails), content), c.env), hidden);
    // Fill the comment form's hidden post_id so a submitted comment binds to
    // THIS post (otherwise /api/comments rejects with "post_id required") and
    // render the APPROVED comments (admin panel -> Comments) into the list -
    // the template ships an empty <ul class="comments-box">; the old static
    // theme-demo comments ("awesome theme!") are gone.
    response = new HTMLRewriter()
      .on('input[name="post_id"]', {
        element(e) {
          e.setAttribute("value", String(post.id));
        },
      })
      .on("ul.comments-box", {
        element(e) {
          e.setInnerContent(renderComments(comments), { html: true });
        },
      })
      .transform(response);
    if (await isAdminRequest(c)) response = injectEditMode(response);
    return response;
  });

  // /services/:slug, /projects/:slug, /team/:slug - same shape as /blog/:slug:
  // load the one published collection_items row by slug (404 if missing/draft/
  // archived), merge globals + item fields, inject, done. No adjacent-post nav
  // on these three (theme doesn't need it here; unlike blog there's no
  // published_at ordering on collection_items to build "prev/next" from).
  app.get("/services/:slug", async (c) => {
    const item = await loadCollectionItemBySlug(c.env, "services", c.req.param("slug")).catch(() => null);
    if (!item) return c.text("Not found", 404);

    const globals = await loadContent(c.env).catch(() => new Map<string, CmsValue>());
    const hidden = await hiddenPages(c.env).catch(() => new Set<string>());
    const content = new Map<string, CmsValue>(globals);
    setServiceFields(content, item);

    let response = injectNavHide(injectLists(injectContent(html(serviceDetails), content), c.env), hidden);
    if (await isAdminRequest(c)) response = injectEditMode(response);
    return response;
  });

  app.get("/projects/:slug", async (c) => {
    const item = await loadCollectionItemBySlug(c.env, "projects", c.req.param("slug")).catch(() => null);
    if (!item) return c.text("Not found", 404);

    const globals = await loadContent(c.env).catch(() => new Map<string, CmsValue>());
    const hidden = await hiddenPages(c.env).catch(() => new Set<string>());
    const content = new Map<string, CmsValue>(globals);
    setProjectFields(content, item);

    let response = injectNavHide(injectLists(injectContent(html(projectDetails), content), c.env), hidden);
    if (await isAdminRequest(c)) response = injectEditMode(response);
    return response;
  });

  app.get("/team/:slug", async (c) => {
    const item = await loadCollectionItemBySlug(c.env, "team_members", c.req.param("slug")).catch(() => null);
    if (!item) return c.text("Not found", 404);

    const globals = await loadContent(c.env).catch(() => new Map<string, CmsValue>());
    const hidden = await hiddenPages(c.env).catch(() => new Set<string>());
    const content = new Map<string, CmsValue>(globals);
    setMemberFields(content, item);

    let response = injectNavHide(injectLists(injectContent(html(teamDetails), content), c.env), hidden);
    if (await isAdminRequest(c)) response = injectEditMode(response);
    return response;
  });
}

// Round-10: per-product "random" images. Deterministic by slug (hash -> pick)
// so a given product always shows the same banner/photos (no flicker across
// loads), while different products vary. Only set when the admin hasn't
// uploaded their own value (admin edit in D1 wins).
function slugHash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}
const PRODUCT_BANNERS = ["/assets/img/product-banner-1.webp", "/assets/img/product-banner-2.webp"];
const PRODUCT_FEATURES = [
  "/assets/img/product-feature-1.webp",
  "/assets/img/product-feature-2.webp",
  "/assets/img/product-feature-3.webp",
];

function setServiceFields(content: Map<string, CmsValue>, item: Item) {
  // Hero banner: one of 2 per product; the two photos above "What You Get":
  // 2 distinct of the 3, rotated by slug. These route-set values deliberately
  // OVERRIDE the D1 globals: those keys hold ONE site-wide value (an earlier
  // round set the same photo for every product), and the client now wants
  // per-product variety - which a single global key cannot express.
  const h = slugHash(item.slug || String(item.id));
  content.set("service-details.header.bg", { value: PRODUCT_BANNERS[h % PRODUCT_BANNERS.length], type: "image" });
  content.set("service.gallery1", { value: PRODUCT_FEATURES[h % 3], type: "image" });
  content.set("service.gallery2", { value: PRODUCT_FEATURES[(h + 1) % 3], type: "image" });
  // service-details.html's page-header h2 is the title slot (same slot
  // pattern as post.title on blog-details.html), .service-featured-img the
  // image, and the first paragraph under it the body.
  content.set("service.title", { value: item.data.title ?? "", type: "text" });
  content.set("service.body", { value: item.data.body ?? "", type: "richtext" });
  if (item.image) content.set("service.image", { value: item.image, type: "image" });

  // Specs/gallery are nested structures, not plain slots - build the HTML and
  // richtext-inject the whole block (same trick member.skills uses). An empty
  // value leaves the template's own fallback copy in place (proven behaviour),
  // so a product with no spec sheet reads "available on request" rather than
  // rendering an empty table.
  const specs = coerceSpecTable(item.data.specs);
  if (specs) content.set("service.specs", { value: renderSpecTable(specs), type: "richtext" });

  // Gallery falls back to the hero image when one exists; hero is de-duped if
  // already listed. When the product has no images at all, the key is left
  // unset and the template's own fallback copy shows.
  const listed = coerceGallery(item.data.gallery);
  const urls = listed.length ? listed : item.image ? [item.image] : [];
  if (urls.length) content.set("service.gallery", { value: renderGallery(urls, item.id), type: "richtext" });
}

function setProjectFields(content: Map<string, CmsValue>, item: Item) {
  content.set("project.title", { value: item.data.title ?? "", type: "text" });
  content.set("project.category", { value: item.data.category ?? "", type: "text" });
  // No "body" field in the seeded projects data (project-item cards only ever
  // carried category+title+image) - set it anyway so an admin-added
  // description (Phase 5) renders; empty value = TextHandler leaves the
  // theme's own placeholder paragraph (fallback proven).
  content.set("project.body", { value: item.data.body ?? "", type: "richtext" });
  if (item.image) content.set("project.image", { value: item.image, type: "image" });
}

function setMemberFields(content: Map<string, CmsValue>, item: Item) {
  // team-details.html's page-header doubles as the title slot on this theme
  // (its demo h2 is already a specific "Abraham McGraw", not generic copy
  // like service/project-details' page-header) - h4 kicker ("Team Details")
  // has no other per-item slot on this template, so it's repurposed as the
  // position/role line (kicker-over-heading is a standard hero pattern).
  content.set("member.name", { value: item.data.name ?? "", type: "text" });
  content.set("member.position", { value: item.data.position ?? "", type: "text" });
  if (item.image) content.set("member.photo", { value: item.image, type: "image" });
  content.set("member.bio", { value: item.data.bio ?? "", type: "richtext" });

  for (const key of ["facebook", "twitter", "instagram", "tiktok"] as const) {
    const href = item.data[key];
    if (href) content.set(`member.${key}`, { value: href, type: "url" });
  }

  // Skill bars are a nested repeating structure (label + %), not a plain
  // text/image/href slot - render them as one richtext blob replacing
  // <ul class="skill-wrap">'s inner HTML (same "build the HTML string,
  // richtext-inject the whole list" trick post.tags already uses below).
  // No collection_items seeded today carry item.data.skills (theme's demo
  // team cards never had a skills field to scrape) - until an admin (Phase 5)
  // adds some, this stays unset and the theme's own two static skill bars
  // are the fallback.
  if (Array.isArray(item.data.skills) && item.data.skills.length) {
    const bars = item.data.skills
      .map((s: any, idx: number) => {
        const label = esc(s?.label ?? "");
        const pct = Math.max(0, Math.min(100, Math.round(Number(s?.percent) || 0)));
        return `<li class="skill-item">
              <h4>${label}</h4>
              <div class="progress-box">
                <div class="progress">
                  <div class="progress-bar wow progress-bar-anim" data-wow-delay="${idx * 200}ms" data-wow-duration="2000ms" role="progressbar" style="--progress-bar-count: ${pct}%">
                    <span>${pct}%</span>
                  </div>
                </div>
              </div>
            </li>`;
      })
      .join("");
    content.set("member.skills", { value: bars, type: "richtext" });
  }
}

/**
 * APPROVED comments -> theme comment markup. No avatar (the theme's demo
 * avatars 404'd as broken "img" placeholders - client asked them removed) and
 * no fake Reply link. All user-supplied fields are esc()'d - comments are
 * anonymous public input, so this must stay XSS-safe.
 */
function renderComments(comments: BlogComment[]): string {
  if (!comments.length) {
    return `<li class="comment"><div class="comment-inner"><div class="comment-wrap">
              <div class="comment-area"><p>No comments yet — be the first to share your thoughts below.</p></div>
            </div></div></li>`;
  }
  return comments
    .map((cm) => {
      const ts = Number(cm.created_at) || 0;
      const d = new Date(ts > 1e12 ? ts : ts * 1000);
      const when = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
      return `<li class="comment"><div class="comment-inner"><div class="comment-wrap">
                <div class="comments-meta"><h4>${esc(cm.name ?? "Visitor")} <span>${esc(when)}</span></h4></div>
                <div class="comment-area"><p>${esc(cm.comment ?? "")}</p></div>
              </div></div></li>`;
    })
    .join("");
}

function setPostFields(content: Map<string, CmsValue>, post: BlogPost, commentCount: number) {
  content.set("post.title", { value: post.title ?? "", type: "text" });
  content.set("post.author", { value: post.author ?? "", type: "text" });
  content.set("post.date", { value: post.date_label ?? "", type: "text" });
  // No slot for category on this theme's page-header (only user/calendar/comment
  // meta icons) - kept in the map for completeness/future template use, not
  // consumed by any data-cms tag today.
  content.set("post.category", { value: post.category ?? "", type: "text" });
  content.set("post.body", { value: post.body ?? "", type: "richtext" });
  if (post.image) content.set("post.image", { value: post.image, type: "image" });

  // The post-meta <li>s each wrap an icon + text as one text node (no span
  // around just the text) - TextHandler replaces an element's whole inner
  // content, so the icon has to travel with the value (same pattern already
  // used for global.header.trackLabel).
  content.set("post.authorMeta", {
    value: `<i class="fa-regular fa-user"></i>${esc(post.author ?? "")}`,
    type: "richtext",
  });
  content.set("post.dateMeta", {
    value: `<i class="fa-regular fa-calendar-lines"></i>${esc(post.date_label ?? "")}`,
    type: "richtext",
  });
  content.set("post.commentsMeta", {
    value: `<i class="fa-regular fa-message-dots"></i>Comments ${commentCount}`,
    type: "richtext",
  });

  if (post.tags) {
    const tagLis = post.tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => `<li><a href="#">${esc(t)}</a></li>`)
      .join("");
    if (tagLis) content.set("post.tags", { value: tagLis, type: "richtext" });
  }
}

function setAdjacent(
  content: Map<string, CmsValue>,
  which: "prev" | "next",
  post: BlogPost | null,
  label: string,
  icon: string,
) {
  const iconHtml = `<i class="fa-regular ${icon}"></i>`;
  const labelSpan = which === "prev" ? `<span>${iconHtml}${label}</span>` : `<span>${label}${iconHtml}</span>`;

  if (post) {
    content.set(`post.${which}Href`, { value: `/blog/${post.slug}`, type: "url" });
    content.set(`post.${which}Title`, { value: `${labelSpan}${esc(post.title ?? "")}`, type: "richtext" });
  } else {
    // At the newest/oldest boundary there's no adjacent post - point back at
    // the blog list instead of leaving the theme's stale "/blog/sample" link.
    content.set(`post.${which}Href`, { value: "/blog", type: "url" });
    content.set(`post.${which}Title`, { value: `${labelSpan}Back to Blog`, type: "richtext" });
  }
}
