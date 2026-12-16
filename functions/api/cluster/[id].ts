// GET /api/cluster/:id — every article in a cluster, oldest first (the lead is the first published).
import type { ClusterResponse } from '../../../shared/types';
import { ITEM_COLUMNS, json, noDb, toFeedItem, type Env, type ItemRow } from '../../_lib/db';

export const onRequestGet: PagesFunction<Env, 'id'> = async ({ params, env }) => {
  if (!env.DB) return noDb();
  const id = String(params.id);
  if (!/^\w{1,64}$/.test(id)) return json({ error: 'bad id' }, 400);
  const rows = (
    await env.DB.prepare(
      `SELECT ${ITEM_COLUMNS} FROM items i JOIN sources s ON s.id = i.source_id WHERE i.cluster_id = ? ORDER BY i.published_at`,
    )
      .bind(id)
      .all<ItemRow>()
  ).results;
  if (rows.length === 0) return json({ error: 'not found' }, 404);
  const body: ClusterResponse = { items: rows.map(toFeedItem) };
  return json(body, 200, 60);
};
