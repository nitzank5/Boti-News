export const TOPICS = [
  { id: 'news', label: 'חדשות' },
  { id: 'economy', label: 'כלכלה' },
  { id: 'tech', label: 'AI וטק' },
  { id: 'cars', label: 'רכב' },
  { id: 'videos', label: 'סרטונים' },
] as const;

/** Topics whose articles are grouped and rated by AI. Videos are one per channel post: nothing to group. */
export const CLUSTERED_TOPICS: readonly Topic[] = ['news', 'economy', 'tech', 'cars'];

export type Topic = (typeof TOPICS)[number]['id'];
export type TopicFilter = Topic | 'all';

export const isTopic = (s: string | null): s is Topic => TOPICS.some((t) => t.id === s);
