import type { Env } from "../env";

// Instagram auto-feed.
//
// Instagram has NO webhook for "account published a post" (the webhook field
// list is comments/messages/mentions/story_insights only), so the only way to
// notice a new post is to poll. A cron hits /me/media on a schedule and we
// keep our own mirrored copy in D1 + R2.
//
// Token model: the long-lived token comes from the Meta App Dashboard
// ("Instagram > API setup with Instagram business login" > Generate token),
// which per Meta's docs is already long-lived and valid for 60 days - so we
// do NOT implement the Business Login OAuth flow (that one issues 1-hour
// tokens and would need redirect/deauthorize/data-deletion endpoints we have
// no other use for). The admin pastes that token once; refreshToken() below
// rolls it forward another 60 days before it expires, indefinitely.

const API = "https://graph.instagram.com/v26.0";

/** Fields we pull per post. `thumbnail_url` is only populated for videos. */
const MEDIA_FIELDS = "id,media_type,media_url,thumbnail_url,permalink,caption,timestamp";

/** Posts per page, and how many pages one sync will walk. 4x50 = 200 posts. */
const PAGE_SIZE = 50;
const MAX_PAGES = 4;

/**
 * Images mirrored into R2 per sync run. Deliberately small: the Workers free
 * plan caps a request at 50 subrequests, and a first-run backfill can find
 * 100+ posts at once - mirroring them all in one invocation would blow that
 * ceiling (and the 10ms CPU budget). At 6/run with a 5-minute cron a 200-post
 * backfill finishes on its own inside ~3 hours, and every post is visible
 * immediately anyway via the media_url fallback.
 */
const MIRROR_PER_RUN = 6;

/** Give up mirroring a post after this many failures (see mirrorImages). */
const MAX_MIRROR_ATTEMPTS = 5;

/** Refresh the token once it's inside this window of expiring. */
const REFRESH_WHEN_DAYS_LEFT = 10;

/** Minimum gap between manual "Sync now" presses, so the button can't be spammed. */
export const MANUAL_SYNC_COOLDOWN_MS = 60_000;

export type IgAuth = {
  access_token: string;
  token_expires_at: string | null;
  ig_user_id: string | null;
  username: string | null;
  last_sync_at: string | null;
  last_refresh_at: string | null;
  last_error: string | null;
};

export type IgPost = {
  id: string;
  media_type: string;
  media_url: string | null;
  thumbnail_url: string | null;
  permalink: string;
  caption: string | null;
  timestamp: string;
  image_key: string | null;
  hidden: number;
};

type MediaNode = {
  id?: unknown;
  media_type?: unknown;
  media_url?: unknown;
  thumbnail_url?: unknown;
  permalink?: unknown;
  caption?: unknown;
  timestamp?: unknown;
};

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

export async function getAuth(env: Env): Promise<IgAuth | null> {
  return await env.DB.prepare(
    "SELECT access_token,token_expires_at,ig_user_id,username,last_sync_at,last_refresh_at,last_error FROM instagram_auth WHERE id=1",
  ).first<IgAuth>();
}

/** Store a freshly pasted token (replaces any existing one) + its profile. */
export async function saveToken(
  env: Env,
  token: string,
  expiresInSeconds: number,
  profile: { ig_user_id: string | null; username: string | null },
): Promise<void> {
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();
  await env.DB.prepare(
    `INSERT INTO instagram_auth (id,access_token,token_expires_at,ig_user_id,username,last_error)
     VALUES (1,?,?,?,?,NULL)
     ON CONFLICT(id) DO UPDATE SET
       access_token=excluded.access_token,
       token_expires_at=excluded.token_expires_at,
       ig_user_id=excluded.ig_user_id,
       username=excluded.username,
       last_error=NULL`,
  )
    .bind(token, expiresAt, profile.ig_user_id, profile.username)
    .run();
}

export async function clearAuth(env: Env): Promise<void> {
  await env.DB.prepare("DELETE FROM instagram_auth WHERE id=1").run();
}

async function noteError(env: Env, message: string): Promise<void> {
  await env.DB.prepare("UPDATE instagram_auth SET last_error=? WHERE id=1").bind(message.slice(0, 500)).run();
}

/**
 * GET a Graph endpoint and parse JSON. Meta reports failures as HTTP errors
 * with a JSON `error.message` - surface that text, it's what tells you a
 * token died vs a permission is missing.
 */
async function igGet(url: string): Promise<any> {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  const body: any = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = body?.error?.message || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return body;
}

/** /me - confirms the token works and tells us which account it belongs to. */
export async function fetchProfile(token: string): Promise<{ ig_user_id: string | null; username: string | null }> {
  const body = await igGet(`${API}/me?fields=user_id,username&access_token=${encodeURIComponent(token)}`);
  // The docs show /me returning a bare object; some versions wrap it in
  // `data[0]`. Accept either rather than depending on which one we get.
  const node = Array.isArray(body?.data) ? body.data[0] : body;
  return { ig_user_id: str(node?.user_id) ?? str(node?.id), username: str(node?.username) };
}

/** Walk /me/media, newest first, up to MAX_PAGES. */
export async function fetchMedia(token: string): Promise<MediaNode[]> {
  const out: MediaNode[] = [];
  let url = `${API}/me/media?fields=${MEDIA_FIELDS}&limit=${PAGE_SIZE}&access_token=${encodeURIComponent(token)}`;
  for (let page = 0; page < MAX_PAGES && url; page++) {
    const body = await igGet(url);
    const data = Array.isArray(body?.data) ? body.data : [];
    out.push(...data);
    // Stop at a short page - there is no next page worth asking for.
    if (data.length < PAGE_SIZE) break;
    url = str(body?.paging?.next) ?? "";
  }
  return out;
}

/**
 * Upsert posts. `hidden` and `image_key` are OUR columns and are deliberately
 * left alone on conflict: re-syncing must not un-hide a post the admin hid,
 * nor drop a mirrored image and re-download it every 5 minutes.
 */
export async function upsertPosts(env: Env, nodes: MediaNode[]): Promise<number> {
  const rows = nodes
    .map((n) => ({
      id: str(n.id),
      media_type: str(n.media_type) ?? "IMAGE",
      media_url: str(n.media_url),
      thumbnail_url: str(n.thumbnail_url),
      permalink: str(n.permalink),
      caption: str(n.caption),
      timestamp: str(n.timestamp),
    }))
    // A post with no id or permalink can't be rendered or linked - skip it
    // rather than storing a row that renders a dead card.
    .filter((r) => r.id && r.permalink && r.timestamp);
  if (!rows.length) return 0;

  // The DO UPDATE is GUARDED. An unguarded upsert rewrites every row on every
  // run: at */5 that is 288 rewrites/post/day, and with two indexes on the
  // table each row write costs ~3 writes. Around 115 posts that alone exceeds
  // D1's free-tier 100k writes/day and the sync starts failing - on a stack
  // that is otherwise free forever.
  //
  // We cannot detect "changed" by comparing media_url: Meta re-signs that CDN
  // link on every fetch, so it always differs. Instead we write only when
  // something we actually care about changed, plus while image_key IS NULL -
  // an un-mirrored post still needs its fallback media_url kept fresh, since
  // that is the only thing rendering it until the mirror lands. Once mirrored,
  // the row goes quiet and costs nothing.
  const stmt = env.DB.prepare(
    `INSERT INTO instagram_posts (id,media_type,media_url,thumbnail_url,permalink,caption,timestamp,synced_at)
     VALUES (?,?,?,?,?,?,?,datetime('now'))
     ON CONFLICT(id) DO UPDATE SET
       media_type=excluded.media_type,
       media_url=excluded.media_url,
       thumbnail_url=excluded.thumbnail_url,
       permalink=excluded.permalink,
       caption=excluded.caption,
       timestamp=excluded.timestamp,
       synced_at=datetime('now')
     WHERE instagram_posts.image_key IS NULL
        OR instagram_posts.caption IS NOT excluded.caption
        OR instagram_posts.media_type IS NOT excluded.media_type
        OR instagram_posts.permalink IS NOT excluded.permalink
        OR instagram_posts.timestamp IS NOT excluded.timestamp`,
  );
  await env.DB.batch(
    rows.map((r) =>
      stmt.bind(r.id, r.media_type, r.media_url, r.thumbnail_url, r.permalink, r.caption, r.timestamp),
    ),
  );
  return rows.length;
}

/**
 * Copy up to MIRROR_PER_RUN not-yet-mirrored images from Instagram's CDN into
 * R2. This is the whole reason the feature stores anything: media_url is a
 * signed link that expires, so a site rendering it directly breaks silently
 * days later.
 */
export async function mirrorImages(env: Env, limit = MIRROR_PER_RUN): Promise<number> {
  if (!env.MEDIA) return 0;
  if (limit <= 0) return 0;
  const { results } = await env.DB.prepare(
    `SELECT id,media_type,media_url,thumbnail_url FROM instagram_posts
     WHERE image_key IS NULL AND mirror_attempts < ?
     ORDER BY timestamp DESC LIMIT ?`,
  )
    .bind(MAX_MIRROR_ATTEMPTS, limit)
    .all<{ id: string; media_type: string; media_url: string | null; thumbnail_url: string | null }>();

  let done = 0;
  for (const row of results) {
    // Videos/reels have no still image at media_url (it's the MP4) - their
    // poster frame is thumbnail_url. Prefer it whenever present.
    const src = row.thumbnail_url ?? row.media_url;
    // Every failure below counts an attempt, so a permanently broken post
    // drops out of the queue after MAX_MIRROR_ATTEMPTS instead of occupying
    // one of the limited slots on every run and starving the rest of the feed.
    if (!src) {
      await bumpAttempts(env, row.id);
      continue;
    }
    try {
      const res = await fetch(src);
      const type = res.headers.get("content-type") || "image/jpeg";
      // Only ever write images - if the CDN handed back HTML (an expired-link
      // error page) storing it would render a broken <img> forever.
      if (!res.ok || !type.startsWith("image/")) {
        await bumpAttempts(env, row.id);
        continue;
      }
      const key = `instagram/${row.id}`;
      await env.MEDIA.put(key, await res.arrayBuffer(), { httpMetadata: { contentType: type } });
      await env.DB.prepare("UPDATE instagram_posts SET image_key=?, mirror_attempts=0 WHERE id=?")
        .bind(key, row.id)
        .run();
      done++;
    } catch {
      // One bad image must not abort the run - the next sync retries it, up
      // to the attempt cap.
      await bumpAttempts(env, row.id).catch(() => {});
    }
  }
  return done;
}

async function bumpAttempts(env: Env, id: string): Promise<void> {
  await env.DB.prepare("UPDATE instagram_posts SET mirror_attempts=mirror_attempts+1 WHERE id=?").bind(id).run();
}

/**
 * Roll the long-lived token forward another 60 days. Meta requires the token
 * to be at least 24 hours old and not yet expired, so this is a no-op until
 * we're inside REFRESH_WHEN_DAYS_LEFT of expiry (which is ~50 days after it
 * was issued - comfortably past the 24h floor).
 */
export async function refreshToken(env: Env, force = false): Promise<boolean> {
  const auth = await getAuth(env);
  if (!auth) return false;
  if (!force && auth.token_expires_at) {
    const daysLeft = (Date.parse(auth.token_expires_at) - Date.now()) / 86_400_000;
    if (!Number.isNaN(daysLeft) && daysLeft > REFRESH_WHEN_DAYS_LEFT) return false;
  }
  const body = await igGet(
    `${API}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(auth.access_token)}`,
  );
  const token = str(body?.access_token);
  if (!token) throw new Error("refresh returned no access_token");
  const expiresIn = typeof body?.expires_in === "number" ? body.expires_in : 60 * 86_400;
  await env.DB.prepare(
    "UPDATE instagram_auth SET access_token=?, token_expires_at=?, last_refresh_at=datetime('now'), last_error=NULL WHERE id=1",
  )
    .bind(token, new Date(Date.now() + expiresIn * 1000).toISOString())
    .run();
  return true;
}

export type SyncResult = { ok: boolean; fetched: number; mirrored: number; error?: string };

/**
 * One full pass: pull media, upsert, mirror a few images.
 *
 * `mirrorLimit` is 0 on the interactive connect path: downloading 6 images
 * and pushing them to R2 inside an HTTP request makes the client's very first
 * action slow (and burns CPU against the free plan's tight per-invocation
 * budget). Posts are visible immediately either way via the media_url
 * fallback, and the next cron mirrors them a few minutes later.
 */
export async function syncNow(env: Env, mirrorLimit = MIRROR_PER_RUN): Promise<SyncResult> {
  const auth = await getAuth(env);
  if (!auth) return { ok: false, fetched: 0, mirrored: 0, error: "Instagram is not connected yet." };
  try {
    const nodes = await fetchMedia(auth.access_token);
    const fetched = await upsertPosts(env, nodes);
    const mirrored = await mirrorImages(env, mirrorLimit);
    await env.DB.prepare("UPDATE instagram_auth SET last_sync_at=datetime('now'), last_error=NULL WHERE id=1").run();
    return { ok: true, fetched, mirrored };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // Recording the failure must never itself throw out of a cron invocation.
    await noteError(env, message).catch(() => {});
    return { ok: false, fetched: 0, mirrored: 0, error: message };
  }
}

/** All posts, newest first, for the admin table (includes hidden ones). */
export async function loadAllPosts(env: Env): Promise<IgPost[]> {
  const { results } = await env.DB.prepare(
    "SELECT id,media_type,media_url,thumbnail_url,permalink,caption,timestamp,image_key,hidden FROM instagram_posts ORDER BY timestamp DESC",
  ).all<IgPost>();
  return results;
}

/**
 * The public feed: visible posts, newest first. Cached briefly like
 * loadCollection so a burst of homepage traffic doesn't re-query per request.
 */
const FEED_TTL_MS = 30_000;
let feedCache: { at: number; posts: IgPost[] } | null = null;

/** Test-only: drop the feed cache between tests. */
export function _resetInstagramCache() {
  feedCache = null;
}

export async function loadFeed(env: Env): Promise<IgPost[]> {
  const now = Date.now();
  if (feedCache && now - feedCache.at < FEED_TTL_MS) return feedCache.posts;
  const { results } = await env.DB.prepare(
    "SELECT id,media_type,media_url,thumbnail_url,permalink,caption,timestamp,image_key,hidden FROM instagram_posts WHERE hidden=0 ORDER BY timestamp DESC",
  ).all<IgPost>();
  feedCache = { at: now, posts: results };
  return results;
}

/** Where a post's image actually comes from: our R2 mirror once it exists. */
export function postImageUrl(p: IgPost): string | null {
  if (p.image_key) return `/media/${p.image_key}`;
  return p.thumbnail_url ?? p.media_url;
}
