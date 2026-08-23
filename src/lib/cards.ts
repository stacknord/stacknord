import type { Item, BlogPost } from "./collections";
import { esc } from "./collections";
import type { IgPost } from "./instagram";
import { postImageUrl } from "./instagram";

// An icon field holds EITHER a font-icon class ("logis logis-truck-2") OR an
// uploaded image URL (the client can "add their own icon" from the inline
// picker). A URL renders as a background-image on an <i class="cms-custom-icon">
// (sized/reset by a public CSS rule in main.css so it fills the theme's icon
// slot instead of the tiny 1em glyph box); anything else is a plain glyph <i>.
// The <i> tag is kept for both (no element swap) so inline edit-mode can re-pick
// either kind without rebuilding the DOM. data-ci-icon makes it clickable in the
// inline editor (mirrors data-cms-icon for static icons).
export function iconIsImage(v: string): boolean {
  return /^(https?:\/\/|\/|data:)/.test(v.trim());
}
// Percent-encode anything that could break OUT of the CSS url('...') token (or
// the surrounding HTML style="" attribute) - quotes, parens, backslash, angle
// brackets, whitespace. A normal R2 URL ("/media/x.png") has none of these, so
// it is unchanged; a hostile value can neither close the url() nor the attr.
function cssUrl(v: string): string {
  return v.replace(/['"()\\<>\s]/g, encodeURIComponent);
}
function iconMarkup(value: string | undefined, ciRef: string): string {
  const v = (value ?? "").trim() || "logis logis-truck-2";
  if (iconIsImage(v)) {
    return `<i class="cms-custom-icon" style="background-image:url('${cssUrl(v)}')" data-ci-icon="${ciRef}"></i>`;
  }
  return `<i class="${esc(v)}" data-ci-icon="${ciRef}"></i>`;
}

// Collection text fields (title/body/name/...) are PLAIN TEXT: the inline editor
// stores each card field's textContent (not innerHTML), the admin form stores
// the typed string, and both are emitted HTML-escaped via esc(). This is the
// only rendering that is provably safe (a stored "<script>"/"<img loading="lazy" decoding="async" onerror>" is
// shown as inert text, never parsed) AND free of the double-escape bug (a plain
// "&"/"Forklifts & Co" escapes exactly once -> renders correctly). Card fields
// carry no markup, so no inline formatting is offered here - a deliberate
// trade for guaranteed safety over a leaky denylist on raw HTML.
function txt(v: unknown): string {
  return esc(String(v ?? ""));
}

// Card markup copied verbatim from the theme's service-item card
// (src/templates/index.html, .service-section > .row > .col-lg-4),
// with DB fields substituted in. Keeps exact classes so theme CSS/JS
// (WOW.js reveal, icon fonts, grid columns) keeps working unchanged.
//
// Some collections render inside BOTH a plain Bootstrap grid row (a
// listing page, e.g. projects.html) AND a Swiper carousel (index.html).
// The inner card markup is identical in both places, but the repeating
// wrapper is not: a grid row needs a `.col-*` div, a carousel needs a
// `.swiper-slide` div (Swiper's JS in main.js selects `.project-carousel
// .swiper-slide` etc. directly - without that class the carousel finds
// no slides). Since one renderCard fn can't emit two different wrappers,
// each such collection gets a second registry entry keyed
// "<collection>:carousel"; injectLists strips the ":carousel" suffix
// before querying the DB (see listinject.ts) so both keys read the same
// underlying collection.
// Registry value type is loosened to `any` because blog cards render
// BlogPost rows (own table), not collection Item rows - one dictionary
// keyed by data-cms-list name has to hold both shapes; each fn below still
// declares its real parameter type for internal type-safety.
export const renderCard: Record<string, (i: any, idx?: number) => string> = {
  services(i: Item): string {
    const title = txt(i.data.title);
    const body = txt(i.data.body);
    const image = i.image || "/assets/img/post-1.webp";
    const href = i.data.readMoreHref || (i.slug ? `/services/${i.slug}` : "/services/sample");
    const readMoreLabel = txt(i.data.readMoreLabel ?? "Read More");

    return `<div class="col-lg-4 col-md-6">
            <div class="service-item wow fade-in-bottom" data-wow-delay="100ms">
              <div class="service-thumb">
                <img loading="lazy" decoding="async" src="${image}" alt="thumb" data-ci-img="services:${i.id}:image" />
              </div>
              <div class="service-content">
                <div class="service-icon">
                  ${iconMarkup(i.data.icon as string | undefined, `services:${i.id}:icon`)}
                </div>
                <h3><a href="${href}" data-ci="services:${i.id}:title">${title}</a></h3>
                <p data-ci="services:${i.id}:body">
                  ${body}
                </p>
                <a class="read-more" href="${href}">${readMoreLabel}</a>
              </div>
            </div>
          </div>`;
  },

  // Catalog card for /products: the product grid. Same underlying `services`
  // collection as the `services` entry above (injectLists strips the suffix),
  // but this variant carries the category eyebrow + a "Check details" CTA and
  // omits the icon - it is a product listing, not a service teaser.
  "services:catalog"(i: Item): string {
    return catalogItem(i, `<div class="col-lg-4 col-md-6">`, `</div>`);
  },
  // Carousel variant for the homepage product section. Same card, different
  // repeating wrapper: Swiper's JS selects `.swiper-slide` directly, so a
  // `.col-*` wrapper would leave it with no slides to drive.
  // Homepage carousel: photo + name + CTA only. The full description made the
  // slides tall and ragged (client, 17 Jul) - the detail page carries the copy.
  "services:carousel"(i: Item): string {
    return catalogItem(i, `<div class="swiper-slide">`, `</div>`, false);
  },

  // Inner card markup copied verbatim from project-item
  // (index.html .project-carousel + projects.html .projects-section .row).
  projects(i: Item): string {
    return projectItem(i, `<div class="col-md-4 col-sm-6">`, `</div>`);
  },
  "projects:carousel"(i: Item): string {
    return projectItem(i, `<div class="swiper-slide">`, `</div>`);
  },

  // team-item markup is IDENTICAL on index.html, about.html, and
  // company.html (.team-section > .row > .col-lg-3 > .team-item) - no
  // carousel variant needed.
  team_members(i: Item): string {
    const name = txt(i.data.name);
    const position = txt(i.data.position);
    const photo = i.image || "/assets/img/team-1.webp";
    const href = i.slug ? `/team/${i.slug}` : "/team/sample";
    const facebook = i.data.facebook || "#";
    const twitter = i.data.twitter || "#";
    const instagram = i.data.instagram || "#";
    const tiktok = i.data.tiktok || "#";

    return `<div class="col-lg-3 col-md-6">
            <div class="team-item wow fade-in-bottom" data-wow-delay="100ms">
              <div class="team-thumb">
                <img loading="lazy" decoding="async" src="${photo}" alt="thumb" data-ci-img="team_members:${i.id}:image" />
                <ul class="team-social">
                  <li>
                    <a href="${facebook}"><i class="fa-brands fa-facebook-f"></i></a>
                  </li>
                  <li>
                    <a href="${twitter}"><i class="fa-brands fa-x-twitter"></i></a>
                  </li>
                  <li>
                    <a href="${instagram}"><i class="fa-brands fa-instagram"></i></a>
                  </li>
                  <li>
                    <a href="${tiktok}"><i class="fa-brands fa-tiktok"></i></a>
                  </li>
                </ul>
              </div>
              <div class="team-content">
                <h4 class="position" data-ci="team_members:${i.id}:position">${position}</h4>
                <h3><a href="${href}" data-ci="team_members:${i.id}:name">${name}</a></h3>
              </div>
            </div>
          </div>`;
  },

  // Inner card markup copied verbatim from testimonial-item
  // (index.html .testimonial-carousel + testimonials.html .testimonial-section .row).
  testimonials(i: Item): string {
    return testimonialItem(i, `<div class="col-md-6">`, `</div>`);
  },
  "testimonials:carousel"(i: Item): string {
    return testimonialItem(i, `<div class="swiper-slide">`, `</div>`);
  },

  // sponsor markup copied verbatim from index.html .sponsor-carousel
  // (only lives inside a carousel - no plain-grid page uses it).
  "sponsors:carousel"(i: Item): string {
    const logo = i.image || "/assets/img/sponsor-01.webp";
    const href = i.data.href || "#";
    return `<div class="swiper-slide">
              <a href="${href}"><img loading="lazy" decoding="async" src="${logo}" alt="img" data-ci-img="sponsors:${i.id}:image" /></a>
            </div>`;
  },

  // faq-accordion markup copied verbatim from faq.html #faq-accordion
  // .accordion-item. Bootstrap collapse requires unique ids per item -
  // build them from the row's DB id (guaranteed unique) instead of the
  // theme's static headingOne/collapseOne strings. `.map(renderCard[name])`
  // (listinject.ts) calls this with (item, index), so `idx` arrives for
  // free - used only to keep the first item expanded by default like the
  // theme markup did, with no engine change needed.
  faq_items(i: Item, idx?: number): string {
    const question = txt(i.data.question);
    const answer = txt(i.data.answer);
    const headingId = `faq-heading-${i.id}`;
    const collapseId = `faq-collapse-${i.id}`;
    const isOpen = idx === 0;

    return `<div class="accordion-item">
              <h2 class="accordion-header" id="${headingId}">
                <button
                  class="accordion-button${isOpen ? "" : " collapsed"}"
                  type="button"
                  data-bs-toggle="collapse"
                  data-bs-target="#${collapseId}"
                  aria-expanded="${isOpen ? "true" : "false"}"
                  aria-controls="${collapseId}"
                  data-ci="faq_items:${i.id}:question"
                >
                  ${question}
                </button>
              </h2>
              <div
                id="${collapseId}"
                class="accordion-collapse collapse${isOpen ? " show" : ""}"
                aria-labelledby="${headingId}"
                data-bs-parent="#faq-accordion"
              >
                <div class="accordion-body">
                  <p data-ci="faq_items:${i.id}:answer">
                    ${answer}
                  </p>
                </div>
              </div>
            </div>`;
  },

  // branch-item markup copied verbatim from company.html .branch-wrapper
  // (only lives on company.html - no other page uses it).
  branches(i: Item): string {
    const raw = String(i.data.country ?? "");
    const country = txt(raw);
    const address = txt(i.data.address);
    // ponytail: theme shipped no flag files -> emoji flag from country name;
    // if an admin uploads a real flag image, that wins.
    const FLAG: Record<string, string> = {
      germany: "\u{1F1E9}\u{1F1EA}", france: "\u{1F1EB}\u{1F1F7}", australia: "\u{1F1E6}\u{1F1FA}",
      turkey: "\u{1F1F9}\u{1F1F7}", vietnam: "\u{1F1FB}\u{1F1F3}", india: "\u{1F1EE}\u{1F1F3}",
      usa: "\u{1F1FA}\u{1F1F8}", "united states": "\u{1F1FA}\u{1F1F8}", uk: "\u{1F1EC}\u{1F1E7}",
      "united kingdom": "\u{1F1EC}\u{1F1E7}", china: "\u{1F1E8}\u{1F1F3}", japan: "\u{1F1EF}\u{1F1F5}",
      canada: "\u{1F1E8}\u{1F1E6}", brazil: "\u{1F1E7}\u{1F1F7}", uae: "\u{1F1E6}\u{1F1EA}",
      singapore: "\u{1F1F8}\u{1F1EC}",
      // StackNord serves India only - branch cards are Indian cities, and each
      // should still get a flag without the admin having to upload one.
      ahmedabad: "\u{1F1EE}\u{1F1F3}", mumbai: "\u{1F1EE}\u{1F1F3}", delhi: "\u{1F1EE}\u{1F1F3}",
      "delhi ncr": "\u{1F1EE}\u{1F1F3}", bengaluru: "\u{1F1EE}\u{1F1F3}", bangalore: "\u{1F1EE}\u{1F1F3}",
      kolkata: "\u{1F1EE}\u{1F1F3}", chennai: "\u{1F1EE}\u{1F1F3}", hyderabad: "\u{1F1EE}\u{1F1F3}",
      pune: "\u{1F1EE}\u{1F1F3}", surat: "\u{1F1EE}\u{1F1F3}", jaipur: "\u{1F1EE}\u{1F1F3}",
      rajkot: "\u{1F1EE}\u{1F1F3}", vadodara: "\u{1F1EE}\u{1F1F3}", jamnagar: "\u{1F1EE}\u{1F1F3}",
    };
    const flagHtml = i.image
      ? `<img loading="lazy" decoding="async" src="${i.image}" alt="flag" data-ci-img="branches:${i.id}:image" />`
      : `<span class="branch-flag" style="font-size:32px;line-height:1" data-ci-img="branches:${i.id}:image">${FLAG[raw.toLowerCase().trim()] || "\u{1F30D}"}</span>`;
    return `<li class="wow fade-in-bottom" data-wow-delay="100ms">
              <a href="/contact" class="branch-item">
                ${flagHtml}
                <h3 data-ci="branches:${i.id}:country">${country}</h3>
                <p data-ci="branches:${i.id}:address">${address}</p>
              </a>
            </li>`;
  },

  // company.html's services section uses .service-card markup, distinct
  // from the .service-item markup index/about use (T1) - same `services`
  // collection (":card" suffix stripped for the DB lookup in listinject.ts),
  // rendered in company's own card style: no icon-box wrapper, no
  // read-more link (matches company.html verbatim).
  "services:card"(i: Item): string {
    const title = txt(i.data.title);
    const body = txt(i.data.body);
    const image = i.image || "/assets/img/post-1.webp";
    const href = i.data.readMoreHref || (i.slug ? `/services/${i.slug}` : "/services/sample");

    return `<div class="col-lg-4 col-md-6">
            <div class="service-card wow fade-in-bottom" data-wow-delay="100ms">
              <div class="service-thumb">
                <img loading="lazy" decoding="async" src="${image}" alt="thumb" data-ci-img="services:${i.id}:image" />
              </div>
              <div class="service-content">
                ${iconMarkup(i.data.icon as string | undefined, `services:${i.id}:icon`)}
                <h3><a href="${href}" data-ci="services:${i.id}:title">${title}</a></h3>
                <p data-ci="services:${i.id}:body">
                  ${body}
                </p>
              </div>
            </div>
          </div>`;
  },

  // blog cards read blog_posts (own table via loadBlogPosts, see
  // listinject.ts), not collection_items - BlogPost fields are flat
  // columns, not a `.data` JSON blob like Item.
  //
  // Inner card markup copied verbatim from post-card
  // (blog-grid.html .grid-post + index.html .blog-section home teaser).
  // The two pages' wrappers/card classes differ (blog-grid has no `.wow`
  // reveal, index does) so this gets a second registry entry "blog:card"
  // (listinject.ts strips the ":card" suffix -> same loadBlogPosts read).
  blog(i: BlogPost): string {
    return blogItem(i, `<div class="col-md-6 padding-15">`, `</div>`, "post-card");
  },
  "blog:card"(i: BlogPost): string {
    return blogItem(i, `<div class="col-lg-4 col-md-6">`, `</div>`, "post-card wow fade-in-bottom");
  },

  // Homepage "Follow Us" social feed. Admin pastes an Instagram/Facebook post
  // URL (admin > Collections > social_posts); each renders as the official
  // embed. URL is ALLOWLIST-validated (https + a real IG/FB post path) before
  // it reaches markup - a bad/hostile stored value renders NOTHING, never a
  // live attribute. IG uses the blockquote + instagram.com/embed.js pattern;
  // FB uses the plugins/post.php iframe (no SDK, no app id needed).
  social_posts(i: Item): string {
    const inner = socialEmbedHtml(i.data.url);
    return inner ? `<div class="col-lg-4 col-md-6"><div class="social-post-item">${inner}</div></div>` : "";
  },
  // Swiper-carousel variant: same embed, swiper-slide wrapper (used when the
  // homepage section becomes a slider - all posts render, swiper paginates).
  "social_posts:carousel"(i: Item): string {
    const inner = socialEmbedHtml(i.data.url);
    return inner ? `<div class="swiper-slide"><div class="social-post-item">${inner}</div></div>` : "";
  },
};

/** The embed markup for one validated post URL ("" = don't render). */
export function socialEmbedHtml(v: unknown): string {
  const url = socialPostUrl(v);
  if (!url) return "";
  if (url.host.endsWith("instagram.com")) {
    return `<blockquote class="instagram-media" data-instgrm-permalink="${url.href}" data-instgrm-version="14" style="width:100%;min-width:0"></blockquote>`;
  }
  return `<iframe src="https://www.facebook.com/plugins/post.php?href=${encodeURIComponent(url.href)}&show_text=true&width=500" style="border:none;overflow:hidden;width:100%;height:570px" scrolling="no" frameborder="0" allowfullscreen="true" allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share" loading="lazy"></iframe>`;
}

/** Allowlist-parse a stored social-post URL. null = don't render. */
export function socialPostUrl(v: unknown): URL | null {
  if (typeof v !== "string") return null;
  let u: URL;
  try {
    u = new URL(v.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.toLowerCase();
  if (host === "www.instagram.com" || host === "instagram.com") {
    // real post/reel permalinks only
    return /^\/(p|reel|tv)\/[A-Za-z0-9_-]+\/?/.test(u.pathname) ? u : null;
  }
  if (host === "www.facebook.com" || host === "facebook.com" || host === "m.facebook.com") {
    // "share" short-links (facebook.com/share/p/xxx) do NOT work in the post
    // plugin - Meta shows "no longer available". Only real post URLs embed.
    if (u.pathname.startsWith("/share")) return null;
    return u.pathname.length > 1 ? u : null;
  }
  return null;
}

// Product catalog card. Shared by the /products grid and the homepage carousel:
// identical inner markup, only the repeating wrapper differs (a Bootstrap
// column vs a Swiper slide), so it follows the same wrapOpen/wrapClose shape
// projectItem/testimonialItem already use.
function catalogItem(i: Item, wrapOpen: string, wrapClose: string, showBody = true): string {
  const title = txt(i.data.title);
  const category = txt(i.data.category ?? "Products");
  const body = txt(i.data.body);
  const image = esc(i.image || "/assets/img/post-1.webp");
  const href = esc(i.slug ? `/services/${i.slug}` : "/services/sample");

  return `${wrapOpen}
            <div class="service-item product-card wow fade-in-bottom" data-wow-delay="100ms">
              <div class="service-thumb">
                <a href="${href}"><img loading="lazy" decoding="async" src="${image}" alt="${title}" data-ci-img="services:${i.id}:image" /></a>
              </div>
              <div class="service-content">
                <span class="category" data-ci="services:${i.id}:category">${category}</span>
                <h3><a href="${href}" data-ci="services:${i.id}:title">${title}</a></h3>
                ${showBody ? `<p data-ci="services:${i.id}:body">${body}</p>` : ""}
                <a class="read-more" href="${href}">Check details</a>
              </div>
            </div>
          ${wrapClose}`;
}

function projectItem(i: Item, wrapOpen: string, wrapClose: string): string {
  const category = txt(i.data.category);
  const categoryHref = i.data.categoryHref || "/projects";
  const title = txt(i.data.title);
  const image = i.image || "/assets/img/post-1.webp";
  const href = i.slug ? `/projects/${i.slug}` : "/projects/sample";

  return `${wrapOpen}
            <div class="project-item wow fade-in-bottom" data-wow-delay="100ms">
              <div class="project-thumb project-view">
                <a class="venobox" href="${image}" data-gall="projects"
                  ><img loading="lazy" decoding="async" src="${image}" alt="img" data-ci-img="projects:${i.id}:image"
                /></a>
              </div>
              <div class="project-content">
                <a href="${categoryHref}" class="category" data-ci="projects:${i.id}:category">${category}</a>
                <h3><a href="${href}" data-ci="projects:${i.id}:title">${title}</a></h3>
              </div>
            </div>
          ${wrapClose}`;
}

function testimonialItem(i: Item, wrapOpen: string, wrapClose: string): string {
  const name = txt(i.data.name);
  const role = txt(i.data.role);
  const quote = txt(i.data.quote);
  const photo = i.image || "/assets/img/team-1.webp";
  const rating = Math.max(0, Math.min(5, Math.round(Number(i.data.rating) || 0)));
  const stars = `<li><i class="fa-sharp fa-solid fa-star"></i></li>`.repeat(rating);

  return `${wrapOpen}
            <div class="testimonial-item">
              <div class="testi-thumb">
                <img loading="lazy" decoding="async" src="${photo}" alt="thumb" data-ci-img="testimonials:${i.id}:image" />
              </div>
              <div class="testi-content">
                <div class="client-info">
                  <h3><span data-ci="testimonials:${i.id}:name">${name}</span> <span data-ci="testimonials:${i.id}:role">${role}</span></h3>
                </div>
                <p data-ci="testimonials:${i.id}:quote">${quote}</p>
                <ul class="rattings">
                  ${stars}
                </ul>
                <div class="quote-icon">
                  <i class="fa-sharp fa-solid fa-quote-right"></i>
                </div>
              </div>
            </div>
          ${wrapClose}`;
}

function blogItem(i: BlogPost, wrapOpen: string, wrapClose: string, cardClass: string): string {
  const title = txt(i.title);
  const excerpt = txt(i.excerpt);
  const author = txt(i.author);
  const category = txt(i.category);
  const dateLabel = txt(i.date_label);
  const image = i.image || "/assets/img/post-1.webp";
  const href = i.slug ? `/blog/${i.slug}` : "/blog/sample";
  // Only the index teaser variant carries the `wow` reveal class - only it
  // gets the matching data-wow-delay attribute (blog-grid.html's post-card
  // has neither, per theme markup).
  const wowAttr = cardClass.includes("wow") ? ` data-wow-delay="100ms"` : "";

  return `${wrapOpen}
            <div class="${cardClass}"${wowAttr}>
              <div class="post-thumb">
                <img loading="lazy" decoding="async" src="${image}" alt="post" data-ci-img="blog_posts:${i.id}:image" />
              </div>
              <div class="post-content-wrap">
                <a href="${href}" class="post-date"><time>${dateLabel}</time></a>
                <ul class="post-meta">
                  <li>
                    <i class="fa-regular fa-user"></i><a href="#">${author}</a>
                  </li>
                  <li>
                    <i class="fa-sharp fa-regular fa-bookmark"></i><a href="#">${category}</a>
                  </li>
                </ul>
                <div class="post-content">
                  <h3>
                    <a href="${href}" class="hover" data-ci="blog_posts:${i.id}:title">${title}</a>
                  </h3>
                  <p data-ci="blog_posts:${i.id}:excerpt">
                    ${excerpt}
                  </p>
                  <a href="${href}" class="read-more">Read More</a>
                </div>
              </div>
            </div>
          ${wrapClose}`;
}

// ---------------------------------------------------------------------------
// Instagram auto-feed card.
//
// Rendered from OUR mirrored copy (see lib/instagram.ts), not from Instagram's
// embed script. That is deliberate: the old manual flow injected
// instagram.com/embed.js plus one <blockquote> per post, which is a
// render-blocking third-party script and an iframe per card. These are plain
// <img loading="lazy" decoding="async"> + text in the theme's own styling, so the section is faster AND
// actually looks like the rest of the site.
//
// Caption is PLAIN TEXT through esc() - the same rule every other card field
// follows. Instagram captions are user-authored strings; they must never reach
// the page as markup.
// ---------------------------------------------------------------------------

/**
 * Captions run long; cards want a teaser. Cuts on a word boundary.
 *
 * Slices by CODE POINT (Array.from), not by .slice(): Instagram captions are
 * emoji-heavy, and a UTF-16 slice can land between a surrogate pair, leaving a
 * lone surrogate that renders as a replacement character in both the card and
 * the img alt text.
 */
export function captionPreview(caption: string | null, max = 120): string {
  const clean = (caption ?? "").replace(/\s+/g, " ").trim();
  const chars = Array.from(clean);
  if (chars.length <= max) return clean;
  const cut = chars.slice(0, max).join("");
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

/** "4 Aug 2026" - matches the blog cards' date style. */
function igDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/**
 * esc() stops an attribute break-out but NOT a dangerous scheme - an href of
 * "javascript:..." survives escaping and fires on click. The value comes from
 * Meta's API so this is belt-and-braces, but a permalink is always https by
 * definition, so anything else is a bug or an attack and links nowhere.
 */
export function safePermalink(v: string): string {
  return /^https:\/\//i.test(v.trim()) ? v.trim() : "#";
}

export function instagramCard(p: IgPost, wrapOpen: string, wrapClose: string): string {
  const img = postImageUrl(p);
  // No usable image at all (mirror not done AND the CDN link is gone) - skip
  // the card rather than render a broken image box.
  if (!img) return "";
  const caption = captionPreview(p.caption);
  const isVideo = p.media_type === "VIDEO";
  return `${wrapOpen}
            <a class="ig-post" href="${esc(safePermalink(p.permalink))}" target="_blank" rel="noopener noreferrer">
              <div class="ig-post-media">
                <img src="${esc(img)}" alt="${caption ? esc(caption) : "Instagram post"}" loading="lazy" />
                ${isVideo ? `<span class="ig-post-play" aria-hidden="true"><i class="fa-solid fa-play"></i></span>` : ""}
                <span class="ig-post-badge" aria-hidden="true"><i class="fa-brands fa-instagram"></i></span>
              </div>
              <div class="ig-post-body">
                ${caption ? `<p class="ig-post-caption">${esc(caption)}</p>` : ""}
                <time class="ig-post-date" datetime="${esc(p.timestamp)}">${esc(igDate(p.timestamp))}</time>
              </div>
            </a>
          ${wrapClose}`;
}
