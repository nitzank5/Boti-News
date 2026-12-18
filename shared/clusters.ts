// Re-derives every cluster row from its articles: size, dates, lead (earliest article). Removes empty ones.
// Used after articles are deleted (a source was turned off) or moved.
export const RECOMPUTE_CLUSTERS_SQL = [
  'DELETE FROM clusters WHERE NOT EXISTS (SELECT 1 FROM items WHERE cluster_id = clusters.id)',
  `UPDATE clusters SET
     size = (SELECT count(*) FROM items WHERE cluster_id = clusters.id),
     first_seen = (SELECT min(published_at) FROM items WHERE cluster_id = clusters.id),
     last_seen = (SELECT max(published_at) FROM items WHERE cluster_id = clusters.id),
     lead_item_id = (SELECT id FROM items WHERE cluster_id = clusters.id ORDER BY published_at, id LIMIT 1)`,
];
