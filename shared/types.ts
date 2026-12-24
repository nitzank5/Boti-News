import type { Topic } from './topics';

/** One article as the site shows it. Title/snippet are already the Hebrew version when a translation exists. */
/** Gemini's Hebrew summary of a YouTube video. */
export interface VideoSummary {
  text: string;
  points: string[];
}

export interface FeedItem {
  id: string;
  url: string;
  source: string; // display name, e.g. 'ynet'
  topic: Topic;
  title: string;
  snippet: string;
  image: string | null;
  publishedAt: number; // ms
  translated: boolean;
  lang: 'he' | 'en';
  summary?: VideoSummary | null; // videos only
  summaryPending?: boolean; // videos only: a summary is on its way
}

/** A cluster as one card: the lead article plus how many more sources covered the same event. */
export interface FeedCard {
  clusterId: string;
  lastSeen: number; // ms; feed order
  size: number;
  lead: FeedItem;
  otherSources: string[];
}

export interface FeedResponse {
  cards: FeedCard[];
  nextCursor: string | null;
  top?: FeedCard[]; // first page only: the stories that lead the tab
}

export interface ClusterResponse {
  items: FeedItem[];
}

export type Health = 'ok' | 'warn' | 'error';

export interface SourceStatus {
  id: string;
  name: string;
  topic: string;
  enabled: boolean;
  refreshMin: number;
  lastOkAt: number | null;
  lastTryAt: number | null;
  lastError: string | null;
  failCount: number;
  items24h: number;
  lastItemAt: number | null;
  health: Health;
}

export interface AiDay {
  day: string; // YYYY-MM-DD (UTC)
  calls: number;
  errors: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
}

export interface ClusterDecision {
  at: number;
  decision: 'join' | 'new' | 'rejected';
  reason: string | null;
  asked: string | null;
  item: { title: string; source: string; url: string };
  cluster: { id: string; leadTitle: string | null; size: number | null };
}

export interface StatusResponse {
  now: number;
  worker: { lastRunAt: number | null; health: Health };
  sources: SourceStatus[];
  ai: {
    model: string;
    hasRun: boolean;
    cap: number;
    today: AiDay;
    days: AiDay[]; // last 7 UTC days, newest first
    lastError: { at: number; topic: string; error: string } | null;
  };
  clustering: {
    counts: Record<string, number>; // by cl_status
    groups24h: number; // clusters with 2+ articles that changed in 24h
    decisions: ClusterDecision[]; // recent joins and rejections
  };
}

export interface AdminSource {
  id: string;
  name: string;
  topic: string;
  feedUrl: string;
  lang: string;
  refreshMin: number;
  enabled: boolean;
  lastOkAt: number | null;
  lastError: string | null;
  failCount: number;
  perDay: number; // articles per day, last 7 days
  dupShare: number; // 0..1: articles hidden inside another source's group
  opinionShare: number; // 0..1: articles tagged as opinion (hidden)
}
