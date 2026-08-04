// Admin: Instagram auto-feed - connect the account, watch sync health, hide
// individual posts, force a sync.
//
// PONYTAIL: rides the existing `/admin/*` guard from registerAdmin(app), same
// as every other admin route file - no auth logic of its own.
//
// SECURITY: captions come from Instagram and are attacker-influencable in the
// same sense the leads inbox is (anyone the client reposts, any commenter
// whose text is quoted). Every value rendered here goes through esc().
// The access token is a live credential: it is NEVER echoed back into the
// page, not even masked into a value="" - the form field is always blank and
// the UI reports only whether a token exists and when it expires.
import type { Hono } from "hono";
import type { Env } from "../env";
import { esc } from "../lib/collections";
import { adminLayout, icon } from "../lib/admin-ui";
import {
  MANUAL_SYNC_COOLDOWN_MS,
  clearAuth,
  fetchProfile,
  getAuth,
  loadAllPosts,
  postImageUrl,
  saveToken,
  syncNow,
  _resetInstagramCache,
} from "../lib/instagram";
import { captionPreview } from "../lib/cards";

/** Dashboard-issued long-lived tokens are 60 days per Meta's docs. */
const DASHBOARD_TOKEN_TTL_SECONDS = 60 * 86_400;

function fmt(iso: string | null): string {
  if (!iso) return "never";
  const d = new Date(iso.includes("T") ? iso : `${iso.replace(" ", "T")}Z`);
  if (Number.isNaN(d.getTime())) return esc(iso);
  return d.toISOString().replace("T", " ").slice(0, 16);
}

function daysUntil(iso: string | null): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso) - Date.now();
  return Number.isNaN(ms) ? null : Math.floor(ms / 86_400_000);
}

export function registerAdminInstagram(app: Hono<{ Bindings: Env }>) {
  app.get("/admin/instagram", async (c) => {
    const auth = await getAuth(c.env);
    const posts = auth ? await loadAllPosts(c.env) : [];

    const q = c.req.query();
    const banner = q.connected
      ? `<div class="banner">Instagram connected. First sync running — posts appear below.</div>`
      : q.synced
        ? `<div class="banner">Synced. ${esc(q.synced)} post(s) found, ${esc(q.mirrored || "0")} image(s) saved.</div>`
        : q.disconnected
          ? `<div class="banner">Instagram disconnected. Stored posts were kept.</div>`
          : q.cooldown
            ? `<div class="banner banner-warn">Just synced a moment ago — wait a minute before syncing again.</div>`
            : q.error
              ? `<div class="banner banner-warn">${esc(q.error)}</div>`
              : "";

    // --- connection status card ---
    let statusCard: string;
    if (!auth) {
      statusCard = `<div class="card">
  <h2>${icon("links")}<span>Connect Instagram</span></h2>
  <p class="desc">The website can pull new Instagram posts automatically. You only do this once.</p>
  <ol class="desc" style="padding-left:18px;line-height:1.9">
    <li>Go to <b>developers.facebook.com</b> → your app → <b>Instagram → API setup with Instagram business login</b>.</li>
    <li>Click <b>Generate token</b> next to the StackNord account and log in to Instagram.</li>
    <li>Copy the token and paste it below.</li>
  </ol>
  <form method="post" action="/admin/instagram/connect">
    <div class="form-group">
      <label>Access token</label>
      <input type="password" name="token" required autocomplete="off" placeholder="Paste the token from the Meta dashboard">
    </div>
    <button class="btn btn-primary" type="submit">Connect</button>
    <p class="hint">The token is stored on the server only. It lets the website <b>read</b> your posts — it cannot post, reply, or change anything on your account.</p>
  </form>
</div>`;
    } else {
      const left = daysUntil(auth.token_expires_at);
      // The token auto-renews well before this hits zero; a visible countdown
      // exists so a renewal that HAS failed is obvious in the panel rather
      // than only in Worker logs (the failure mode is a silently frozen feed).
      const expiryNote =
        left === null
          ? `<span class="muted">expiry unknown</span>`
          : left <= 7
            ? `<b style="color:#b91c1c">expires in ${left} day(s) — renewal may have failed</b>`
            : `expires in ${left} days (renews automatically)`;
      statusCard = `<div class="card">
  <h2>${icon("links")}<span>Instagram connection</span></h2>
  <p class="desc">
    Connected as <b>@${esc(auth.username || "unknown")}</b> · ${expiryNote}<br>
    Last checked for new posts: <b>${fmt(auth.last_sync_at)}</b> · Checks automatically every 5 minutes.
  </p>
  ${auth.last_error ? `<div class="banner banner-warn">Last sync failed: ${esc(auth.last_error)}</div>` : ""}
  <form class="inline" method="post" action="/admin/instagram/sync">
    <button class="btn btn-primary" type="submit">Sync now</button>
  </form>
  <form class="inline" method="post" action="/admin/instagram/disconnect" onsubmit="return confirm('Disconnect Instagram? New posts will stop appearing. Posts already on the site stay until you hide them.')">
    <button class="btn btn-danger" type="submit">Disconnect</button>
  </form>
  <p class="hint">Posts normally appear within 5 minutes. Use <b>Sync now</b> if you just posted and want it on the site immediately.</p>
</div>`;
    }

    // --- posts table ---
    const rows = posts
      .map((p) => {
        const img = postImageUrl(p);
        const thumb = img
          ? `<img src="${esc(img)}" alt="" loading="lazy" style="width:64px;height:64px;object-fit:cover;border-radius:6px">`
          : `<span class="muted">no image</span>`;
        const caption = captionPreview(p.caption, 90);
        return `<tr${p.hidden ? ' style="opacity:.5"' : ""}>
  <td>${thumb}</td>
  <td>${caption ? esc(caption) : `<span class="muted">(no caption)</span>`}<div class="muted">${esc(p.media_type)} · ${fmt(p.timestamp)}${p.image_key ? "" : " · image not saved yet"}</div></td>
  <td><a href="${esc(p.permalink)}" target="_blank" rel="noopener noreferrer">View</a></td>
  <td>
    <form class="inline" method="post" action="/admin/instagram/toggle">
      <input type="hidden" name="id" value="${esc(p.id)}">
      <button class="btn btn-sm ${p.hidden ? "btn-primary" : ""}" type="submit">${p.hidden ? "Show on site" : "Hide"}</button>
    </form>
  </td>
</tr>`;
      })
      .join("");

    const postsCard = `<div class="card">
  <h2>${icon("media")}<span>Posts on the website</span></h2>
  <p class="desc">Newest first. Hiding a post removes it from the website but keeps it here — syncing again will not bring it back.</p>
  ${
    rows
      ? `<table class="table"><thead><tr><th></th><th>Post</th><th>Instagram</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
      : `<p class="empty">No posts yet.${auth ? " The next sync will fetch them." : ""}</p>`
  }
</div>`;

    return c.html(adminLayout("instagram", "Instagram", `${banner}${statusCard}${postsCard}`));
  });

  // Validate the pasted token against /me BEFORE storing it, so a typo is
  // reported here instead of becoming a silently dead feed.
  app.post("/admin/instagram/connect", async (c) => {
    const body = await c.req.parseBody();
    const token = typeof body["token"] === "string" ? body["token"].trim() : "";
    if (!token) return c.redirect("/admin/instagram?error=No+token+entered", 302);
    let profile: { ig_user_id: string | null; username: string | null };
    try {
      profile = await fetchProfile(token);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Token rejected by Instagram";
      return c.redirect(`/admin/instagram?error=${encodeURIComponent(`Could not connect: ${msg}`)}`, 302);
    }
    await saveToken(c.env, token, DASHBOARD_TOKEN_TTL_SECONDS, profile);
    // Pull posts immediately so the panel isn't empty for 5 minutes - but with
    // mirrorLimit 0, so the client's very first action doesn't sit waiting on
    // 6 image downloads + 6 R2 uploads inside one HTTP request. Posts render
    // straight away from media_url; the next cron does the mirroring.
    await syncNow(c.env, 0);
    _resetInstagramCache();
    return c.redirect("/admin/instagram?connected=1", 302);
  });

  app.post("/admin/instagram/sync", async (c) => {
    const auth = await getAuth(c.env);
    if (!auth) return c.redirect("/admin/instagram?error=Not+connected+yet", 302);
    // Cooldown so a double-click (or an impatient client) can't hammer the
    // Instagram API and burn the hourly call budget.
    if (auth.last_sync_at) {
      const last = Date.parse(auth.last_sync_at.includes("T") ? auth.last_sync_at : `${auth.last_sync_at.replace(" ", "T")}Z`);
      if (!Number.isNaN(last) && Date.now() - last < MANUAL_SYNC_COOLDOWN_MS) {
        return c.redirect("/admin/instagram?cooldown=1", 302);
      }
    }
    const r = await syncNow(c.env);
    _resetInstagramCache();
    if (!r.ok) return c.redirect(`/admin/instagram?error=${encodeURIComponent(r.error || "Sync failed")}`, 302);
    return c.redirect(`/admin/instagram?synced=${r.fetched}&mirrored=${r.mirrored}`, 302);
  });

  app.post("/admin/instagram/toggle", async (c) => {
    const body = await c.req.parseBody();
    const id = typeof body["id"] === "string" ? body["id"] : "";
    if (!id) return c.redirect("/admin/instagram", 302);
    await c.env.DB.prepare("UPDATE instagram_posts SET hidden = CASE hidden WHEN 1 THEN 0 ELSE 1 END WHERE id=?")
      .bind(id)
      .run();
    _resetInstagramCache();
    return c.redirect("/admin/instagram", 302);
  });

  // Drops the credential only. Mirrored posts stay in D1/R2 so the homepage
  // doesn't empty out the moment someone disconnects - "hide, don't delete".
  app.post("/admin/instagram/disconnect", async (c) => {
    await clearAuth(c.env);
    return c.redirect("/admin/instagram?disconnected=1", 302);
  });
}
