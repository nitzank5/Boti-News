import { describe, expect, it } from 'vitest';
import { isDue, toRows, RETENTION_MS, type SourceRow } from '../workers/fetcher/src/pipeline';

const src: SourceRow = { id: 's', name: 'S', topic: 'news', feed_url: '', lang: 'en', refresh_min: 15, etag: null, last_modified: null, last_try_at: null };
const NOW = Date.UTC(2026, 11, 16, 12);

describe('isDue', () => {
  it('never fetched -> due', () => expect(isDue(src, NOW)).toBe(true));
  it('15-minute source tried 14.5 minutes ago (cron jitter) -> due', () => expect(isDue({ ...src, last_try_at: NOW - 14.5 * 60_000 }, NOW)).toBe(true));
  it('60-minute source tried 15 minutes ago -> not due', () => expect(isDue({ ...src, refresh_min: 60, last_try_at: NOW - 15 * 60_000 }, NOW)).toBe(false));
});

describe('toRows', () => {
  it('drops old items, clamps future dates, dedupes by URL, marks lang', async () => {
    const rows = await toRows(
      src,
      [
        { title: 'a', url: 'https://x.com/a', snippet: '', image: null, publishedAt: NOW + 3600_000 },
        { title: 'a again', url: 'https://x.com/a?utm_source=rss', snippet: '', image: null, publishedAt: NOW },
        { title: 'old', url: 'https://x.com/old', snippet: '', image: null, publishedAt: NOW - RETENTION_MS - 1 },
        { title: 'undated', url: 'https://x.com/u', snippet: '', image: null, publishedAt: null },
      ],
      NOW,
    );
    expect(rows.map((r) => r.title)).toEqual(['a', 'undated']);
    expect(rows[0].published_at).toBe(NOW);
    expect(rows[1].published_at).toBe(NOW);
    expect(rows[0].lang).toBe('en');
  });
});
