// boti-news-fetcher: a separate Worker (Cloudflare Pages has no cron). Runs every 15 minutes,
// fetches the feeds listed in the D1 "sources" table and stores new items for the site.
import { run } from './pipeline';

interface Env {
  DB: D1Database;
  ANTHROPIC_API_KEY?: string; // used from step 4 (translation)
}

export default {
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      run(env.DB).then((out) => {
        console.log(JSON.stringify({ run: new Date().toISOString(), sources: out }));
      }),
    );
  },
  async fetch(): Promise<Response> {
    return new Response('boti-news-fetcher: runs on a schedule (every 15 minutes).', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  },
} satisfies ExportedHandler<Env>;
