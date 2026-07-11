import type { Item } from "./collections";
import { esc } from "./collections";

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
export const renderCard: Record<string, (i: Item) => string> = {
  services(i: Item): string {
    const title = esc(i.data.title ?? "");
    const body = esc(i.data.body ?? "");
    const image = i.image || "/assets/img/post-1.jpg";
    const icon = i.data.icon || "logis logis-truck-2";
    const href = i.data.readMoreHref || (i.slug ? `/services/${i.slug}` : "/services/sample");
    const readMoreLabel = esc(i.data.readMoreLabel ?? "Read More");

    return `<div class="col-lg-4 col-md-6">
            <div class="service-item wow fade-in-bottom" data-wow-delay="100ms">
              <div class="service-thumb">
                <img src="${image}" alt="thumb" />
              </div>
              <div class="service-content">
                <div class="service-icon">
                  <i class="${icon}"></i>
                </div>
                <h3><a href="${href}">${title}</a></h3>
                <p>
                  ${body}
                </p>
                <a class="read-more" href="${href}">${readMoreLabel}</a>
              </div>
            </div>
          </div>`;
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
    const name = esc(i.data.name ?? "");
    const position = esc(i.data.position ?? "");
    const photo = i.image || "/assets/img/team-1.jpg";
    const href = i.slug ? `/team/${i.slug}` : "/team/sample";
    const facebook = i.data.facebook || "#";
    const twitter = i.data.twitter || "#";
    const instagram = i.data.instagram || "#";
    const tiktok = i.data.tiktok || "#";

    return `<div class="col-lg-3 col-md-6">
            <div class="team-item wow fade-in-bottom" data-wow-delay="100ms">
              <div class="team-thumb">
                <img src="${photo}" alt="thumb" />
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
                <h4 class="position">${position}</h4>
                <h3><a href="${href}">${name}</a></h3>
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
    const logo = i.image || "/assets/img/sponsor-01.png";
    const href = i.data.href || "#";
    return `<div class="swiper-slide">
              <a href="${href}"><img src="${logo}" alt="img" /></a>
            </div>`;
  },
};

function projectItem(i: Item, wrapOpen: string, wrapClose: string): string {
  const category = esc(i.data.category ?? "");
  const categoryHref = i.data.categoryHref || "/projects";
  const title = esc(i.data.title ?? "");
  const image = i.image || "/assets/img/post-1.jpg";
  const href = i.slug ? `/projects/${i.slug}` : "/projects/sample";

  return `${wrapOpen}
            <div class="project-item wow fade-in-bottom" data-wow-delay="100ms">
              <div class="project-thumb project-view">
                <a class="venobox" href="${image}" data-gall="projects"
                  ><img src="${image}" alt="img"
                /></a>
              </div>
              <div class="project-content">
                <a href="${categoryHref}" class="category">${category}</a>
                <h3><a href="${href}">${title}</a></h3>
              </div>
            </div>
          ${wrapClose}`;
}

function testimonialItem(i: Item, wrapOpen: string, wrapClose: string): string {
  const name = esc(i.data.name ?? "");
  const role = esc(i.data.role ?? "");
  const quote = esc(i.data.quote ?? "");
  const photo = i.image || "/assets/img/team-1.jpg";
  const rating = Math.max(0, Math.min(5, Math.round(Number(i.data.rating) || 0)));
  const stars = `<li><i class="fa-sharp fa-solid fa-star"></i></li>`.repeat(rating);

  return `${wrapOpen}
            <div class="testimonial-item">
              <div class="testi-thumb">
                <img src="${photo}" alt="thumb" />
              </div>
              <div class="testi-content">
                <div class="client-info">
                  <h3>${name} <span>${role}</span></h3>
                </div>
                <p>${quote}</p>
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
