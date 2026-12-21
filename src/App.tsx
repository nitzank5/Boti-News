import { useCallback, useEffect, useRef, useState } from 'react';
import { TOPICS, isTopic, type TopicFilter } from '../shared/topics';
import type { FeedCard } from '../shared/types';
import Card from './components/Card';
import { InstallHint, OfflineNotice } from './components/Notices';
import { fetchFeed } from './lib/api';
import { relativeTime } from './lib/format';
import { FONT_STEPS, applyFontStep, getFontStep } from './lib/look';

const TABS: { id: TopicFilter; label: string }[] = [{ id: 'all', label: 'הכל' }, ...TOPICS];
const REFRESH_MS = 5 * 60_000;

/** The hero: among the newest cards, the widest-covered story that has an image. */
function pickHero(cards: FeedCard[]): number {
  let best = -1;
  cards.slice(0, 8).forEach((c, i) => {
    if (c.lead.image && (best < 0 || c.size > cards[best]!.size)) best = i;
  });
  return best;
}

const topicFromHash = (): TopicFilter => {
  const h = location.hash.slice(1);
  return isTopic(h) ? h : 'all';
};

interface TabState {
  cards: FeedCard[];
  cursor: string | null;
  pending: FeedCard[]; // newer cards found by the background refresh, shown after a tap
  top: FeedCard[]; // "החשוב עכשיו"
  nextTop: FeedCard[] | null; // a refreshed top list, applied when the reader is at the top of the page
  loadedAt: number;
}

export default function App() {
  const [topic, setTopic] = useState<TopicFilter>(topicFromHash);
  const [tabs, setTabs] = useState<Partial<Record<TopicFilter, TabState>>>({});
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [fontStep, setFontStep] = useState(getFontStep);
  const sentinel = useRef<HTMLDivElement>(null);
  const state = tabs[topic];

  const setTab = (t: TopicFilter, fn: (s: TabState | undefined) => TabState) => setTabs((all) => ({ ...all, [t]: fn(all[t]) }));

  // First page of a tab (on first visit, or reload after a long time away).
  const loadFirst = useCallback(async (t: TopicFilter) => {
    try {
      const r = await fetchFeed(t);
      setError(null);
      setTab(t, () => ({ cards: r.cards, cursor: r.nextCursor, pending: [], top: r.top ?? [], nextTop: null, loadedAt: Date.now() }));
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
        const newest = s.cards[0]?.lastSeen ?? 0;
        const shown = new Set(s.cards.map((c) => c.clusterId));
        const pending = r.cards.filter((c) => c.lastSeen > newest && !shown.has(c.clusterId));
        // Don't reshuffle the top section under the reader's thumb: swap it only while they're at the top.
        const atTop = scrollY < 120;
        const top = r.top ?? s.top;
        return { ...all, [t]: { ...s, pending, top: atTop ? top : s.top, nextTop: atTop ? null : top, loadedAt: Date.now() } };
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
      return {
        ...base,
        cards: [...base.pending, ...base.cards.filter((c) => !ids.has(c.clusterId))],
        pending: [],
        top: base.nextTop ?? base.top,
        nextTop: null,
      };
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

  const top = state?.top ?? [];
  const topIds = new Set(top.map((c) => c.clusterId));
  const rest = state ? state.cards.filter((c) => !topIds.has(c.clusterId)) : [];
  // With a top section its first story is the hero; without one (quiet hours), fall back to the old pick.
  const heroIdx = top.length || !state ? -1 : pickHero(rest);
  const ordered = heroIdx > 0 ? [rest[heroIdx]!, ...rest.filter((_, i) => i !== heroIdx)] : rest;
  const cycleFont = () => {
    const next = (fontStep + 1) % FONT_STEPS.length;
    setFontStep(next);
    applyFontStep(next);
  };

  return (
    <div className="mx-auto min-h-dvh max-w-2xl pb-6">
      <header className="flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-1">
        <a href="/" className="flex items-center gap-2 text-[22px] font-extrabold tracking-tight whitespace-nowrap">
          <span className="grid size-[30px] place-items-center rounded-[9px] bg-gradient-to-br from-blue-600 to-violet-600 text-[17px] text-white">B</span>
          Boti News
        </a>
        <div className="flex items-center gap-3">
          {state?.cards[0] && fontStep < 2 && <span className="text-[12px] whitespace-nowrap text-gray-500 dark:text-gray-400">עודכן {relativeTime(state.cards[0].lastSeen, now)}</span>}
          <button
            type="button"
            onClick={cycleFont}
            aria-label={`גודל טקסט: ${FONT_STEPS[fontStep]!.label}. לחצו לשינוי`}
            title={`גודל טקסט: ${FONT_STEPS[fontStep]!.label}`}
            className="flex h-9 items-baseline gap-px rounded-full bg-[#e8eaee] px-3 font-bold dark:bg-[#23262d]"
          >
            <span className="text-[13px]">א</span>
            <span className="text-[19px]">א</span>
            <span className="ms-1 flex gap-0.5 self-center" aria-hidden>
              {FONT_STEPS.map((_, i) => (
                <span key={i} className={`size-1 rounded-full ${i <= fontStep ? 'bg-current' : 'bg-gray-400/40'}`} />
              ))}
            </span>
          </button>
        </div>
      </header>

      <nav
        className="sticky top-0 z-10 flex gap-2 overflow-x-auto bg-[#f2f3f5]/95 px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-3 backdrop-blur [scrollbar-width:none] dark:bg-[#0b0c0f]/95"
        aria-label="נושאים"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => selectTab(t.id)}
            aria-current={t.id === topic ? 'page' : undefined}
            className={`shrink-0 rounded-full px-4 py-1.5 text-[0.9rem] font-medium transition-colors ${
              t.id === topic ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900' : 'bg-[#e8eaee] text-gray-700 dark:bg-[#23262d] dark:text-gray-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {state && state.pending.length > 0 && (
        <div className="sticky top-16 z-10 flex justify-center pb-2">
          <button type="button" onClick={showPending} className="rounded-full bg-blue-600 px-4 py-1.5 text-sm font-medium text-white shadow-lg">
            ↑ {state.pending.length === 1 ? 'כתבה חדשה' : `${state.pending.length} כתבות חדשות`}
          </button>
        </div>
      )}

      <InstallHint />
      <OfflineNotice />

      <main className="flex flex-col gap-2.5 px-3">
        {error && !state && <p className="p-6 text-center text-sm text-red-600">{error}</p>}
        {!state && !error && <p className="p-6 text-center text-sm text-gray-500">טוען…</p>}
        {state && state.cards.length === 0 && <p className="p-6 text-center text-sm text-gray-500">אין עדיין כתבות בטאב הזה.</p>}
        {top.length > 0 && (
          <>
            <h2 className="px-1 pt-1 text-[0.95rem] font-extrabold">החשוב עכשיו</h2>
            {top.map((c, i) => (
              <Card key={c.clusterId} card={c} now={now} hero={i === 0} showTopic={topic === 'all'} />
            ))}
            {ordered.length > 0 && (
              <h2 className="flex items-center gap-3 px-1 pt-4 text-[0.85rem] font-bold text-gray-500 dark:text-gray-400">
                כל השאר · לפי זמן
                <span className="h-px flex-1 bg-gray-300 dark:bg-gray-700" />
              </h2>
            )}
          </>
        )}
        {ordered.map((c, i) => (
          <Card key={c.clusterId} card={c} now={now} hero={i === 0 && heroIdx >= 0} showTopic={topic === 'all'} />
        ))}
        <div ref={sentinel} className="h-px" />
        {loadingMore && <p className="p-4 text-center text-xs text-gray-500">טוען עוד…</p>}
        {state && !state.cursor && state.cards.length > 0 && <p className="p-6 text-center text-xs text-gray-400">זה הכל לעכשיו</p>}
      </main>
      <footer className="p-4 text-center">
        <a href="/status" className="text-xs text-gray-400 hover:underline">
          סטטוס
        </a>
      </footer>
    </div>
  );
}
