import { describe, expect, it } from 'vitest';
import { buildPrompt, planClusters, MAX_CLUSTER_SIZE, type Candidate, type PendingItem } from '../workers/fetcher/src/cluster';

const T = Date.UTC(2026, 11, 17, 8);
const item = (id: string, source: string, minutes: number): PendingItem => ({
  id, source_id: source, source_name: source, title: `title ${id}`, snippet: 'snippet', published_at: T + minutes * 60_000, cluster_id: `c_${id}`,
});
const cand = (id: string, sources: string[]): Candidate => ({
  id, title: `lead ${id}`, members: sources.map((s, k) => ({ id: `${id}_${k}`, source_id: s, source_name: s, published_at: T - 3600_000 })),
});

describe('planClusters', () => {
  it('joins an existing cluster', () => {
    const p = planClusters([item('a', 'ynet', 1)], [cand('c_x', ['walla'])], [{ item_id: 'a', cluster: 'c_x', reason: 'same event' }]);
    expect(p.moves).toEqual([{ itemId: 'a', from: 'c_a', to: 'c_x' }]);
    expect(p.decisions[0].decision).toBe('join');
  });

  it('rejects a join when the source is already in the cluster', () => {
    const p = planClusters([item('a', 'ynet', 1)], [cand('c_x', ['ynet'])], [{ item_id: 'a', cluster: 'c_x', reason: '' }]);
    expect(p.moves).toEqual([]);
    expect(p.decisions[0]).toMatchObject({ decision: 'rejected', clusterId: 'c_a', reason: 'source already in cluster' });
  });

  it('rejects a join into a full cluster', () => {
    const full = cand('c_x', Array.from({ length: MAX_CLUSTER_SIZE }, (_, k) => `s${k}`));
    const p = planClusters([item('a', 'ynet', 1)], [full], [{ item_id: 'a', cluster: 'c_x', reason: '' }]);
    expect(p.moves).toEqual([]);
  });

  it('ignores cluster ids that were not offered (hallucinated)', () => {
    const p = planClusters([item('a', 'ynet', 1)], [], [{ item_id: 'a', cluster: 'c_nope', reason: '' }]);
    expect(p.moves).toEqual([]);
    expect(p.decisions[0].decision).toBe('rejected');
  });

  it('new group: the earliest article hosts it; same source cannot join twice', () => {
    const items = [item('b', 'walla', 5), item('a', 'ynet', 1), item('c', 'ynet', 9)];
    const p = planClusters(items, [], [
      { item_id: 'a', cluster: 'new:Strike', reason: '' },
      { item_id: 'b', cluster: 'new:strike', reason: '' },
      { item_id: 'c', cluster: 'new:strike', reason: '' },
    ]);
    expect(p.moves).toEqual([{ itemId: 'b', from: 'c_b', to: 'c_a' }]);
    expect(p.decisions.find((d) => d.itemId === 'c')?.decision).toBe('rejected');
  });

  it('an article without an answer stays alone', () => {
    const p = planClusters([item('a', 'ynet', 1)], [cand('c_x', ['walla'])], []);
    expect(p.moves).toEqual([]);
    expect(p.decisions[0]).toMatchObject({ decision: 'new', clusterId: 'c_a' });
  });

  it('two joins into the same cluster count toward the size and source rules', () => {
    const p = planClusters(
      [item('a', 'ynet', 1), item('b', 'ynet', 2), item('c', 'maariv', 3)],
      [cand('c_x', ['walla'])],
      ['a', 'b', 'c'].map((id) => ({ item_id: id, cluster: 'c_x', reason: '' })),
    );
    expect(p.moves.map((m) => m.itemId)).toEqual(['a', 'c']);
  });
});

describe('buildPrompt', () => {
  it('lists clusters with their sources and new articles with their ids', () => {
    const s = buildPrompt('news', [item('a', 'ynet', 1)], [cand('c_x', ['walla', 'maariv'])]);
    expect(s).toContain('[c_x] sources: walla, maariv | lead c_x');
    expect(s).toContain('[a] source: ynet | title a — snippet');
  });
});

describe('clusterPending error handling', () => {
  it('account errors (e.g. no credit) do not use up attempts', async () => {
    const { clusterPending } = await import('../workers/fetcher/src/cluster');
    const { AiError } = await import('../workers/fetcher/src/ai');
    const runs: string[] = [];
    const stmt = (sql: string) => ({
      bind: () => stmt(sql),
      run: async () => (runs.push(sql), {}),
      all: async () => ({ results: /cl_status = 'pending' AND i.topic = \? AND/.test(sql) ? [item('a', 'ynet', 1)] : [] }),
    });
    const db = { prepare: stmt } as unknown as D1Database;
    const ai = async () => {
      throw new AiError('API credit balance is too low', 0, 0, false);
    };
    const out = await clusterPending(db, ai as never, T, 1000);
    expect(out[0].error).toMatch(/credit/);
    expect(runs.some((s) => s.includes('cl_attempts = cl_attempts + 1'))).toBe(false);
  });
});

describe('opinion pieces', () => {
  it('never join a cluster, and their kind is recorded', () => {
    const p = planClusters(
      [item('a', 'ynet', 1), item('b', 'walla', 2)],
      [cand('c_x', ['globes'])],
      [
        { item_id: 'a', kind: 'opinion', importance: 3, cluster: 'c_x', reason: '' },
        { item_id: 'b', kind: 'news', importance: 9, cluster: 'c_x', reason: 'same event' },
      ],
    );
    expect(p.moves).toEqual([{ itemId: 'b', from: 'c_b', to: 'c_x' }]);
    expect(p.tags).toEqual([
      { itemId: 'a', kind: 'opinion', importance: 3 },
      { itemId: 'b', kind: 'news', importance: null }, // out of range: ignored
    ]);
  });
});
