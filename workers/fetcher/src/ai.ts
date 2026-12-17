// One JSON-only call to Claude (structured outputs). Used by clustering (and later translation).
import Anthropic from '@anthropic-ai/sdk';
import { AI_MODEL } from '../../../shared/ai';

export interface AiResult<T> {
  data: T;
  tokensIn: number;
  tokensOut: number;
}

/** An AI call that failed. Carries the tokens it still cost, so they are counted toward the daily cap. */
export class AiError extends Error {
  constructor(
    message: string,
    readonly tokensIn = 0,
    readonly tokensOut = 0,
    /** false for account / network problems (no credit, bad key, overload): retrying the same articles later is fine. */
    readonly countsAsAttempt = true,
  ) {
    super(message);
  }
}

export type JsonCall = <T>(system: string, user: string, schema: Record<string, unknown>, maxTokens?: number) => Promise<AiResult<T>>;

export function makeJsonCall(apiKey: string, baseURL?: string): JsonCall {
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 90_000, ...(baseURL ? { baseURL } : {}) });
  return async <T>(system: string, user: string, schema: Record<string, unknown>, maxTokens = 8000): Promise<AiResult<T>> => {
    let msg: Anthropic.Message;
    try {
      msg = await client.messages.create({
        model: AI_MODEL,
        max_tokens: maxTokens,
        system,
        messages: [{ role: 'user', content: user }],
        output_config: { effort: 'low', format: { type: 'json_schema', schema } },
      });
    } catch (e) {
      if (e instanceof Anthropic.APIError) throw new AiError(`API ${e.message}`.slice(0, 300), 0, 0, false);
      throw new AiError(String(e instanceof Error ? e.message : e).slice(0, 300), 0, 0, false);
    }
    const u = msg.usage;
    const tokensIn = u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    const tokensOut = u.output_tokens;
    if (msg.stop_reason === 'refusal') throw new AiError(`refusal ${msg.stop_details?.category ?? ''}`.trim(), tokensIn, tokensOut);
    if (msg.stop_reason === 'max_tokens') throw new AiError('max_tokens', tokensIn, tokensOut);
    const text = msg.content
      .filter((b): b is Anthropic.TextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('');
    try {
      return { data: JSON.parse(text) as T, tokensIn, tokensOut };
    } catch {
      throw new AiError('invalid JSON from model', tokensIn, tokensOut);
    }
  };
}
