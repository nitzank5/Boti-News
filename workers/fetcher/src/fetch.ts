// Fetching one feed: conditional GET (ETag / Last-Modified), 10 s timeout, fixed User-Agent.
export const USER_AGENT = 'Mozilla/5.0 (compatible; BotiNews/1.0; personal RSS reader)';
export const TIMEOUT_MS = 10_000;

export type FetchResult =
  | { kind: 'ok'; status: number; body: string; etag: string | null; lastModified: string | null }
  | { kind: 'not-modified'; status: 304 }
  | { kind: 'error'; status: number | null; error: string };

export async function fetchFeed(url: string, etag: string | null, lastModified: string | null, fetcher: typeof fetch = fetch): Promise<FetchResult> {
  const headers: Record<string, string> = {
    'User-Agent': USER_AGENT,
    Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
    'Accept-Language': 'he-IL,he;q=0.9,en;q=0.8',
  };
  if (etag) headers['If-None-Match'] = etag;
  if (lastModified) headers['If-Modified-Since'] = lastModified;
  try {
    const res = await fetcher(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status === 304) return { kind: 'not-modified', status: 304 };
    if (!res.ok) return { kind: 'error', status: res.status, error: `HTTP ${res.status}` };
    return { kind: 'ok', status: res.status, body: await res.text(), etag: res.headers.get('etag'), lastModified: res.headers.get('last-modified') };
  } catch (e) {
    const name = e instanceof Error ? e.name : '';
    return { kind: 'error', status: null, error: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : String(e instanceof Error ? e.message : e).slice(0, 200) };
  }
}
