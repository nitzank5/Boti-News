import { useState } from 'react';
import type { FeedCard, FeedItem } from '../../shared/types';
import { fetchCluster } from '../lib/api';
import { relativeTime } from '../lib/format';

function Thumb({ item }: { item: FeedItem }) {
  const [broken, setBroken] = useState(false);
  if (item.image && !broken) {
    return (
      <img
        src={item.image}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="size-18 shrink-0 rounded-lg bg-slate-200 object-cover dark:bg-slate-800"
      />
    );
  }
  // No image or it failed to load: the source's name as a quiet placeholder.
  return (
    <div
      aria-hidden
      className="flex size-18 shrink-0 items-center justify-center rounded-lg bg-slate-200 px-1 text-center text-xs font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400"
    >
      {item.source}
    </div>
  );
}

function Meta({ item, now }: { item: FeedItem; now: number }) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500 dark:text-slate-400">
      <span className="font-medium">{item.source}</span>
      <span aria-hidden>·</span>
      <time dateTime={new Date(item.publishedAt).toISOString()}>{relativeTime(item.publishedAt, now)}</time>
      {item.translated && <span className="rounded bg-slate-200 px-1.5 py-px text-[10px] dark:bg-slate-800">מתורגם</span>}
    </div>
  );
}

const ReadMore = ({ item }: { item: FeedItem }) => (
  <a
    href={item.url}
    target="_blank"
    rel="noopener noreferrer"
    className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 active:bg-blue-800"
  >
    להמשך קריאה ב-{item.source}
    <span aria-hidden>←</span>
  </a>
);

export default function Card({ card, now }: { card: FeedCard; now: number }) {
  const { lead } = card;
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState<FeedItem[] | 'loading' | 'error' | null>(null);
  const more = card.size - 1;

  const toggleGroup = async () => {
    if (group && group !== 'error') return setGroup(null);
    setGroup('loading');
    try {
      setGroup((await fetchCluster(card.clusterId)).items.filter((i) => i.id !== lead.id));
    } catch {
      setGroup('error');
    }
  };

  return (
    <article className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full gap-3 p-3 text-start">
        <div className="min-w-0 flex-1">
          <h2 dir="auto" className={`text-[15px] leading-snug font-semibold ${open ? '' : 'line-clamp-3'}`}>
            {lead.title}
          </h2>
          <Meta item={lead} now={now} />
        </div>
        <Thumb item={lead} />
      </button>

      {open && (
        <div className="px-3 pb-3">
          {lead.snippet && (
            <p dir="auto" className="mb-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {lead.snippet}
            </p>
          )}
          <ReadMore item={lead} />
        </div>
      )}

      {more > 0 && (
        <div className="px-3 pb-3">
          <button
            type="button"
            onClick={toggleGroup}
            aria-expanded={!!group && group !== 'error'}
            className="rounded-full border border-slate-300 px-3 py-1 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300"
          >
            {more === 1 ? 'עוד מקור אחד' : `עוד ${more} מקורות`}
            {card.otherSources.length > 0 && <span className="text-slate-400"> · {card.otherSources.join(', ')}</span>}
          </button>
          {group === 'loading' && <p className="mt-2 text-xs text-slate-500">טוען…</p>}
          {group === 'error' && <p className="mt-2 text-xs text-red-600">לא הצלחנו לטעון. נסו שוב.</p>}
          {Array.isArray(group) && (
            <ul className="mt-2 space-y-2 border-s-2 border-slate-200 ps-3 dark:border-slate-700">
              {group.map((i) => (
                <li key={i.id}>
                  <a href={i.url} target="_blank" rel="noopener noreferrer" className="block">
                    <span dir="auto" className="text-sm font-medium hover:underline">
                      {i.title}
                    </span>
                    <Meta item={i} now={now} />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </article>
  );
}
