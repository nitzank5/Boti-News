-- Boti News schema (D1 "boti-news"). Times are Unix milliseconds (UTC).
-- Idempotent: safe to run again.

CREATE TABLE IF NOT EXISTS sources (
  id            TEXT PRIMARY KEY,           -- short slug, e.g. 'ynet-main'
  name          TEXT NOT NULL,              -- shown on cards: 'ynet'
  topic         TEXT NOT NULL,              -- news | economy | tech | cars
  feed_url      TEXT NOT NULL,
  lang          TEXT NOT NULL DEFAULT 'he', -- he | en
  refresh_min   INTEGER NOT NULL DEFAULT 60,
  enabled       INTEGER NOT NULL DEFAULT 1,
  etag          TEXT,
  last_modified TEXT,
  last_try_at   INTEGER,                    -- last attempt (ok or not)
  last_ok_at    INTEGER,                    -- last successful fetch (200 or 304)
  last_error    TEXT,
  fail_count    INTEGER NOT NULL DEFAULT 0  -- consecutive failures
);

CREATE TABLE IF NOT EXISTS items (
  id           TEXT PRIMARY KEY,            -- sha-256 of the normalized URL (16 hex chars)
  source_id    TEXT NOT NULL,
  topic        TEXT NOT NULL,
  url          TEXT NOT NULL,
  lang         TEXT NOT NULL,
  title_orig   TEXT NOT NULL,
  snippet_orig TEXT NOT NULL DEFAULT '',
  title_he     TEXT,                        -- only for translated (English) items
  snippet_he   TEXT,
  image_url    TEXT,
  published_at INTEGER NOT NULL,
  fetched_at   INTEGER NOT NULL,
  cluster_id   TEXT,
  tr_status    TEXT NOT NULL DEFAULT 'none', -- none | pending | done | failed
  tr_attempts  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS items_published ON items(published_at);
CREATE INDEX IF NOT EXISTS items_topic_published ON items(topic, published_at);
CREATE INDEX IF NOT EXISTS items_cluster ON items(cluster_id);
CREATE INDEX IF NOT EXISTS items_tr ON items(tr_status);

-- Every item belongs to a cluster; a lone item is a cluster of size 1.
CREATE TABLE IF NOT EXISTS clusters (
  id           TEXT PRIMARY KEY,
  topic        TEXT NOT NULL,
  lead_item_id TEXT NOT NULL,               -- earliest published member
  size         INTEGER NOT NULL DEFAULT 1,
  first_seen   INTEGER NOT NULL,            -- earliest member published_at
  last_seen    INTEGER NOT NULL,            -- latest member published_at (feed order)
  method       TEXT NOT NULL DEFAULT 'url'  -- url | ai
);
CREATE INDEX IF NOT EXISTS clusters_last_seen ON clusters(last_seen);
CREATE INDEX IF NOT EXISTS clusters_topic_last_seen ON clusters(topic, last_seen);

CREATE TABLE IF NOT EXISTS fetch_log (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  run_at        INTEGER NOT NULL,
  source_id     TEXT,                       -- NULL for AI-only rows
  http_status   INTEGER,
  new_items     INTEGER NOT NULL DEFAULT 0,
  ms            INTEGER,
  error         TEXT,
  ai_tokens_in  INTEGER NOT NULL DEFAULT 0,
  ai_tokens_out INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS fetch_log_run ON fetch_log(run_at);

-- Small key/value store for the worker (e.g. last cleanup time).
CREATE TABLE IF NOT EXISTS meta (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);
