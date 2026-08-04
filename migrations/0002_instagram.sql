-- Instagram auto-feed: mirrored posts + the single stored API credential.
--
-- Posts are pulled by the */5 cron (and the admin "Sync now" button) from
-- graph.instagram.com/me/media. We keep our OWN copy of every post because
-- Instagram's media_url is a SIGNED CDN link that EXPIRES - hotlinking it
-- means the homepage silently fills with broken images after a while. The
-- image bytes get mirrored into R2 (image_key) by a later sync pass; until
-- that lands we render media_url, which is still fresh right after a sync.

CREATE TABLE instagram_posts (
  -- Instagram's own media id. TEXT because these exceed 2^53 as numbers.
  id             TEXT PRIMARY KEY,
  media_type     TEXT NOT NULL,          -- IMAGE | VIDEO | CAROUSEL_ALBUM
  media_url      TEXT,                   -- expiring CDN link (fallback only)
  thumbnail_url  TEXT,                   -- videos only; images leave this null
  permalink      TEXT NOT NULL,          -- instagram.com/p/... (never expires)
  caption        TEXT,
  timestamp      TEXT NOT NULL,          -- ISO8601 from Instagram
  -- R2 object key once the image is mirrored; null = not mirrored yet.
  image_key      TEXT,
  -- Failed mirror attempts. Without this, a handful of permanently
  -- unfetchable NEWEST posts (dead CDN link, non-image response) would be
  -- re-picked by every single run forever and no older post would ever get
  -- mirrored - head-of-line blocking that silently degrades the whole feed
  -- back to expiring URLs, the exact failure this feature exists to prevent.
  mirror_attempts INTEGER NOT NULL DEFAULT 0,
  -- Admin can hide an individual post without deleting it (same "hide, don't
  -- delete" rule the rest of the CMS follows) - a re-sync must not resurrect
  -- it, so this is our column, never overwritten by the sync upsert.
  hidden         INTEGER NOT NULL DEFAULT 0,
  synced_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- The homepage feed orders newest-first and skips hidden posts.
CREATE INDEX idx_ig_posts_feed ON instagram_posts(hidden, timestamp DESC);
-- The image-mirroring pass claims un-mirrored rows, newest first, skipping
-- ones that have already failed too many times.
CREATE INDEX idx_ig_posts_unmirrored ON instagram_posts(image_key, mirror_attempts, timestamp);

-- Single-row credential + sync state. id is pinned to 1 so an accidental
-- second INSERT fails loudly instead of leaving two tokens fighting.
CREATE TABLE instagram_auth (
  id                INTEGER PRIMARY KEY CHECK (id = 1),
  access_token      TEXT NOT NULL,
  -- When the current long-lived token dies. Dashboard-issued tokens start at
  -- 60 days; the weekly refresh cron pushes this out another 60 each time.
  token_expires_at  TEXT,
  ig_user_id        TEXT,
  username          TEXT,
  last_sync_at      TEXT,
  last_refresh_at   TEXT,
  -- Last failure message, cleared on the next success. Surfaced in /admin so
  -- a dead token is visible in the panel instead of only in Worker logs.
  last_error        TEXT
);
