// "החשוב עכשיו": which stories lead a tab. Score = importance (1-5, the highest of the story's articles)
// + a bonus for being covered by several sources, - a penalty for age since the story's latest article.
export const TOP_WINDOW_MS = 18 * 3600_000;

export interface RankInput {
  importance: number | null;
  size: number;
  lastSeen: number;
}

export function storyScore(s: RankInput, now: number): number {
  if (s.importance == null) return -Infinity;
  const coverage = 0.6 * Math.min(s.size - 1, 3); // up to +1.8 for 4+ sources
  const ageH = Math.max(0, now - s.lastSeen) / 3600_000;
  return s.importance + coverage - ageH / 8; // -1 every 8 hours
}

/** How many stories lead each tab, and the least a story needs to get in (quiet hours show fewer, not filler). */
export const TOP_RULES: Record<string, { count: number; minImportance: number; minScore: number }> = {
  all: { count: 7, minImportance: 3, minScore: 3 },
  news: { count: 5, minImportance: 3, minScore: 2.5 },
  economy: { count: 4, minImportance: 3, minScore: 2.5 },
  tech: { count: 3, minImportance: 3, minScore: 2.5 },
  cars: { count: 2, minImportance: 2, minScore: 1.5 },
  videos: { count: 0, minImportance: 6, minScore: Infinity }, // a channel's uploads are already a short, chosen list
};

export function pickTop<T extends RankInput>(stories: T[], tab: string, now: number): T[] {
  const rule = TOP_RULES[tab] ?? TOP_RULES.all!;
  return stories
    .filter((s) => now - s.lastSeen <= TOP_WINDOW_MS && (s.importance ?? 0) >= rule.minImportance)
    .map((s) => ({ s, score: storyScore(s, now) }))
    .filter((x) => x.score >= rule.minScore)
    .sort((a, b) => b.score - a.score || b.s.lastSeen - a.s.lastSeen)
    .slice(0, rule.count)
    .map((x) => x.s);
}
