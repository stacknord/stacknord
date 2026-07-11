import { SELF, env } from "cloudflare:test";
import { describe, it, expect, beforeEach } from "vitest";

// ponytail: wrangler auto-loads the repo's real .env (has a live
// RESEND_API_KEY for dev use) into every test run - force it unset here so
// sendMail() deterministically short-circuits false (no real network call /
// no real email sent to the lead inbox on every `npm test`), matching the
// "no key in test env" behavior these tests assert.
(env as any).RESEND_API_KEY = undefined;

async function post(path: string, body: Record<string, unknown>) {
  return SELF.fetch(`https://x.com${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(async () => {
  (env as any).RESEND_API_KEY = undefined;
  await env.DB.prepare("DELETE FROM submissions").run();
  await env.DB.prepare("DELETE FROM subscribers").run();
  await env.DB.prepare("DELETE FROM blog_comments").run();
});

describe("POST /api/contact", () => {
  it("valid submission -> 200 {ok:true} + row persisted, email best-effort (no key in test env)", async () => {
    const res = await post("/api/contact", {
      name: "Jane Doe",
      email: "jane@example.com",
      phone: "555-1111",
      message: "Interested in your services.",
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    const row = await env.DB.prepare("SELECT * FROM submissions WHERE form_type='contact'").first();
    expect(row).toBeTruthy();
    expect(row!.name).toBe("Jane Doe");
    expect(row!.email).toBe("jane@example.com");
    expect(row!.message).toBe("Interested in your services.");
    expect(row!.status).toBe("new");
  });

  it("bad email -> 400 {ok:false}", async () => {
    const res = await post("/api/contact", { name: "Jane", email: "not-an-email", message: "hi" });
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).ok).toBe(false);

    const row = await env.DB.prepare("SELECT * FROM submissions").first();
    expect(row).toBeFalsy();
  });

  it("missing name/message -> 400", async () => {
    const res = await post("/api/contact", { email: "jane@example.com" });
    expect(res.status).toBe(400);
  });

  it("accepts firstname+lastname in place of name", async () => {
    const res = await post("/api/contact", {
      firstname: "Jane",
      lastname: "Doe",
      email: "jane@example.com",
      message: "hi",
    });
    expect(res.status).toBe(200);
    const row = await env.DB.prepare("SELECT * FROM submissions").first();
    expect(row!.name).toBe("Jane Doe");
  });
});

describe("POST /api/quote", () => {
  it("valid submission -> 200 + row with form_type='quote'", async () => {
    const res = await post("/api/quote", {
      yourname: "John Smith",
      email: "john@example.com",
      phone: "555-2222",
      departure: "Mumbai",
      destination: "Delhi",
      weight: "500kg",
      freight_type: "Air Freight",
      message: "Need a quote asap.",
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    const row = await env.DB.prepare("SELECT * FROM submissions WHERE form_type='quote'").first();
    expect(row).toBeTruthy();
    expect(row!.name).toBe("John Smith");
    expect(row!.departure).toBe("Mumbai");
    expect(row!.destination).toBe("Delhi");
    expect(row!.freight_type).toBe("Air Freight");
  });

  it("accepts the theme's 'depature' typo field and 'freight-type' dash key", async () => {
    const res = await post("/api/quote", {
      name: "Ana",
      email: "ana@example.com",
      depature: "Pune",
      destination: "Goa",
      "freight-type": "Sea Freight",
    });
    expect(res.status).toBe(200);
    const row = await env.DB.prepare("SELECT * FROM submissions WHERE form_type='quote'").first();
    expect(row!.departure).toBe("Pune");
    expect(row!.freight_type).toBe("Sea Freight");
  });

  it("bad email -> 400", async () => {
    const res = await post("/api/quote", { yourname: "John", email: "nope" });
    expect(res.status).toBe(400);
  });
});

describe("POST /api/subscribe", () => {
  it("valid email -> 200 ok", async () => {
    const res = await post("/api/subscribe", { email: "sub@example.com" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("duplicate email posted twice -> both ok:true, only 1 row (UNIQUE + OR IGNORE)", async () => {
    const first = await post("/api/subscribe", { email: "dup@example.com" });
    const second = await post("/api/subscribe", { email: "dup@example.com" });
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(((await first.json()) as any).ok).toBe(true);
    expect(((await second.json()) as any).ok).toBe(true);

    const { results } = await env.DB.prepare("SELECT * FROM subscribers WHERE email='dup@example.com'").all();
    expect(results.length).toBe(1);
  });

  it("bad email -> 400", async () => {
    const res = await post("/api/subscribe", { email: "nope" });
    expect(res.status).toBe(400);
  });
});

describe("POST /api/comments", () => {
  it("valid comment -> 200 {ok:true,pending:true} + row with status='pending'", async () => {
    await env.DB.prepare(
      `INSERT INTO blog_posts (slug,title,status,published_at) VALUES ('freight-trends','Freight Trends','published',1000)`,
    ).run();
    const post_row = await env.DB.prepare("SELECT id FROM blog_posts WHERE slug='freight-trends'").first();

    const res = await post("/api/comments", {
      post_id: post_row!.id,
      name: "Reader One",
      email: "reader@example.com",
      comment: "Great article!",
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, pending: true });

    const row = await env.DB.prepare("SELECT * FROM blog_comments WHERE email='reader@example.com'").first();
    expect(row).toBeTruthy();
    expect(row!.status).toBe("pending");
    expect(row!.comment).toBe("Great article!");
  });

  it("missing comment/email/post_id -> 400", async () => {
    const res = await post("/api/comments", { name: "No Body" });
    expect(res.status).toBe(400);
  });
});
