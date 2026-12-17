// GET /api/status — health of every source, the fetcher Worker, AI usage/cost and recent clustering decisions.
import { AI_MODEL, DAILY_TOKEN_CAP, costUsd } from '../../shared/ai';
import type { AiDay, ClusterDecision, Health, SourceStatus, StatusResponse } from '../../shared/types';
import { json, noDb, type Env } from '../_lib/db';

const DAY = 24 * 3600_000;

/** Red after 5 failures in a row; amber after any failure or when no success for 3 refresh periods (at least an hour). */
export function sourceHealth(s: { enabled: boolean; failCount: number; lastOkAt: number | null; refreshMin: number }, now: number): Health {
  if (!s.enabled) return 'warn';
  if (s.failCount >= 5) return 'error';
  const staleAfter = Math.max(3 * s.refreshMin, 60) * 60_000;
  if (s.failCount > 0 || s.lastOkAt == null || now - s.lastOkAt > staleAfter) return 'warn';
  return 'ok';
}

const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  if (!env.DB) return noDb();
  const db = env.DB;
  const now = Date.now();
  const todayStart = now - (now % DAY);
  const weekStart = todayStart - 6 * DAY;

  const [sources, lastRun, aiRows, aiErr, counts, groups, decisions] = await db.batch([
    db.prepare(
      `SELECT s.id, s.name, s.topic, s.enabled, s.refresh_min, s.last_ok_at, s.last_try_at, s.last_error, s.fail_count,
              (SELECT count(*) FROM items i WHERE i.source_id = s.id AND i.published_at >= ?) AS items_24h,
              (SELECT max(published_at) FROM items i WHERE i.source_id = s.id) AS last_item_at
       FROM sources s ORDER BY CASE s.topic WHEN 'news' THEN 1 WHEN 'economy' THEN 2 WHEN 'tech' THEN 3 ELSE 4 END, s.name`,
    ).bind(now - DAY),
    db.prepare('SELECT max(run_at) AS t FROM fetch_log'),
    db.prepare(
      `SELECT date(run_at / 1000, 'unixepoch') AS day, count(*) AS calls, sum(error IS NOT NULL) AS errors,
              sum(ai_tokens_in) AS tin, sum(ai_tokens_out) AS tout
       FROM fetch_log WHERE task != 'fetch' AND run_at >= ? GROUP BY day ORDER BY day DESC`,
    ).bind(weekStart),
    db.prepare(`SELECT run_at, source_id, error FROM fetch_log f WHERE task != 'fetch' AND error IS NOT NULL
         AND run_at > coalesce((SELECT max(run_at) FROM fetch_log WHERE task != 'fetch' AND error IS NULL AND source_id = f.source_id), 0)
       ORDER BY id DESC LIMIT 1`),
    db.prepare('SELECT cl_status, count(*) AS n FROM items GROUP BY cl_status'),
    db.prepare('SELECT count(*) AS n FROM clusters WHERE size > 1 AND last_seen >= ?').bind(now - DAY),
    db.prepare(
      `SELECT l.run_at, l.decision, l.reason, l.asked, l.cluster_id,
              COALESCE(i.title_he, i.title_orig) AS title, i.url, s.name AS source,
              COALESCE(lead.title_he, lead.title_orig) AS lead_title, c.size
       FROM cluster_log l
       JOIN items i ON i.id = l.item_id JOIN sources s ON s.id = i.source_id
       LEFT JOIN clusters c ON c.id = l.cluster_id LEFT JOIN items lead ON lead.id = c.lead_item_id
       WHERE l.decision != 'new' ORDER BY l.id DESC LIMIT 60`,
    ),
  ]);

  type SrcRow = { id: string; name: string; topic: string; enabled: number; refresh_min: number; last_ok_at: number | null; last_try_at: number | null; last_error: string | null; fail_count: number; items_24h: number; last_item_at: number | null };
  const src: SourceStatus[] = (sources.results as SrcRow[]).map((r) => {
    const s = { enabled: !!r.enabled, failCount: r.fail_count, lastOkAt: r.last_ok_at, refreshMin: r.refresh_min };
    return {
      id: r.id, name: r.name, topic: r.topic, enabled: s.enabled, refreshMin: r.refresh_min,
      lastOkAt: r.last_ok_at, lastTryAt: r.last_try_at, lastError: r.last_error, failCount: r.fail_count,
      items24h: r.items_24h, lastItemAt: r.last_item_at, health: sourceHealth(s, now),
    };
  });

  const lastRunAt = (lastRun.results[0] as { t: number | null } | undefined)?.t ?? null;
  // The cron runs every 15 minutes; allow one missed run before turning red.
  const workerHealth: Health = lastRunAt == null ? 'error' : now - lastRunAt > 35 * 60_000 ? 'error' : now - lastRunAt > 20 * 60_000 ? 'warn' : 'ok';

  const byDay = new Map<string, AiDay>();
  for (const r of aiRows.results as { day: string; calls: number; errors: number; tin: number; tout: number }[]) {
    byDay.set(r.day, { day: r.day, calls: r.calls, errors: r.errors, tokensIn: r.tin, tokensOut: r.tout, costUsd: costUsd(r.tin, r.tout) });
  }
  const days: AiDay[] = Array.from({ length: 7 }, (_, k) => {
    const d = dayKey(todayStart - k * DAY);
    return byDay.get(d) ?? { day: d, calls: 0, errors: 0, tokensIn: 0, tokensOut: 0, costUsd: 0 };
  });
  const e = aiErr.results[0] as { run_at: number; source_id: string; error: string } | undefined;

  const c: Record<string, number> = {};
  for (const r of counts.results as { cl_status: string; n: number }[]) c[r.cl_status] = r.n;

  type DecRow = { run_at: number; decision: ClusterDecision['decision']; reason: string | null; asked: string | null; cluster_id: string; title: string; url: string; source: string; lead_title: string | null; size: number | null };
  const body: StatusResponse = {
    now,
    worker: { lastRunAt, health: workerHealth },
    sources: src,
    ai: {
      model: AI_MODEL,
      hasRun: byDay.size > 0,
      cap: DAILY_TOKEN_CAP,
      today: days[0],
      days,
      lastError: e ? { at: e.run_at, topic: e.source_id.replace(/^topic:/, ''), error: e.error } : null,
    },
    clustering: {
      counts: c,
      groups24h: (groups.results[0] as { n: number } | undefined)?.n ?? 0,
      decisions: (decisions.results as DecRow[]).map((r) => ({
        at: r.run_at, decision: r.decision, reason: r.reason, asked: r.asked,
        item: { title: r.title, source: r.source, url: r.url },
        cluster: { id: r.cluster_id, leadTitle: r.lead_title, size: r.size },
      })),
    },
  };
  return json(body);
};
