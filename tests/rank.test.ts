import { describe, expect, it } from 'vitest';
import { pickTop, storyScore } from '../shared/rank';

const NOW = Date.UTC(2026, 11, 21, 12);
const H = 3600_000;
const st = (id: string, importance: number | null, size: number, ageH: number) => ({ id, importance, size, lastSeen: NOW - ageH * H });

describe('storyScore', () => {
  it('rewards coverage up to 4 sources and decays with age', () => {
    expect(storyScore(st('a', 4, 1, 0), NOW)).toBe(4);
    expect(storyScore(st('a', 4, 3, 0), NOW)).toBeCloseTo(5.2);
    expect(storyScore(st('a', 4, 9, 0), NOW)).toBeCloseTo(5.8);
    expect(storyScore(st('a', 4, 1, 8), NOW)).toBeCloseTo(3);
  });
  it('unrated stories never rank', () => expect(storyScore(st('a', null, 5, 0), NOW)).toBe(-Infinity));
});

describe('pickTop', () => {
  it('a widely covered important story beats a fresh minor one', () => {
    const top = pickTop([st('minor', 2, 1, 0), st('big', 4, 3, 3), st('covered', 3, 2, 1), st('routine', 3, 1, 1)], 'all', NOW);
    // On "הכל" a routine single-source story (importance 3) is not enough; covered by two sources it is.
    expect(top.map((s) => s.id)).toEqual(['big', 'covered']);
  });
  it('quiet hours give fewer stories, not filler', () => {
    expect(pickTop([st('a', 2, 1, 0), st('b', 3, 1, 10)], 'all', NOW)).toEqual([]);
  });
  it('caps the count per tab and ignores stories older than 18 hours', () => {
    const many = Array.from({ length: 10 }, (_, i) => st(`s${i}`, 5, 1, i * 0.1));
    expect(pickTop(many, 'news', NOW)).toHaveLength(5);
    expect(pickTop([st('old', 5, 4, 19)], 'all', NOW)).toEqual([]);
  });
});
