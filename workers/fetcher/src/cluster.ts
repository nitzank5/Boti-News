// Step 5: conservative clustering. One AI call per topic: each new article joins an existing cluster
// from the last 36 hours, or starts a new one. Code enforces the hard rules (no two articles from the
// same source, at most 8 per cluster, only clusters that were offered). On any AI failure every
// article simply stays on its own: the feed never waits for AI.
import { CLUSTERED_TOPICS } from '../../../shared/topics';
import { AiError, type JsonCall } from './ai';

export const CLUSTER_WINDOW_MS = 36 * 3600_000;
export const MAX_CLUSTER_SIZE = 8;
const MAX_BATCH = 40;
const MAX_CANDIDATES = 200;
const MAX_ATTEMPTS = 3;
const SNIPPET_CHARS = 200;

export interface PendingItem {
  id: string;
  source_id: string;
  source_name: string;
  title: string;
  snippet: string;
  published_at: number;
  cluster_id: string;
}

export interface Member {
  id: string;
  source_id: string;
  source_name: string;
  published_at: number;
}

export interface Candidate {
  id: string;
  title: string; // lead title
  members: Member[];
}

export interface Assignment {
  item_id: string;
  kind?: 'news' | 'opinion';
  importance?: number;
  cluster: string; // an existing cluster id, or "new:<label>"
  reason: string;
}

export const ASSIGNMENTS_SCHEMA = {
  type: 'object',
  properties: {
    assignments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          item_id: { type: 'string' },
          kind: { type: 'string', enum: ['news', 'opinion'] },
          importance: { type: 'integer', enum: [1, 2, 3, 4, 5] },
          cluster: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['item_id', 'kind', 'importance', 'cluster', 'reason'],
        additionalProperties: false,
      },
    },
  },
  required: ['assignments'],
  additionalProperties: false,
} as const;

export const SYSTEM = `You group news articles that report the same specific event, for a personal news feed in Israel.

For each NEW article, decide one of:
- join an EXISTING cluster: answer with that cluster's id exactly, or
- start a new group: answer "new:<short label>". NEW articles that report the same event as each other get the SAME label.

Work in two passes:
1. Compare the NEW articles with each other. Outlets often publish the same story within hours of each other, so look for pairs from different sources about the same incident. Give each such set one shared label.
2. For each set (or single article), check whether an EXISTING cluster already covers that event. If so, join it.

What counts as the same event:
- The same incident, decision, ruling, announcement or report, even when the outlets word it differently, stress different details, quote different people or give different figures. A court ordering Hezbollah to pay damages to the Majdal Shams victims is one event whether one outlet says 218 million shekels and another 195 million. A daycare owner charged with abusing toddlers is one event whether one headline leads with the charges and another with how she lured the children.
- Not the same event: sharing only a topic, a person, a company or a place. "Bank of Israel cut the interest rate" and "inflation forecast for 2027" stay separate. A later development (a reaction, a ruling, a vote, an interview with someone involved) is a separate event, unless it is just another outlet's report of that same development. An opinion column or analysis piece stays on its own.
- If you genuinely cannot tell whether two articles describe the same incident, keep them separate.

Kind: for every NEW article also give kind:
- "opinion": an opinion column, op-ed, personal essay or commentary whose point is the writer's view (often a short rhetorical or poetic title of two to four words with no news in it, or the writer's name after "|" or "/"). Analysis that mainly argues a position is opinion too.
- "news": everything else, including reports, interviews, explainers and live updates.
An opinion article always starts its own new: group and never joins a cluster.

Importance: for every NEW article also give importance 1-5: how much the event matters to a reader in Israel who wants to know what is happening, regardless of how dramatic the headline is.
- 5: a major event: war or major security escalation, mass casualties, the government falls or a historic national decision, a market crash or a central-bank shock, a breakthrough that changes an entire industry.
- 4: significant news: a meaningful government, court or Knesset decision; a serious security incident; a big economic move (interest rates, major deal or layoffs at a leading company); a major AI or tech launch from a leading company.
- 3: noteworthy but routine: day-to-day politics, a notable crime or accident, company results, an ordinary product launch.
- 2: minor: local stories, niche industry items, consumer tips, follow-ups that add little.
- 1: trivia: viral videos, celebrity, curiosities, promotional or evergreen pieces.
Rate the event, not the writing. Opinion pieces get the importance of the issue they discuss, but they are hidden anyway.
Recurring updates are 2 unless something exceptional happened: daily market wraps (Asia, Wall Street, Tel Aviv opening or closing, "מצב השווקים"), weather forecasts, traffic and road-closure maps, previews of scheduled events ("everything you need to know before..."). An exceptional market move (a broad drop or jump of 3% or more) is 4.

Hard rules:
- Never put an article into a cluster that already lists the article's own source, and never give two NEW articles from the same source the same new: label.
- Articles may be in Hebrew or English. Compare meaning, not wording.
- Return exactly one assignment for every NEW article, with its id exactly as given. reason: at most 12 words, in English.`;

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

export function buildPrompt(topic: string, items: PendingItem[], candidates: Candidate[]): string {
  const lines = [`Topic: ${topic}`, '', 'EXISTING CLUSTERS (last 36 hours):'];
  if (candidates.length === 0) lines.push('(none)');
  for (const c of candidates) {
    const sources = [...new Set(c.members.map((m) => m.source_name))].join(', ');
    lines.push(`[${c.id}] sources: ${sources} | ${oneLine(c.title)}`);
  }
  lines.push('', 'NEW ARTICLES:');
  for (const i of items) {
    const snippet = oneLine(i.snippet).slice(0, SNIPPET_CHARS);
    lines.push(`[${i.id}] source: ${i.source_name} | ${oneLine(i.title)}${snippet ? ` — ${snippet}` : ''}`);
  }
  return lines.join('\n');
}

export interface Decision {
  itemId: string;
  clusterId: string; // where the item ends up
  decision: 'join' | 'new' | 'rejected';
  asked: string | null;
  reason: string;
}

export interface Plan {
  moves: { itemId: string; from: string; to: string }[];
  tags: { itemId: string; kind: 'news' | 'opinion' | null; importance: number | null }[];
  decisions: Decision[];
}

/** Turns the model's answers into moves, enforcing the hard rules in code. */
export function planClusters(items: PendingItem[], candidates: Candidate[], assignments: Assignment[]): Plan {
  const clusters = new Map<string, Member[]>(candidates.map((c) => [c.id, [...c.members]]));
  const byItem = new Map<string, Assignment>();
  for (const a of assignments) if (!byItem.has(a.item_id)) byItem.set(a.item_id, a);

  const moves: Plan['moves'] = [];
  const decisions: Decision[] = [];
  const ordered = [...items].sort((a, b) => a.published_at - b.published_at || a.id.localeCompare(b.id));
  const asMember = (i: PendingItem): Member => ({ id: i.id, source_id: i.source_id, source_name: i.source_name, published_at: i.published_at });
  const canJoin = (members: Member[], i: PendingItem): string | null => {
    if (members.length >= MAX_CLUSTER_SIZE) return 'cluster full';
    if (members.some((m) => m.source_id === i.source_id)) return 'source already in cluster';
    return null;
  };

  // 1) Joins into existing clusters.
  const groups = new Map<string, PendingItem[]>();
  for (const i of ordered) {
    const a = byItem.get(i.id);
    const target = a?.kind === 'opinion' ? `new:opinion-${i.id}` : (a?.cluster.trim() ?? '');
    const reason = oneLine(a?.reason ?? '').slice(0, 200);
    if (target.startsWith('new:')) {
      const label = target.slice(4).trim().toLowerCase() || i.id;
      groups.set(label, [...(groups.get(label) ?? []), i]);
      continue;
    }
    const members = clusters.get(target);
    if (!a || !members) {
      decisions.push({ itemId: i.id, clusterId: i.cluster_id, decision: a ? 'rejected' : 'new', asked: a?.cluster ?? null, reason: a ? 'unknown cluster id' : 'no answer for item' });
      continue;
    }
    const why = canJoin(members, i);
    if (why) {
      decisions.push({ itemId: i.id, clusterId: i.cluster_id, decision: 'rejected', asked: target, reason: why });
      continue;
    }
    members.push(asMember(i));
    moves.push({ itemId: i.id, from: i.cluster_id, to: target });
    decisions.push({ itemId: i.id, clusterId: target, decision: 'join', asked: target, reason });
  }

  // 2) New groups: the earliest article hosts the group in its own cluster.
  for (const [label, group] of groups) {
    const [host, ...rest] = group;
    const members = [asMember(host)];
    decisions.push({ itemId: host.id, clusterId: host.cluster_id, decision: 'new', asked: `new:${label}`, reason: oneLine(byItem.get(host.id)?.reason ?? '').slice(0, 200) });
    for (const i of rest) {
      const why = canJoin(members, i);
      if (why) {
        decisions.push({ itemId: i.id, clusterId: i.cluster_id, decision: 'rejected', asked: `new:${label}`, reason: why });
        continue;
      }
      members.push(asMember(i));
      moves.push({ itemId: i.id, from: i.cluster_id, to: host.cluster_id });
      decisions.push({ itemId: i.id, clusterId: host.cluster_id, decision: 'join', asked: `new:${label}`, reason: oneLine(byItem.get(i.id)?.reason ?? '').slice(0, 200) });
    }
  }
  const tags: Plan['tags'] = [];
  for (const i of ordered) {
    const a = byItem.get(i.id);
    const kind = a?.kind === 'news' || a?.kind === 'opinion' ? a.kind : null;
    const imp = Number.isInteger(a?.importance) && a!.importance! >= 1 && a!.importance! <= 5 ? a!.importance! : null;
    if (kind || imp) tags.push({ itemId: i.id, kind, importance: imp });
  }
  return { moves, tags, decisions };
}

async function loadPending(db: D1Database, topic: string, now: number): Promise<PendingItem[]> {
  return (
    await db
      .prepare(
        `SELECT i.id, i.source_id, s.name AS source_name, COALESCE(i.title_he, i.title_orig) AS title,
                COALESCE(i.snippet_he, i.snippet_orig) AS snippet, i.published_at, i.cluster_id
         FROM items i JOIN sources s ON s.id = i.source_id
         WHERE i.cl_status = 'pending' AND i.topic = ? AND i.published_at >= ?
         ORDER BY i.published_at LIMIT ?`,
      )
      .bind(topic, now - CLUSTER_WINDOW_MS, MAX_BATCH)
      .all<PendingItem>()
  ).results;
}

/** Open clusters of the topic: recent, not full, and with at least one already-clustered article. */
async function loadCandidates(db: D1Database, topic: string, now: number): Promise<Candidate[]> {
  const rows = (
    await db
      .prepare(
        `SELECT c.id AS cid, COALESCE(l.title_he, l.title_orig) AS lead_title, m.id, m.source_id, s.name AS source_name, m.published_at
         FROM clusters c
         JOIN items l ON l.id = c.lead_item_id
         JOIN items m ON m.cluster_id = c.id
         JOIN sources s ON s.id = m.source_id
         WHERE c.id IN (
           SELECT c2.id FROM clusters c2
           WHERE c2.topic = ? AND c2.last_seen >= ? AND c2.size < ?
             AND EXISTS (SELECT 1 FROM items x WHERE x.cluster_id = c2.id AND x.cl_status != 'pending')
           ORDER BY c2.last_seen DESC LIMIT ?
         )
         ORDER BY c.last_seen DESC, m.published_at`,
      )
      .bind(topic, now - CLUSTER_WINDOW_MS, MAX_CLUSTER_SIZE, MAX_CANDIDATES)
      .all<{ cid: string; lead_title: string } & Member>()
  ).results;
  const out = new Map<string, Candidate>();
  for (const r of rows) {
    const c = out.get(r.cid) ?? { id: r.cid, title: r.lead_title, members: [] };
    c.members.push({ id: r.id, source_id: r.source_id, source_name: r.source_name, published_at: r.published_at });
    out.set(r.cid, c);
  }
  return [...out.values()];
}

async function applyPlan(db: D1Database, items: PendingItem[], plan: Plan, now: number): Promise<void> {
  const stmts: D1PreparedStatement[] = [];
  for (const m of plan.moves) stmts.push(db.prepare('UPDATE items SET cluster_id = ? WHERE id = ?').bind(m.to, m.itemId));
  for (const i of items) stmts.push(db.prepare("UPDATE items SET cl_status = 'done', cl_attempts = cl_attempts + 1 WHERE id = ?").bind(i.id));
  for (const t of plan.tags)
    stmts.push(db.prepare('UPDATE items SET kind = coalesce(?, kind), importance = coalesce(?, importance) WHERE id = ?').bind(t.kind, t.importance, t.itemId));
  const touched = [...new Set(plan.moves.flatMap((m) => [m.from, m.to]))];
  if (touched.length) {
    const ph = touched.map(() => '?').join(',');
    stmts.push(db.prepare(`DELETE FROM clusters WHERE id IN (${ph}) AND NOT EXISTS (SELECT 1 FROM items WHERE cluster_id = clusters.id)`).bind(...touched));
    stmts.push(
      db
        .prepare(
          `UPDATE clusters SET
             size = (SELECT count(*) FROM items WHERE cluster_id = clusters.id),
             first_seen = (SELECT min(published_at) FROM items WHERE cluster_id = clusters.id),
             last_seen = (SELECT max(published_at) FROM items WHERE cluster_id = clusters.id),
             lead_item_id = (SELECT id FROM items WHERE cluster_id = clusters.id ORDER BY published_at, id LIMIT 1),
             method = CASE WHEN (SELECT count(*) FROM items WHERE cluster_id = clusters.id) > 1 THEN 'ai' ELSE method END
           WHERE id IN (${ph})`,
        )
        .bind(...touched),
    );
  }
  for (const d of plan.decisions) {
    stmts.push(
      db
        .prepare('INSERT INTO cluster_log (run_at, item_id, cluster_id, decision, asked, reason) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(now, d.itemId, d.clusterId, d.decision, d.asked, d.reason),
    );
  }
  await db.batch(stmts);
}

export interface ClusterOutcome {
  topic: string;
  items: number;
  joined: number;
  error: string | null;
}

/** Clusters pending articles of every topic. `budgetLeft` = tokens still allowed today. */
export async function clusterPending(db: D1Database, ai: JsonCall, now: number, budgetLeft: number): Promise<ClusterOutcome[]> {
  await db.prepare("UPDATE items SET cl_status = 'skipped' WHERE cl_status = 'pending' AND published_at < ?").bind(now - CLUSTER_WINDOW_MS).run();
  const out: ClusterOutcome[] = [];
  for (const topic of CLUSTERED_TOPICS) {
    const items = await loadPending(db, topic, now);
    if (items.length === 0) continue;
    if (budgetLeft <= 0) {
      out.push({ topic, items: items.length, joined: 0, error: 'daily token cap reached' });
      continue;
    }
    const candidates = await loadCandidates(db, topic, now);
    const t0 = Date.now();
    let tokensIn = 0;
    let tokensOut = 0;
    let error: string | null = null;
    let joined = 0;
    try {
      const r = await ai<{ assignments: Assignment[] }>(SYSTEM, buildPrompt(topic, items, candidates), ASSIGNMENTS_SCHEMA);
      tokensIn = r.tokensIn;
      tokensOut = r.tokensOut;
      const plan = planClusters(items, candidates, Array.isArray(r.data?.assignments) ? r.data.assignments : []);
      await applyPlan(db, items, plan, now);
      joined = plan.moves.length;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      if (e instanceof AiError) {
        tokensIn = e.tokensIn;
        tokensOut = e.tokensOut;
      }
      // Every article stays on its own meanwhile. Account / network errors (no credit, overload) don't use up
      // an attempt; a bad answer does, up to MAX_ATTEMPTS, then the articles stay alone for good.
      if (!(e instanceof AiError) || e.countsAsAttempt) await db
        .prepare(
          `UPDATE items SET cl_attempts = cl_attempts + 1,
             cl_status = CASE WHEN cl_attempts + 1 >= ? THEN 'failed' ELSE 'pending' END
           WHERE id IN (${items.map(() => '?').join(',')})`,
        )
        .bind(MAX_ATTEMPTS, ...items.map((i) => i.id))
        .run();
    }
    budgetLeft -= tokensIn + tokensOut;
    await db
      .prepare("INSERT INTO fetch_log (run_at, source_id, task, new_items, ms, error, ai_tokens_in, ai_tokens_out) VALUES (?, ?, 'cluster', ?, ?, ?, ?, ?)")
      .bind(now, `topic:${topic}`, items.length, Date.now() - t0, error, tokensIn, tokensOut)
      .run();
    out.push({ topic, items: items.length, joined, error });
  }
  return out;
}
