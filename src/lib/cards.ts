import type { Item } from "./collections";
import { esc } from "./collections";

// Card markup copied verbatim from the theme's service-item card
// (src/templates/index.html, .service-section > .row > .col-lg-4),
// with DB fields substituted in. Keeps exact classes so theme CSS/JS
// (WOW.js reveal, icon fonts, grid columns) keeps working unchanged.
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
};
