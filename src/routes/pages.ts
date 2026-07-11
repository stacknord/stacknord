import type { Hono } from "hono";
import type { Env } from "../env";
import { html } from "../lib/render";
import { loadContent } from "../lib/content";
import { injectContent } from "../lib/inject";
import type { CmsValue } from "../lib/inject";
import { injectLists } from "../lib/listinject";

import index from "../templates/index.html";
import about from "../templates/about.html";
import company from "../templates/company.html";
import contact from "../templates/contact.html";
import faq from "../templates/faq.html";
import projects from "../templates/projects.html";
import testimonials from "../templates/testimonials.html";
import blogGrid from "../templates/blog-grid.html";

const STATIC_PAGES: Record<string, string> = {
  "/": index,
  "/about": about,
  "/company": company,
  "/contact": contact,
  "/faq": faq,
  "/projects": projects,
  "/testimonials": testimonials,
  "/blog": blogGrid,
};

export function registerPages(app: Hono<{ Bindings: Env }>) {
  for (const [route, template] of Object.entries(STATIC_PAGES)) {
    app.get(route, async (c) => {
      // D1 hiccup → empty map → injector leaves theme fallback → site stays up
      const content = await loadContent(c.env).catch(
        () => new Map<string, CmsValue>(),
      );
      return injectLists(injectContent(html(template), content), c.env);
    });
  }
}
