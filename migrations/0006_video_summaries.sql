-- Hebrew summaries of YouTube videos (Gemini watches the video by its link).
-- summary: JSON {"text": "...", "points": ["...", ...]}
-- sum_status: NULL (not a video) | pending | done | failed
ALTER TABLE items ADD COLUMN summary TEXT;
ALTER TABLE items ADD COLUMN sum_status TEXT;
ALTER TABLE items ADD COLUMN sum_tries INTEGER NOT NULL DEFAULT 0;
ALTER TABLE items ADD COLUMN sum_at INTEGER;
UPDATE items SET sum_status = 'pending' WHERE topic = 'videos';
CREATE INDEX IF NOT EXISTS items_sum_pending ON items (sum_status, published_at) WHERE sum_status = 'pending';
