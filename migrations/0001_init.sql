-- 0001_init.sql — StackNord CMS schema

CREATE TABLE content (
  key        TEXT PRIMARY KEY,
  value      TEXT,
  type       TEXT NOT NULL DEFAULT 'text', -- text | richtext | image | url
  page       TEXT NOT NULL DEFAULT 'global',
  updated_at INTEGER
);

CREATE TABLE blog_posts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  slug         TEXT UNIQUE NOT NULL,
  title        TEXT NOT NULL,
  excerpt      TEXT,
  body         TEXT,
  image        TEXT,
  author       TEXT,
  category     TEXT,
  date_label   TEXT,
  tags         TEXT,
  status       TEXT NOT NULL DEFAULT 'draft', -- draft | published
  published_at INTEGER,
  created_at   INTEGER,
  updated_at   INTEGER
);
CREATE INDEX idx_blog_status_pub ON blog_posts(status, published_at);

CREATE TABLE collection_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  collection TEXT NOT NULL, -- services|projects|team_members|testimonials|sponsors|faq_items|branches
  slug       TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  image      TEXT,
  data       TEXT NOT NULL DEFAULT '{}', -- JSON blob of item fields
  status     TEXT NOT NULL DEFAULT 'published',
  created_at INTEGER,
  updated_at INTEGER
);
CREATE INDEX idx_collection ON collection_items(collection, sort_order);
CREATE UNIQUE INDEX idx_collection_slug ON collection_items(collection, slug);

CREATE TABLE submissions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  form_type    TEXT NOT NULL, -- contact | quote
  name         TEXT,
  email        TEXT,
  phone        TEXT,
  departure    TEXT,
  destination  TEXT,
  weight       TEXT,
  freight_type TEXT,
  message      TEXT,
  ip           TEXT,
  status       TEXT NOT NULL DEFAULT 'new', -- new | read
  created_at   INTEGER
);

CREATE TABLE blog_comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    INTEGER NOT NULL REFERENCES blog_posts(id),
  parent_id  INTEGER,
  name       TEXT,
  email      TEXT,
  comment    TEXT,
  status     TEXT NOT NULL DEFAULT 'pending', -- pending | approved | spam
  created_at INTEGER
);
CREATE INDEX idx_comments_post ON blog_comments(post_id, status);

CREATE TABLE subscribers (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  email      TEXT UNIQUE NOT NULL,
  status     TEXT NOT NULL DEFAULT 'active', -- active | unsub
  created_at INTEGER
);

CREATE TABLE admin (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  last_login    INTEGER,
  created_at    INTEGER
);
