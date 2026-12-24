// D1 "boti-news", bound as DB (wrangler.toml / Pages settings). The schema lives in migrations/.
import type { FeedItem, VideoSummary } from '../../shared/types';
import type { Topic } from '../../shared/topics';

export interface Env {
  DB?: D1Database;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
}

export const json = (body: unknown, status = 200, maxAge = 0) =>
  Response.json(body, { status, headers: { 'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store' } });

export const noDb = () => json({ error: 'storage not configured' }, 503);

export interface ItemRow {
  id: string;
  url: string;
  topic: string;
  lang: string;
  title_orig: string;
  snippet_orig: string;
  title_he: string | null;
  snippet_he: string | null;
  image_url: string | null;
  published_at: number;
  source_name: string;
  summary: string | null;
  sum_status: string | null;
}

export const ITEM_COLUMNS =
  'i.id, i.url, i.topic, i.lang, i.title_orig, i.snippet_orig, i.title_he, i.snippet_he, i.image_url, i.published_at, s.name AS source_name, i.summary, i.sum_status';

function parseSummary(raw: string | null): VideoSummary | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as VideoSummary;
    return typeof o.text === 'string' ? { text: o.text, points: Array.isArray(o.points) ? o.points : [] } : null;
  } catch {
    return null;
  }
}

export function toFeedItem(r: ItemRow): FeedItem {
  const translated = !!r.title_he;
  return {
    id: r.id,
    url: r.url,
    source: r.source_name,
    topic: r.topic as Topic,
    title: r.title_he || r.title_orig,
    snippet: (translated ? r.snippet_he : null) || r.snippet_orig,
    image: r.image_url,
    publishedAt: r.published_at,
    translated,
    lang: r.lang === 'en' ? 'en' : 'he',
    ...(r.topic === 'videos' ? { summary: parseSummary(r.summary), summaryPending: r.sum_status === 'pending' } : {}),
  };
}
