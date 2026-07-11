import type { Hono } from "hono";
import type { Env } from "../env";
import { html } from "../lib/render";
import { loadContent } from "../lib/content";
import { injectContent } from "../lib/inject";
import type { CmsValue } from "../lib/inject";
import { injectLists } from "../lib/listinject";
import {
  loadBlogPostBySlug,
  loadAdjacentPosts,
  loadApprovedComments,
  esc,
  type BlogPost,
} from "../lib/collections";

import blogDetails from "../templates/blog-details.html";

export function registerDetail(app: Hono<{ Bindings: Env }>) {
  app.get("/blog/:slug", async (c) => {
    const slug = c.req.param("slug");
    const post = await loadBlogPostBySlug(c.env, slug).catch(() => null);
    if (!post) return c.text("Not found", 404);

    // D1 hiccup on any of these → empty/blank → injector leaves theme
    // fallback (page-header stub text, static demo comments) so the page
    // still renders instead of 500ing.
    const [globals, adjacent, comments] = await Promise.all([
      loadContent(c.env).catch(() => new Map<string, CmsValue>()),
      loadAdjacentPosts(c.env, post.published_at).catch(() => ({ prev: null, next: null })),
      loadApprovedComments(c.env, post.id).catch(() => []),
    ]);

    const content = new Map<string, CmsValue>(globals);
    setPostFields(content, post, comments.length);
    setAdjacent(content, "prev", adjacent.prev, "Previous", "fa-arrow-left");
    setAdjacent(content, "next", adjacent.next, "Next", "fa-arrow-right");

    return injectLists(injectContent(html(blogDetails), content), c.env);
  });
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
