import type { ClusterResponse, FeedResponse } from '../../shared/types';
import type { TopicFilter } from '../../shared/topics';

async function get<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as T;
}

export const fetchFeed = (topic: TopicFilter, cursor?: string | null, fresh = false) =>
  get<FeedResponse>(`/api/feed?topic=${topic}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}${fresh ? `&t=${Date.now()}` : ''}`);

export const fetchCluster = (id: string) => get<ClusterResponse>(`/api/cluster/${encodeURIComponent(id)}`);
