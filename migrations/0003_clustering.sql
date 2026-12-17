-- Step 5: clustering. Not idempotent (ALTER TABLE): apply once.
ALTER TABLE items ADD COLUMN cl_status TEXT NOT NULL DEFAULT 'pending'; -- pending | done | failed | skipped
ALTER TABLE items ADD COLUMN cl_attempts INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS items_cl ON items(cl_status, topic, published_at);

-- What each fetch_log row is about: 'fetch' (one source) | 'cluster' | 'translate'.
ALTER TABLE fetch_log ADD COLUMN task TEXT NOT NULL DEFAULT 'fetch';

-- Every clustering decision, for review (status page).
CREATE TABLE IF NOT EXISTS cluster_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  run_at     INTEGER NOT NULL,
  item_id    TEXT NOT NULL,
  cluster_id TEXT NOT NULL,             -- where the item ended up
  decision   TEXT NOT NULL,             -- join | new | rejected
  asked      TEXT,                      -- what the model answered (cluster id or new:label)
  reason     TEXT
);
CREATE INDEX IF NOT EXISTS cluster_log_run ON cluster_log(run_at);

-- Items already in the database: only the last 36 hours are worth clustering.
UPDATE items SET cl_status = 'skipped' WHERE published_at < (strftime('%s', 'now') - 36 * 3600) * 1000;
