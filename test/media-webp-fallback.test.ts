// Guards the .jpg -> .webp rescue in /media/*.
//
// Every raster under public/ was re-encoded to WebP and renamed, but D1
// content rows still hold the original .jpg/.png URLs and that database sits
// in the client's Cloudflare account, which this repo cannot write to. So the
// route has to absorb the mismatch: without it, every image the client set
// through the admin panel 404s the moment the conversion ships.
import { Hono } from "hono";
import { env, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { describe, it, expect, beforeEach } from "vitest";
import type { Env } from "../src/env";
import { registerMedia } from "../src/routes/media";

async function get(url: string) {
  const ctx = createExecutionContext();
  const res = await buildApp().request(url, {}, bindings, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

function buildApp() {
  const app = new Hono<{ Bindings: Env }>();
  registerMedia(app);
  return app;
}

// The real ASSETS binding is not present in the test env, so stand in a
// Fetcher that knows about one converted theme image.
const STATIC = new Map([["/assets/img/team-1.webp", "static-webp-bytes"]]);
const bindings = {
  ...env,
  ASSETS: {
    fetch: async (req: Request) => {
      const body = STATIC.get(new URL(req.url).pathname);
      return body
        ? new Response(body, { status: 200, headers: { "content-type": "image/webp" } })
        : new Response("nope", { status: 404 });
    },
  },
} as unknown as Env;

describe("media .webp fallback", () => {
  beforeEach(async () => {
    for (const k of ["photo.webp", "photo.jpg", "exact.jpg", "exact.webp"]) {
      await env.MEDIA!.delete(k);
    }
  });

  it("serves the .webp object when an old .jpg key is requested", async () => {
    await env.MEDIA!.put("photo.webp", "webp-bytes", {
      httpMetadata: { contentType: "image/webp" },
    });
    const res = await get("https://x.com/media/photo.jpg");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("webp-bytes");
  });

  it("prefers an exact key match over the fallback", async () => {
    await env.MEDIA!.put("exact.jpg", "original-jpg", {
      httpMetadata: { contentType: "image/jpeg" },
    });
    await env.MEDIA!.put("exact.webp", "webp-bytes", {
      httpMetadata: { contentType: "image/webp" },
    });
    const res = await get("https://x.com/media/exact.jpg");
    expect(await res.text()).toBe("original-jpg");
  });

  it("falls back to static assets when R2 has neither", async () => {
    const res = await get("https://x.com/assets/img/team-1.jpg");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("static-webp-bytes");
  });

  it("still 404s when no .webp exists anywhere", async () => {
    const res = await get("https://x.com/media/missing.jpg");
    expect(res.status).toBe(404);
  });
});
