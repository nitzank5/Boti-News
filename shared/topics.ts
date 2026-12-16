export const TOPICS = [
  { id: 'news', label: 'חדשות' },
  { id: 'economy', label: 'כלכלה' },
  { id: 'tech', label: 'AI וטק' },
  { id: 'cars', label: 'רכב' },
] as const;

export type Topic = (typeof TOPICS)[number]['id'];
export type TopicFilter = Topic | 'all';

export const isTopic = (s: string | null): s is Topic => TOPICS.some((t) => t.id === s);
