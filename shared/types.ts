import type { Topic } from './topics';

/** One article as the site shows it. Title/snippet are already the Hebrew version when a translation exists. */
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
}

export interface ClusterResponse {
  items: FeedItem[];
}
