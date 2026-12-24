// boti-news-fetcher: a separate Worker (Cloudflare Pages has no cron). Runs every 15 minutes,
// fetches the feeds listed in the D1 "sources" table, stores new items and clusters them.
import { makeJsonCall } from './ai';
import { run } from './pipeline';
import { makeGemini } from './summarize';

interface Env {
  DB: D1Database;
  ANTHROPIC_API_KEY?: string; // secret; without it the site works with every article on its own
  ANTHROPIC_BASE_URL?: string; // local testing only (a mock API)
  GEMINI_API_KEY?: string; // secret; without it videos show with the channel's own description
  GEMINI_BASE_URL?: string; // local testing only
}

export default {
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const ai = env.ANTHROPIC_API_KEY ? makeJsonCall(env.ANTHROPIC_API_KEY, env.ANTHROPIC_BASE_URL) : null;
    const gemini = env.GEMINI_API_KEY ? makeGemini(env.GEMINI_API_KEY, env.GEMINI_BASE_URL) : null;
    ctx.waitUntil(
      run(env.DB, Date.now(), fetch, ai, gemini).then((out) => {
        console.log(JSON.stringify({ run: new Date().toISOString(), ...out }));
      }),
    );
  },
  async fetch(): Promise<Response> {
    return new Response('boti-news-fetcher: runs on a schedule (every 15 minutes).', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  },
} satisfies ExportedHandler<Env>;
