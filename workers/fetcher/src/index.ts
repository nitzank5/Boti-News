// boti-news-fetcher: a separate Worker (Cloudflare Pages has no cron). Runs every 15 minutes,
// fetches the feeds listed in the D1 "sources" table, stores new items and clusters them.
import { makeJsonCall } from './ai';
import { run } from './pipeline';

interface Env {
  DB: D1Database;
  ANTHROPIC_API_KEY?: string; // secret; without it the site works with every article on its own
  ANTHROPIC_BASE_URL?: string; // local testing only (a mock API)
}

export default {
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const ai = env.ANTHROPIC_API_KEY ? makeJsonCall(env.ANTHROPIC_API_KEY, env.ANTHROPIC_BASE_URL) : null;
    ctx.waitUntil(
      run(env.DB, Date.now(), fetch, ai).then((out) => {
        console.log(JSON.stringify({ run: new Date().toISOString(), ...out }));
      }),
    );
  },
  async fetch(): Promise<Response> {
    return new Response('boti-news-fetcher: runs on a schedule (every 15 minutes).', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  },
} satisfies ExportedHandler<Env>;
