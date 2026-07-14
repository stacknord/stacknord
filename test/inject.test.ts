import { describe, it, expect } from "vitest";
import { injectContent as inject } from "../src/lib/inject";

function res(html: string) {
  return new Response(html, { headers: { "content-type": "text/html" } });
}
const map = (o: Record<string, { value: string; type?: string }>) =>
  new Map(Object.entries(o).map(([k, v]) => [k, { value: v.value, type: v.type ?? "text" }]));

describe("injectContent", () => {
  it("replaces inner text of a data-cms element", async () => {
    const out = await inject(res(`<h1 data-cms="home.hero.title">OLD</h1>`), map({ "home.hero.title": { value: "NEW" } })).text();
    expect(out).toContain(">NEW<");
    expect(out).not.toContain("OLD");
  });

  it("falls back to theme content when key missing", async () => {
    const out = await inject(res(`<h1 data-cms="home.hero.title">OLD</h1>`), map({})).text();
    expect(out).toContain(">OLD<");
  });

  it("falls back when value is empty string", async () => {
    const out = await inject(res(`<h1 data-cms="x">OLD</h1>`), map({ x: { value: "" } })).text();
    expect(out).toContain(">OLD<");
  });

  it("replaces img src via data-cms-img", async () => {
    const out = await inject(res(`<img data-cms-img="home.hero.img" src="/assets/img/old.jpg">`), map({ "home.hero.img": { value: "/img/new.jpg" } })).text();
    expect(out).toContain('src="/img/new.jpg"');
  });

  it("img: leaves original src when key is missing", async () => {
    const out = await inject(res(`<img data-cms-img="home.hero.img" src="/assets/img/old.jpg">`), map({})).text();
    expect(out).toContain('src="/assets/img/old.jpg"');
  });

  it("img: leaves original src when value is empty string", async () => {
    const out = await inject(res(`<img data-cms-img="home.hero.img" src="/assets/img/old.jpg">`), map({ "home.hero.img": { value: "" } })).text();
    expect(out).toContain('src="/assets/img/old.jpg"');
  });

  it("sets background-image via data-cms-bg", async () => {
    const out = await inject(res(`<div data-cms-bg="home.bg" style="color:red"></div>`), map({ "home.bg": { value: "/img/hero.jpg" } })).text();
    expect(out).toMatch(/background-image:\s*url\(\/img\/hero\.jpg\)/);
    expect(out).toContain("color:red");
  });

  it("bg: leaves style unchanged when key is missing", async () => {
    const out = await inject(res(`<div data-cms-bg="home.bg" style="color:red"></div>`), map({})).text();
    expect(out).toContain('style="color:red"');
    expect(out).not.toContain("background-image");
  });

  it("bg: leaves style unchanged when value is empty string", async () => {
    const out = await inject(res(`<div data-cms-bg="home.bg" style="color:red"></div>`), map({ "home.bg": { value: "" } })).text();
    expect(out).toContain('style="color:red"');
    expect(out).not.toContain("background-image");
  });

  it("sets an attribute via data-cms-attr key:attr", async () => {
    const out = await inject(res(`<a data-cms-attr="home.cta.href:href" href="#">Go</a>`), map({ "home.cta.href": { value: "/contact" } })).text();
    expect(out).toContain('href="/contact"');
  });

  it("attr: leaves original attribute value when key is missing", async () => {
    const out = await inject(res(`<a data-cms-attr="home.cta.href:href" href="/original">Go</a>`), map({})).text();
    expect(out).toContain('href="/original"');
  });

  it("attr: leaves original attribute value when value is empty string", async () => {
    const out = await inject(res(`<a data-cms-attr="home.cta.href:href" href="/original">Go</a>`), map({ "home.cta.href": { value: "" } })).text();
    expect(out).toContain('href="/original"');
  });

  it("injects raw HTML when type is richtext", async () => {
    const out = await inject(res(`<div data-cms="post.body">old</div>`), map({ "post.body": { value: "<p>hi</p>", type: "richtext" } })).text();
    expect(out).toContain("<p>hi</p>");
  });

  it("icon: replaces the glyph class via data-cms-icon", async () => {
    const out = await inject(res(`<i class="logis logis-truck-2" data-cms-icon="s.icon"></i>`), map({ "s.icon": { value: "logis logis-airplane-flying" } })).text();
    expect(out).toContain('class="logis logis-airplane-flying"');
    expect(out).not.toContain("logis-truck-2");
  });

  it("icon: renders an uploaded image URL as a background-image on the same <i>", async () => {
    const out = await inject(res(`<i class="logis logis-truck-2" data-cms-icon="s.icon"></i>`), map({ "s.icon": { value: "/media/custom.png" } })).text();
    expect(out).toContain('class="cms-custom-icon"');
    expect(out).toMatch(/background-image:url\('\/media\/custom\.png'\)/);
    expect(out).not.toContain("logis-truck-2");
  });

  it("icon: leaves the theme's class when value is empty", async () => {
    const out = await inject(res(`<i class="logis logis-truck-2" data-cms-icon="s.icon"></i>`), map({ "s.icon": { value: "" } })).text();
    expect(out).toContain('class="logis logis-truck-2"');
  });

  it("icon: a hidden custom-image icon keeps visibility:hidden (hide composes with bg)", async () => {
    const out = await inject(
      res(`<i class="logis logis-truck-2" data-cms-icon="s.icon"></i>`),
      map({ "s.icon": { value: "/media/custom.png" }, "hide.s.icon": { value: "1" } }),
    ).text();
    expect(out).toContain("visibility: hidden");
    expect(out).toMatch(/background-image:url\('\/media\/custom\.png'\)/);
  });
});
