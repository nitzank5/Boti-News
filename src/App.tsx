import { useCallback, useEffect, useRef, useState } from 'react';
import { TOPICS, isTopic, type TopicFilter } from '../shared/topics';
import type { FeedCard } from '../shared/types';
import Card from './components/Card';
import { fetchFeed } from './lib/api';

const TABS: { id: TopicFilter; label: string }[] = [{ id: 'all', label: 'הכל' }, ...TOPICS];
const REFRESH_MS = 5 * 60_000;

const topicFromHash = (): TopicFilter => {
  const h = location.hash.slice(1);
  return isTopic(h) ? h : 'all';
};

interface TabState {
  cards: FeedCard[];
  cursor: string | null;
  pending: FeedCard[]; // newer cards found by the background refresh, shown after a tap
  loadedAt: number;
}

export default function App() {
  const [topic, setTopic] = useState<TopicFilter>(topicFromHash);
  const [tabs, setTabs] = useState<Partial<Record<TopicFilter, TabState>>>({});
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [now, setNow] = useState(Date.now());
  const sentinel = useRef<HTMLDivElement>(null);
  const state = tabs[topic];

  const setTab = (t: TopicFilter, fn: (s: TabState | undefined) => TabState) => setTabs((all) => ({ ...all, [t]: fn(all[t]) }));

  // First page of a tab (on first visit, or reload after a long time away).
  const loadFirst = useCallback(async (t: TopicFilter) => {
    try {
      const r = await fetchFeed(t);
      setError(null);
      setTab(t, () => ({ cards: r.cards, cursor: r.nextCursor, pending: [], loadedAt: Date.now() }));
    } catch {
      setError('לא הצלחנו לטעון את הפיד. נסו לרענן.');
    }
  }, []);

  // Background refresh: don't move the list; collect newer cards behind a "N כתבות חדשות" button.
  const checkNew = useCallback(async (t: TopicFilter) => {
    try {
      const r = await fetchFeed(t, null, true);
      setTabs((all) => {
        const s = all[t];
        if (!s) return all;
        const top = s.cards[0]?.lastSeen ?? 0;
        const shown = new Set(s.cards.map((c) => c.clusterId));
        const pending = r.cards.filter((c) => c.lastSeen > top && !shown.has(c.clusterId));
        return { ...all, [t]: { ...s, pending, loadedAt: Date.now() } };
      });
    } catch {
      /* keep what we have */
    }
  }, []);

  useEffect(() => {
    const onHash = () => setTopic(topicFromHash());
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (!tabs[topic]) void loadFirst(topic);
    else if (Date.now() - tabs[topic]!.loadedAt > REFRESH_MS) void checkNew(topic);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic]);

  // Every 5 minutes while the page is visible, and when coming back to it.
  useEffect(() => {
    const tick = () => {
      setNow(Date.now());
      if (document.visibilityState === 'visible') void checkNew(topic);
    };
    const id = setInterval(tick, REFRESH_MS);
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      setNow(Date.now());
      const s = tabs[topic];
      if (s && Date.now() - s.loadedAt > 60_000) void checkNew(topic);
    };
    document.addEventListener('visibilitychange', onVis);
    const clock = setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      clearInterval(id);
      clearInterval(clock);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [topic, tabs, checkNew]);

  const loadMore = useCallback(async () => {
    const s = tabs[topic];
    if (!s?.cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const r = await fetchFeed(topic, s.cursor);
      setTab(topic, (cur) => {
        const base = cur ?? s;
        const have = new Set(base.cards.map((c) => c.clusterId));
        return { ...base, cards: [...base.cards, ...r.cards.filter((c) => !have.has(c.clusterId))], cursor: r.nextCursor };
      });
    } catch {
      /* the sentinel will retry when seen again */
    } finally {
      setLoadingMore(false);
    }
  }, [tabs, topic, loadingMore]);

  // Infinite scroll.
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e[0]?.isIntersecting && void loadMore(), { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore]);

  const showPending = () => {
    setTab(topic, (s) => {
      const base = s!;
      const ids = new Set(base.pending.map((c) => c.clusterId));
      return { ...base, cards: [...base.pending, ...base.cards.filter((c) => !ids.has(c.clusterId))], pending: [] };
    });
    scrollTo({ top: 0, behavior: 'smooth' });
  };

  const selectTab = (t: TopicFilter) => {
    if (t === topic) {
      scrollTo({ top: 0, behavior: 'smooth' });
      if (state?.pending.length) showPending();
      return;
    }
    history.replaceState(null, '', t === 'all' ? location.pathname : `#${t}`);
    setTopic(t);
    scrollTo({ top: 0 });
  };

  return (
    <div className="mx-auto min-h-dvh max-w-2xl bg-white dark:bg-slate-900">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <nav className="flex gap-1 overflow-x-auto px-2 py-2 [scrollbar-width:none]" aria-label="נושאים">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => selectTab(t.id)}
              aria-current={t.id === topic ? 'page' : undefined}
              className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                t.id === topic
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      {state && state.pending.length > 0 && (
        <div className="sticky top-14 z-10 flex justify-center py-2">
          <button type="button" onClick={showPending} className="rounded-full bg-blue-600 px-4 py-1.5 text-sm font-medium text-white shadow-lg">
            ↑ {state.pending.length === 1 ? 'כתבה חדשה' : `${state.pending.length} כתבות חדשות`}
          </button>
        </div>
      )}

      <main>
        {error && !state && <p className="p-6 text-center text-sm text-red-600">{error}</p>}
        {!state && !error && <p className="p-6 text-center text-sm text-slate-500">טוען…</p>}
        {state && state.cards.length === 0 && <p className="p-6 text-center text-sm text-slate-500">אין עדיין כתבות בטאב הזה.</p>}
        {state?.cards.map((c) => <Card key={c.clusterId} card={c} now={now} />)}
        <div ref={sentinel} className="h-px" />
        {loadingMore && <p className="p-4 text-center text-xs text-slate-500">טוען עוד…</p>}
        {state && !state.cursor && state.cards.length > 0 && <p className="p-6 text-center text-xs text-slate-400">זה הכל לעכשיו</p>}
      </main>
      <footer className="p-4 text-center">
        <a href="/status" className="text-xs text-slate-400 hover:underline">
          סטטוס
        </a>
      </footer>
    </div>
  );
}
