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

export function injectContent(res: Response, content: Map<string, CmsValue>): Response {
  return new HTMLRewriter()
    .on("[data-cms]", new TextHandler(content))
    .on("[data-cms-img]", new ImgHandler(content))
    .on("[data-cms-bg]", new BgHandler(content))
    .on("[data-cms-attr]", new AttrHandler(content))
    .transform(res);
}
