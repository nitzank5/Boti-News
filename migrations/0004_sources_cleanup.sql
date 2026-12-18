-- Source management (Dec 2026).
-- 1) items.kind: 'news' | 'opinion' (set by the clustering call). NULL = not classified yet; shown.
ALTER TABLE items ADD COLUMN kind TEXT;

-- 2) Turn off Maariv (half the news volume, mostly duplicates of ynet / Walla) and the two near-silent car feeds.
UPDATE sources SET enabled = 0 WHERE id IN ('maariv-news', 'globes-cars', 'walla-cars');
DELETE FROM items WHERE source_id IN ('maariv-news', 'globes-cars', 'walla-cars');
DELETE FROM clusters WHERE NOT EXISTS (SELECT 1 FROM items WHERE cluster_id = clusters.id);
UPDATE clusters SET
  size = (SELECT count(*) FROM items WHERE cluster_id = clusters.id),
  first_seen = (SELECT min(published_at) FROM items WHERE cluster_id = clusters.id),
  last_seen = (SELECT max(published_at) FROM items WHERE cluster_id = clusters.id),
  lead_item_id = (SELECT id FROM items WHERE cluster_id = clusters.id ORDER BY published_at, id LIMIT 1);
