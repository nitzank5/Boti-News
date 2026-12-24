// One run of the pipeline (every 15 minutes): fetch the sources that are due, parse, store new items.
// Translation (step 4) and clustering (step 5) plug in after storing; until then every item is its own cluster.
import { parseFeed, type ParsedItem } from '../../../shared/feed';
import { itemId } from '../../../shared/url';
import { DAILY_TOKEN_CAP } from '../../../shared/ai';
import { fetchFeed } from './fetch';
import type { JsonCall } from './ai';
import { clusterPending, type ClusterOutcome } from './cluster';
import { summarizePending, type Summarize, type SummaryOutcome } from './summarize';

export const RETENTION_MS = 14 * 24 * 3600_000;
const MAX_ITEMS_PER_FEED = 60;
const CRON_SLACK_MS = 60_000; // a run can start a few seconds early; don't skip a 15-minute source because of that
const CLEANUP_EVERY_MS = 24 * 3600_000;
const FETCH_LOG_KEEP_MS = 30 * 24 * 3600_000;

export interface SourceRow {
  id: string;
  name: string;
  topic: string;
  feed_url: string;
  lang: string;
  refresh_min: number;
  etag: string | null;
  last_modified: string | null;
  last_try_at: number | null;
}

export interface NewItem {
  id: string;
  source_id: string;
  topic: string;
  url: string;
  lang: string;
  title: string;
  snippet: string;
  image: string | null;
  published_at: number;
}

export function isDue(s: Pick<SourceRow, 'refresh_min' | 'last_try_at'>, now: number): boolean {
  return s.last_try_at == null || now - s.last_try_at >= s.refresh_min * 60_000 - CRON_SLACK_MS;
}

/** Parsed feed items -> rows to store: dated (missing / future dates become "now"), recent, unique, capped. */
export async function toRows(source: SourceRow, parsed: ParsedItem[], now: number): Promise<NewItem[]> {
  const out = new Map<string, NewItem>();
  for (const p of parsed.slice(0, MAX_ITEMS_PER_FEED)) {
    if (/youtube\.com\/shorts\//.test(p.url)) continue; // YouTube Shorts: not what a channel subscription is for
    const published = p.publishedAt == null ? now : Math.min(p.publishedAt, now);
    if (published < now - RETENTION_MS) continue;
    const id = await itemId(p.url);
    if (out.has(id)) continue;
    out.set(id, {
      id,
      source_id: source.id,
      topic: source.topic,
      url: p.url,
      lang: source.lang,
      title: p.title,
      snippet: p.snippet,
      image: p.image,
      published_at: published,
    });
  }
  return [...out.values()];
}

async function existingIds(db: D1Database, ids: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const r = await db.prepare(`SELECT id FROM items WHERE id IN (${chunk.map(() => '?').join(',')})`).bind(...chunk).all<{ id: string }>();
    for (const row of r.results) found.add(row.id);
  }
  return found;
}

/** Stores items not seen before (by normalized-URL id). Each new item starts as its own cluster. Returns how many were new. */
export async function storeItems(db: D1Database, rows: NewItem[], now: number): Promise<number> {
  if (rows.length === 0) return 0;
  const have = await existingIds(db, rows.map((r) => r.id));
  const fresh = rows.filter((r) => !have.has(r.id));
  if (fresh.length === 0) return 0;
  const stmts: D1PreparedStatement[] = [];
  for (const r of fresh) {
    const clusterId = `c_${r.id}`;
    stmts.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO items (id, source_id, topic, url, lang, title_orig, snippet_orig, image_url, published_at, fetched_at, cluster_id, tr_status, cl_status, sum_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(r.id, r.source_id, r.topic, r.url, r.lang, r.title, r.snippet, r.image, r.published_at, now, clusterId, r.lang === 'en' ? 'pending' : 'none', r.topic === 'videos' ? 'skipped' : 'pending', r.topic === 'videos' ? 'pending' : null),
      db
        .prepare(`INSERT OR IGNORE INTO clusters (id, topic, lead_item_id, size, first_seen, last_seen, method) VALUES (?, ?, ?, 1, ?, ?, 'url')`)
        .bind(clusterId, r.topic, r.id, r.published_at, r.published_at),
    );
  }
  await db.batch(stmts);
  return fresh.length;
}

export interface SourceOutcome {
  source: string;
  status: number | null;
  newItems: number;
  ms: number;
  error: string | null;
}

async function runSource(db: D1Database, s: SourceRow, now: number, fetcher: typeof fetch): Promise<SourceOutcome> {
  const t0 = Date.now();
  const res = await fetchFeed(s.feed_url, s.etag, s.last_modified, fetcher);
  let newItems = 0;
  let error: string | null = null;
  if (res.kind === 'ok') {
    try {
      const parsed = parseFeed(res.body);
      if (parsed.length === 0) error = 'empty feed';
      newItems = await storeItems(db, await toRows(s, parsed, now), now);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  } else if (res.kind === 'error') {
    error = res.error;
  }
  const ms = Date.now() - t0;
  const status = res.status;
  if (error) {
    await db.prepare('UPDATE sources SET last_try_at = ?, last_error = ?, fail_count = fail_count + 1 WHERE id = ?').bind(now, error, s.id).run();
  } else {
    // Keep the validators only from a parsed 200; a 304 keeps the stored ones.
    const etag = res.kind === 'ok' ? res.etag : s.etag;
    const lm = res.kind === 'ok' ? res.lastModified : s.last_modified;
    await db
      .prepare('UPDATE sources SET last_try_at = ?, last_ok_at = ?, last_error = NULL, fail_count = 0, etag = ?, last_modified = ? WHERE id = ?')
      .bind(now, now, etag, lm, s.id)
      .run();
  }
  await db
    .prepare('INSERT INTO fetch_log (run_at, source_id, http_status, new_items, ms, error) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(now, s.id, status, newItems, ms, error)
    .run();
  return { source: s.id, status, newItems, ms, error };
}

/** Deletes items older than 14 days (and their now-empty clusters) once a day; trims the fetch log. */
export async function cleanup(db: D1Database, now: number): Promise<boolean> {
  const last = await db.prepare("SELECT v FROM meta WHERE k = 'last_cleanup'").first<{ v: string }>();
  if (last && now - Number(last.v) < CLEANUP_EVERY_MS) return false;
  const cutoff = now - RETENTION_MS;
  await db.batch([
    db.prepare('DELETE FROM items WHERE published_at < ?').bind(cutoff),
    db.prepare('DELETE FROM clusters WHERE last_seen < ? AND id NOT IN (SELECT cluster_id FROM items WHERE cluster_id IS NOT NULL)').bind(cutoff),
    db.prepare('DELETE FROM fetch_log WHERE run_at < ?').bind(now - FETCH_LOG_KEEP_MS),
    db.prepare('DELETE FROM cluster_log WHERE run_at < ?').bind(cutoff),
    db.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('last_cleanup', ?)").bind(String(now)),
  ]);
  return true;
}

export async function tokensUsedToday(db: D1Database, now: number): Promise<number> {
  const dayStart = now - (now % (24 * 3600_000));
  const r = await db.prepare('SELECT COALESCE(SUM(ai_tokens_in + ai_tokens_out), 0) AS n FROM fetch_log WHERE run_at >= ?').bind(dayStart).first<{ n: number }>();
  return r?.n ?? 0;
}

export interface RunResult {
  sources: SourceOutcome[];
  clusters: ClusterOutcome[] | 'no api key';
  videos: SummaryOutcome[] | 'no gemini key';
}

export async function run(
  db: D1Database,
  now = Date.now(),
  fetcher: typeof fetch = fetch,
  ai: JsonCall | null = null,
  summarize: Summarize | null = null,
): Promise<RunResult> {
  const sources = (
    await db.prepare('SELECT id, name, topic, feed_url, lang, refresh_min, etag, last_modified, last_try_at FROM sources WHERE enabled = 1').all<SourceRow>()
  ).results.filter((s) => isDue(s, now));
  const outcomes = await Promise.all(sources.map((s) => runSource(db, s, now, fetcher)));
  // Clustering: without a key, articles wait (up to 36 hours) and show on their own meanwhile.
  // Clustering (Claude) and video summaries (Gemini) are independent: run them side by side.
  const [clusters, videos] = await Promise.all([
    ai ? clusterPending(db, ai, now, DAILY_TOKEN_CAP - (await tokensUsedToday(db, now))) : Promise.resolve('no api key' as const),
    summarize ? summarizePending(db, summarize, now) : Promise.resolve('no gemini key' as const),
  ]);
  await cleanup(db, now);
  return { sources: outcomes, clusters, videos };
}
