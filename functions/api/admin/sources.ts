// GET  /api/admin/sources              sources with 7-day stats
// POST /api/admin/sources  {action}    preview | add | toggle | refresh
// Behind Cloudflare Access (see _middleware.ts).
import { parseFeed } from '../../../shared/feed';
import { RECOMPUTE_CLUSTERS_SQL } from '../../../shared/clusters';
import { isTopic } from '../../../shared/topics';
import { safeHttpUrl } from '../../../shared/url';
import type { AdminSource } from '../../../shared/types';
import { channelIdFromPage, channelIdFromUrl, feedTitle, isYouTubeUrl, ytFeedUrl } from '../../../shared/youtube';
import { fetchFeed } from '../../../workers/fetcher/src/fetch';
import { json, noDb, type Env } from '../../_lib/db';

const DAY = 24 * 3600_000;
const REFRESH = [15, 30, 60, 120];

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  if (!env.DB) return noDb();
  const since = Date.now() - 7 * DAY;
  const rows = (
    await env.DB.prepare(
      `SELECT s.id, s.name, s.topic, s.feed_url, s.lang, s.refresh_min, s.enabled, s.last_ok_at, s.last_error, s.fail_count,
              count(i.id) AS n,
              coalesce(sum(CASE WHEN c.size > 1 AND c.lead_item_id != i.id THEN 1 ELSE 0 END), 0) AS dups,
              coalesce(sum(CASE WHEN i.kind = 'opinion' THEN 1 ELSE 0 END), 0) AS opinions,
              min(i.published_at) AS oldest
       FROM sources s
       LEFT JOIN items i ON i.source_id = s.id AND i.published_at >= ?
       LEFT JOIN clusters c ON c.id = i.cluster_id
       GROUP BY s.id ORDER BY s.enabled DESC, s.topic, s.name`,
    )
      .bind(since)
      .all<{ id: string; name: string; topic: string; feed_url: string; lang: string; refresh_min: number; enabled: number; last_ok_at: number | null; last_error: string | null; fail_count: number; n: number; dups: number; opinions: number; oldest: number | null }>()
  ).results;
  const sources: AdminSource[] = rows.map((r) => {
    // Per-day rate over the days we actually have (a source added yesterday isn't diluted over 7).
    const days = r.oldest ? Math.min(7, Math.max(1, (Date.now() - r.oldest) / DAY)) : 7;
    return {
      id: r.id, name: r.name, topic: r.topic, feedUrl: r.feed_url, lang: r.lang, refreshMin: r.refresh_min, enabled: !!r.enabled,
      lastOkAt: r.last_ok_at, lastError: r.last_error, failCount: r.fail_count,
      perDay: Math.round((r.n / days) * 10) / 10, dupShare: r.n ? r.dups / r.n : 0, opinionShare: r.n ? r.opinions / r.n : 0,
    };
  });
  return json({ sources });
};

/** A YouTube channel link (@handle, /channel/…, /c/…) -> its feed URL. Other URLs pass through. */
async function resolveFeedUrl(url: string): Promise<{ url: string; youtube: boolean } | { error: string }> {
  if (!isYouTubeUrl(url)) return { url, youtube: false };
  let id = channelIdFromUrl(url);
  if (!id) {
    const page = await fetch(url, { headers: { 'Accept-Language': 'en' }, signal: AbortSignal.timeout(10_000) }).catch(() => null);
    id = page?.ok ? channelIdFromPage(await page.text()) : null;
  }
  if (!id) return { error: 'לא הצלחתי למצוא את הערוץ. נסו קישור בצורה youtube.com/channel/UC…' };
  return { url: ytFeedUrl(id), youtube: true };
}

async function preview(raw: string) {
  const r = await resolveFeedUrl(raw);
  if ('error' in r) return { ok: false as const, error: r.error };
  const res = await fetchFeed(r.url, null, null);
  if (res.kind !== 'ok') return { ok: false as const, error: res.kind === 'error' ? res.error : 'no content' };
  let items: ReturnType<typeof parseFeed>;
  try {
    items = parseFeed(res.body);
  } catch {
    items = [];
  }
  if (!items.length) return { ok: false as const, error: 'לא נמצאו כתבות. זה לא נראה כמו פיד RSS או Atom.' };
  return {
    ok: true as const,
    feedUrl: r.url,
    youtube: r.youtube,
    title: feedTitle(res.body),
    count: items.length,
    titles: items.slice(0, 5).map((i) => i.title),
  };
}

const slug = (s: string) =>
  s.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'src';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DB) return noDb();
  const db = env.DB;
  let b: Record<string, unknown>;
  try {
    b = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'bad json' }, 400);
  }
  const str = (k: string) => (typeof b[k] === 'string' ? (b[k] as string).trim() : '');

  switch (b.action) {
    case 'preview': {
      const url = safeHttpUrl(str('feedUrl'));
      if (!url) return json({ error: 'כתובת לא תקינה' }, 400);
      return json(await preview(url));
    }
    case 'add': {
      const raw = safeHttpUrl(str('feedUrl'));
      const name = str('name').slice(0, 40);
      const topic = str('topic');
      const lang = str('lang') === 'en' ? 'en' : 'he';
      const refresh = Number(b.refreshMin);
      if (!raw || !name || !isTopic(topic) || !REFRESH.includes(refresh)) return json({ error: 'חסרים פרטים' }, 400);
      const p = await preview(raw);
      if (!p.ok) return json({ error: p.error }, 422);
      const url = p.feedUrl;
      const dupe = await db.prepare('SELECT name FROM sources WHERE feed_url = ?').bind(url).first<{ name: string }>();
      if (dupe) return json({ error: `הפיד כבר קיים (${dupe.name})` }, 409);
      let id = `${slug(url)}`;
      if (await db.prepare('SELECT 1 FROM sources WHERE id = ?').bind(id).first()) id = `${id}-${Date.now().toString(36)}`;
      await db
        .prepare('INSERT INTO sources (id, name, topic, feed_url, lang, refresh_min, enabled) VALUES (?, ?, ?, ?, ?, ?, 1)')
        .bind(id, name, topic, url, lang, refresh)
        .run();
      return json({ ok: true, id });
    }
    case 'toggle': {
      const id = str('id');
      const on = b.enabled === true;
      const src = await db.prepare('SELECT id FROM sources WHERE id = ?').bind(id).first();
      if (!src) return json({ error: 'not found' }, 404);
      if (on) {
        // Fetch on the next run, from scratch.
        await db.prepare('UPDATE sources SET enabled = 1, etag = NULL, last_modified = NULL, last_try_at = NULL, fail_count = 0, last_error = NULL WHERE id = ?').bind(id).run();
      } else {
        // Off = gone from the feed now: its articles are removed and the groups they were in are recomputed.
        await db.batch([
          db.prepare('UPDATE sources SET enabled = 0 WHERE id = ?').bind(id),
          db.prepare('DELETE FROM items WHERE source_id = ?').bind(id),
          ...RECOMPUTE_CLUSTERS_SQL.map((s) => db.prepare(s)),
        ]);
      }
      return json({ ok: true });
    }
    case 'refresh': {
      const refresh = Number(b.refreshMin);
      if (!REFRESH.includes(refresh)) return json({ error: 'bad refresh' }, 400);
      await db.prepare('UPDATE sources SET refresh_min = ? WHERE id = ?').bind(refresh, str('id')).run();
      return json({ ok: true });
    }
    default:
      return json({ error: 'unknown action' }, 400);
  }
};
