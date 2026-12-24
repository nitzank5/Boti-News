// Hebrew summaries of new YouTube videos. Gemini "watches" a public video from its link
// (Gemini API, video understanding with a YouTube URL), so no transcript has to be fetched from YouTube.
import type { VideoSummary } from '../../../shared/types';

export const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const PER_RUN = 2; // every 15 minutes -> up to 8 an hour; a video takes Gemini up to a minute or two
export const PER_DAY = 40;
const MAX_TRIES = 3;
const WINDOW_MS = 3 * 24 * 3600_000; // older pending videos are not worth summarizing
const CLIP = '3600s'; // only the first hour of long videos (cost, and the model's context)

export class GeminiError extends Error {
  /** retry: a quota / network / server problem, not this video's fault: try again later without counting it. */
  constructor(message: string, readonly retry: boolean, readonly badRequest = false) {
    super(message);
  }
}

export type Summarize = (url: string, title: string) => Promise<{ summary: VideoSummary; tokens: number }>;

const PROMPT = (title: string) => `סכם בעברית את הסרטון המצורף ("${title}") עבור קורא שמחליט אם לצפות בו.
- text: 2–3 משפטים על מה שנאמר ומוצג בסרטון בפועל: הטענה המרכזית, המסקנה או מה שנבדק. בלי "בסרטון הזה" ובלי שבחים.
- points: 3–6 נקודות קצרות עם העובדות החשובות: מספרים, שמות, מחירים, המלצות ומסקנות.
- התעלם מפרסומות ומחסויות, מבקשות להירשם לערוץ ומהקדמות.
- כתוב בעברית גם אם הסרטון בשפה אחרת. שמות מוצרים, חברות ואנשים נשארים בשפת המקור.
- אם אינך יכול לצפות בסרטון, החזר text ריק.`;

const SCHEMA = {
  type: 'object',
  properties: {
    text: { type: 'string' },
    points: { type: 'array', items: { type: 'string' } },
  },
  required: ['text', 'points'],
};

/** The model's JSON -> a clean summary, or null when it is empty / malformed. */
export function toSummary(raw: unknown): VideoSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as { text?: unknown; points?: unknown };
  const text = typeof o.text === 'string' ? o.text.trim().slice(0, 600) : '';
  if (text.length < 10) return null;
  const points = Array.isArray(o.points)
    ? o.points
        .filter((p): p is string => typeof p === 'string')
        .map((p) => p.trim().replace(/^[-•*]\s*/, '').slice(0, 240))
        .filter(Boolean)
        .slice(0, 6)
    : [];
  return { text, points };
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  error?: { message?: string };
}

export function makeGemini(apiKey: string, baseURL = 'https://generativelanguage.googleapis.com', fetcher: typeof fetch = fetch): Summarize {
  const call = async (body: unknown): Promise<GeminiResponse> => {
    let res: Response;
    try {
      res = await fetcher(`${baseURL}/v1beta/models/${GEMINI_MODEL}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(180_000),
      });
    } catch (e) {
      throw new GeminiError(`network: ${e instanceof Error ? e.message : e}`.slice(0, 300), true);
    }
    const data = (await res.json().catch(() => ({}))) as GeminiResponse;
    if (!res.ok) {
      const msg = `HTTP ${res.status}: ${data.error?.message ?? ''}`.slice(0, 300);
      // 429 quota, 401/403 key, 5xx: not the video's fault. 400/404: this video (private, removed, too long…).
      throw new GeminiError(msg, res.status === 429 || res.status === 401 || res.status === 403 || res.status >= 500, res.status === 400);
    }
    return data;
  };

  return async (url, title) => {
    const contents = (clip: boolean) => [
      {
        parts: [
          { file_data: { file_uri: url }, ...(clip ? { video_metadata: { end_offset: CLIP } } : {}) },
          { text: PROMPT(title) },
        ],
      },
    ];
    const config = { responseMimeType: 'application/json', responseJsonSchema: SCHEMA, maxOutputTokens: 2000 };
    let data: GeminiResponse;
    try {
      data = await call({ contents: contents(true), generationConfig: { ...config, mediaResolution: 'MEDIA_RESOLUTION_LOW' } });
    } catch (e) {
      // Optional settings the API may reject: one plain retry (JSON still requested, schema in the prompt).
      if (!(e instanceof GeminiError && e.badRequest)) throw e;
      data = await call({ contents: contents(false), generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 2000 } });
    }
    const u = data.usageMetadata ?? {};
    const tokens = (u.promptTokenCount ?? 0) + (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0);
    const cand = data.candidates?.[0];
    const text = cand?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    if (!text) throw new GeminiError(`no answer (${data.promptFeedback?.blockReason ?? cand?.finishReason ?? 'empty'})`, false);
    let summary: VideoSummary | null = null;
    try {
      summary = toSummary(JSON.parse(text));
    } catch {
      /* invalid JSON */
    }
    if (!summary) throw new GeminiError('empty or invalid summary', false);
    return { summary, tokens };
  };
}

export interface SummaryOutcome {
  id: string;
  ok: boolean;
  tokens: number;
  error?: string;
}

/** Summarizes up to PER_RUN pending videos (newest first), within PER_DAY a day. */
export async function summarizePending(db: D1Database, summarize: Summarize, now: number): Promise<SummaryOutcome[]> {
  const dayStart = now - (now % (24 * 3600_000));
  const done = await db.prepare('SELECT count(*) AS n FROM items WHERE sum_at >= ?').bind(dayStart).first<{ n: number }>();
  const room = Math.min(PER_RUN, PER_DAY - (done?.n ?? 0));
  if (room <= 0) return [];
  const rows = (
    await db
      .prepare(
        `SELECT id, url, title_orig FROM items WHERE sum_status = 'pending' AND published_at >= ?
         ORDER BY published_at DESC LIMIT ?`,
      )
      .bind(now - WINDOW_MS, room)
      .all<{ id: string; url: string; title_orig: string }>()
  ).results;
  const out: SummaryOutcome[] = [];
  for (const r of rows) {
    try {
      const { summary, tokens } = await summarize(r.url, r.title_orig);
      await db
        .prepare("UPDATE items SET summary = ?, sum_status = 'done', sum_at = ? WHERE id = ?")
        .bind(JSON.stringify(summary), now, r.id)
        .run();
      out.push({ id: r.id, ok: true, tokens });
    } catch (e) {
      const err = e instanceof GeminiError ? e : new GeminiError(String(e), false);
      out.push({ id: r.id, ok: false, tokens: 0, error: err.message });
      if (err.retry) break; // quota / key / outage: stop for this run, nothing counted against the video
      await db
        .prepare(
          `UPDATE items SET sum_tries = sum_tries + 1,
             sum_status = CASE WHEN sum_tries + 1 >= ? THEN 'failed' ELSE 'pending' END,
             sum_at = CASE WHEN sum_tries + 1 >= ? THEN ? ELSE sum_at END
           WHERE id = ?`,
        )
        .bind(MAX_TRIES, MAX_TRIES, now, r.id)
        .run();
    }
  }
  return out;
}
