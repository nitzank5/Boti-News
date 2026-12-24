import { describe, expect, it } from 'vitest';
import { makeGemini, toSummary, GeminiError } from '../workers/fetcher/src/summarize';

const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const answer = (obj: unknown) => ({
  candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] }, finishReason: 'STOP' }],
  usageMetadata: { promptTokenCount: 120000, candidatesTokenCount: 300 },
});

describe('toSummary', () => {
  it('cleans points and caps them at 6', () => {
    const s = toSummary({ text: 'סיכום קצר של הסרטון.', points: ['- אחת', '• שתיים', '', 3, 'ג', 'ד', 'ה', 'ו', 'ז'] });
    expect(s!.points).toEqual(['אחת', 'שתיים', 'ג', 'ד', 'ה', 'ו']);
  });
  it('rejects an empty text (the model could not watch)', () => expect(toSummary({ text: '', points: [] })).toBeNull());
});

describe('makeGemini', () => {
  it('sends the YouTube link with the key header and reads the JSON answer', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const g = makeGemini('KEY', 'https://g.test', async (url, init) => {
      calls.push({ url: String(url), init: init! });
      return ok(answer({ text: 'הסרטון בודק מקרר חדש.', points: ['נקודה'] }));
    });
    const r = await g('https://www.youtube.com/watch?v=abc', 'Title');
    expect(r.summary.text).toBe('הסרטון בודק מקרר חדש.');
    expect(r.tokens).toBe(120300);
    expect(calls[0]!.url).toBe('https://g.test/v1beta/models/gemini-3.5-flash-lite:generateContent');
    expect((calls[0]!.init.headers as Record<string, string>)['x-goog-api-key']).toBe('KEY');
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body.contents[0].parts[0].file_data.file_uri).toBe('https://www.youtube.com/watch?v=abc');
  });
  it('on 400 retries once without the optional settings', async () => {
    const bodies: any[] = [];
    const g = makeGemini('K', 'https://g.test', async (_u, init) => {
      bodies.push(JSON.parse(String(init!.body)));
      return bodies.length === 1 ? ok({ error: { message: 'bad field' } }, 400) : ok(answer({ text: 'סיכום תקין לגמרי.', points: [] }));
    });
    await g('https://www.youtube.com/watch?v=x', 't');
    expect(bodies).toHaveLength(2);
    expect(bodies[1].contents[0].parts[0].video_metadata).toBeUndefined();
    expect(bodies[1].generationConfig.mediaResolution).toBeUndefined();
  });
  it('quota (429) is a retry-later error, not the video’s fault', async () => {
    const g = makeGemini('K', 'https://g.test', async () => ok({ error: { message: 'quota' } }, 429));
    await expect(g('u', 't')).rejects.toMatchObject({ retry: true });
  });
  it('a blocked / empty answer counts against the video', async () => {
    const g = makeGemini('K', 'https://g.test', async () => ok({ promptFeedback: { blockReason: 'OTHER' } }));
    const e = await g('u', 't').catch((x) => x);
    expect(e).toBeInstanceOf(GeminiError);
    expect(e.retry).toBe(false);
  });
});
