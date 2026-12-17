// AI settings shared by the fetcher Worker (which spends) and the status page (which reports).
export const AI_MODEL = 'claude-haiku-5-5';

/** Daily AI token ceiling (input + output, per UTC day). Above it the feed keeps working without AI until tomorrow. */
export const DAILY_TOKEN_CAP = 3_000_000;

/** Claude Haiku 5.5 list price, USD per million tokens, for prompts up to 100K tokens (ours are far below). Nov 2026. */
export const PRICE_PER_MTOK = { input: 0.1, output: 0.5 };

export const costUsd = (tokensIn: number, tokensOut: number) => (tokensIn * PRICE_PER_MTOK.input + tokensOut * PRICE_PER_MTOK.output) / 1_000_000;
