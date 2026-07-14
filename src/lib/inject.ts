export type CmsValue = { value: string; type: string };

class TextHandler {
  constructor(private content: Map<string, CmsValue>) {}
  element(el: Element) {
    const key = el.getAttribute("data-cms");
    if (!key) return;
    const v = this.content.get(key);
    if (!v || v.value === "") return; // fallback: leave theme content
    el.setInnerContent(v.value, { html: v.type === "richtext" });
  }
}

class ImgHandler {
  constructor(private content: Map<string, CmsValue>) {}
  element(el: Element) {
    const key = el.getAttribute("data-cms-img");
    if (!key) return;
    const v = this.content.get(key);
    if (!v || v.value === "") return;
    el.setAttribute("src", v.value);
  }
}

class BgHandler {
  constructor(private content: Map<string, CmsValue>) {}
  element(el: Element) {
    const key = el.getAttribute("data-cms-bg");
    if (!key) return;
    const v = this.content.get(key);
    if (!v || v.value === "") return;
    const existing = el.getAttribute("style") ?? "";
    const sep = existing && !existing.trim().endsWith(";") ? "; " : existing ? " " : "";
    el.setAttribute("style", `${existing}${sep}background-image: url(${v.value});`);
  }
}

class AttrHandler {
  constructor(private content: Map<string, CmsValue>) {}
  element(el: Element) {
    const spec = el.getAttribute("data-cms-attr");
    if (!spec) return;
    const [key, attr] = spec.split(":");
    if (!key || !attr) return;
    const v = this.content.get(key);
    if (!v || v.value === "") return;
    el.setAttribute(attr, v.value);
  }
}

// An icon value is EITHER a font-icon class or an uploaded image URL (custom
// icon from the inline picker). A URL renders as a background-image on the same
// <i class="cms-custom-icon"> (public CSS in main.css sizes/resets it into the
// theme icon slot - no element swap); a class just replaces the glyph class.
// The background-image APPENDS to any existing style so it composes with
// HideHandler's `visibility:hidden` (HideHandler runs first on the shared
// selector). cssUrl() percent-encodes anything that could break out of the
// url('...') token or the style attr (mirrors cards.ts cssUrl).
function iconValueIsImage(v: string): boolean {
  return /^(https?:\/\/|\/|data:)/.test(v.trim());
}
function cssUrl(v: string): string {
  return v.replace(/['"()\\<>\s]/g, encodeURIComponent);
}

class IconHandler {
  constructor(private content: Map<string, CmsValue>) {}
  element(el: Element) {
    const key = el.getAttribute("data-cms-icon");
    if (!key) return;
    const v = this.content.get(key);
    if (!v || v.value === "") return; // fallback: leave theme's icon class
    const val = v.value.trim();
    if (iconValueIsImage(val)) {
      el.setAttribute("class", "cms-custom-icon");
      const existing = el.getAttribute("style") ?? "";
      const sep = existing && !existing.trim().endsWith(";") ? "; " : existing ? " " : "";
      el.setAttribute("style", `${existing}${sep}background-image:url('${cssUrl(val)}')`);
    } else {
      el.setAttribute("class", val);
    }
  }
}

// Reads whichever data-cms* key an element carries, so HideHandler can look
// up `hide.<key>` for any editable element type in one place.
function elementKey(el: Element): string | null {
  return (
    el.getAttribute("data-cms") ||
    el.getAttribute("data-cms-img") ||
    el.getAttribute("data-cms-bg") ||
    el.getAttribute("data-cms-icon") ||
    null
  );
}

class HideHandler {
  constructor(private content: Map<string, CmsValue>) {}
  element(el: Element) {
    const key = elementKey(el);
    if (!key) return;
    const hidden = this.content.get(`hide.${key}`);
    if (!hidden || hidden.value !== "1") return;
    el.setAttribute("data-cms-hidden", "1");
    const existing = el.getAttribute("style") ?? "";
    const sep = existing && !existing.trim().endsWith(";") ? "; " : existing ? " " : "";
    // visibility (not display): the element keeps its layout space, so hiding
    // one image/text never reflows or collapses the section around it
    // (display:none made neighbors shift, e.g. imgs overlapping text on mobile).
    el.setAttribute("style", `${existing}${sep}visibility: hidden !important;`);
  }
}

export function injectContent(res: Response, content: Map<string, CmsValue>): Response {
  return new HTMLRewriter()
    .on("[data-cms], [data-cms-img], [data-cms-bg], [data-cms-icon]", new HideHandler(content))
    .on("[data-cms]", new TextHandler(content))
    .on("[data-cms-img]", new ImgHandler(content))
    .on("[data-cms-bg]", new BgHandler(content))
    .on("[data-cms-attr]", new AttrHandler(content))
    .on("[data-cms-icon]", new IconHandler(content))
    .transform(res);
}
