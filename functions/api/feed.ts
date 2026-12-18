// GET /api/feed?topic=all|news|economy|tech|cars&cursor=<lastSeen>_<clusterId>
// Cards (clusters) newest first, 30 per page. Each card: the lead article + how many more sources.
import { isTopic } from '../../shared/topics';
import type { FeedCard, FeedResponse } from '../../shared/types';
import { ITEM_COLUMNS, json, noDb, toFeedItem, type Env, type ItemRow } from '../_lib/db';

const PAGE = 30;

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DB) return noDb();
  const q = new URL(request.url).searchParams;
  const topic = q.get('topic');
  if (topic && topic !== 'all' && !isTopic(topic)) return json({ error: 'bad topic' }, 400);

  const where: string[] = ["(i.kind IS NULL OR i.kind != 'opinion')"];
  const args: unknown[] = [];
  if (topic && topic !== 'all') {
    where.push('c.topic = ?');
    args.push(topic);
  }
  const cursor = /^(\d+)_(\w+)$/.exec(q.get('cursor') ?? '');
  if (cursor) {
    where.push('(c.last_seen < ? OR (c.last_seen = ? AND c.id < ?))');
    args.push(Number(cursor[1]), Number(cursor[1]), cursor[2]);
  }
  const rows = (
    await env.DB.prepare(
      `SELECT c.id AS cluster_id, c.last_seen, c.size, ${ITEM_COLUMNS}
       FROM clusters c JOIN items i ON i.id = c.lead_item_id JOIN sources s ON s.id = i.source_id
       WHERE ${where.join(' AND ')}
       ORDER BY c.last_seen DESC, c.id DESC LIMIT ?`,
    )
      .bind(...args, PAGE + 1)
      .all<ItemRow & { cluster_id: string; last_seen: number; size: number }>()
  ).results;

  const page = rows.slice(0, PAGE);
  // Names of the other sources in multi-article clusters (for "עוד N מקורות").
  const multi = page.filter((r) => r.size > 1);
  const others = new Map<string, string[]>();
  if (multi.length) {
    const o = await env.DB.prepare(
      `SELECT i.cluster_id, s.name FROM items i JOIN sources s ON s.id = i.source_id
       WHERE i.cluster_id IN (${multi.map(() => '?').join(',')}) ORDER BY i.published_at`,
    )
      .bind(...multi.map((r) => r.cluster_id))
      .all<{ cluster_id: string; name: string }>();
    for (const r of multi) others.set(r.cluster_id, []);
    for (const r of o.results) others.get(r.cluster_id)?.push(r.name);
  }

  const cards: FeedCard[] = page.map((r) => {
    const lead = toFeedItem(r);
    const names = others.get(r.cluster_id) ?? [];
    const idx = names.indexOf(lead.source);
    if (idx >= 0) names.splice(idx, 1);
    return { clusterId: r.cluster_id, lastSeen: r.last_seen, size: r.size, lead, otherSources: names };
  });
  const last = page[page.length - 1];
  const body: FeedResponse = { cards, nextCursor: rows.length > PAGE && last ? `${last.last_seen}_${last.cluster_id}` : null };
  return json(body, 200, 60);
};
