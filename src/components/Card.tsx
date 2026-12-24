import { useState } from 'react';
import { TOPICS } from '../../shared/topics';
import type { FeedCard, FeedItem } from '../../shared/types';
import { fetchCluster } from '../lib/api';
import { relativeTime } from '../lib/format';
import { TOPIC_TEXT, sourceColor } from '../lib/look';

function useImage(item: FeedItem) {
  const [broken, setBroken] = useState(false);
  return { src: item.image && !broken ? item.image : null, onError: () => setBroken(true) };
}

function Avatars({ sources, ring }: { sources: string[]; ring: string }) {
  return (
    <span className="flex" aria-hidden>
      {sources.slice(0, 4).map((s, i) => (
        <i
          key={s}
          style={{ background: sourceColor(s) }}
          className={`grid size-[22px] place-items-center rounded-full border-2 text-[10px] font-bold text-white not-italic ${ring} ${i ? '-ms-[7px]' : ''}`}
        >
          {s[0]}
        </i>
      ))}
    </span>
  );
}

function Meta({ card, now, onImage }: { card: FeedCard; now: number; onImage?: boolean }) {
  const sources = [card.lead.source, ...card.otherSources];
  return (
    <div className={`mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8rem] ${onImage ? 'text-white/85' : 'text-gray-500 dark:text-gray-400'}`}>
      <Avatars sources={sources} ring={onImage ? 'border-black/40' : 'border-white dark:border-[#17191e]'} />
      {card.size > 1 ? (
        <span className="rounded-full bg-blue-600 px-2.5 py-px text-xs font-bold text-white dark:bg-blue-400 dark:text-gray-950">{card.size} מקורות</span>
      ) : (
        <span>{card.lead.source}</span>
      )}
      <time dateTime={new Date(card.lead.publishedAt).toISOString()}>{relativeTime(card.lastSeen, now)}</time>
      {card.lead.translated && <span className="rounded bg-gray-200 px-1.5 text-[10px] dark:bg-gray-800">מתורגם</span>}
    </div>
  );
}

const Tag = ({ card, onImage }: { card: FeedCard; onImage?: boolean }) => (
  <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${onImage ? 'text-white' : TOPIC_TEXT[card.lead.topic]}`}>
    <span className={`size-[7px] rounded-full ${onImage ? 'bg-white' : 'bg-current'}`} />
    {TOPICS.find((t) => t.id === card.lead.topic)?.label}
  </span>
);

function Details({ card, now }: { card: FeedCard; now: number }) {
  const { lead } = card;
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
    <div className="px-4 pb-4">
      {lead.snippet && (
        <p dir="auto" className="mb-3 text-[0.95rem] leading-relaxed text-gray-700 dark:text-gray-300">
          {lead.snippet}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={lead.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-full bg-gray-900 px-4 py-2 text-sm font-medium text-white active:opacity-80 dark:bg-gray-100 dark:text-gray-900"
        >
          להמשך קריאה ב-{lead.source} <span aria-hidden>←</span>
        </a>
        {more > 0 && (
          <button
            type="button"
            onClick={toggleGroup}
            aria-expanded={!!group && group !== 'error'}
            className="rounded-full bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300"
          >
            {more === 1 ? 'עוד מקור אחד' : `עוד ${more} מקורות`}
          </button>
        )}
      </div>
      {group === 'loading' && <p className="mt-3 text-xs text-gray-500">טוען…</p>}
      {group === 'error' && <p className="mt-3 text-xs text-red-600">לא הצלחנו לטעון. נסו שוב.</p>}
      {Array.isArray(group) && (
        <ul className="mt-3 space-y-3 border-s-2 border-blue-200 ps-3 dark:border-blue-900">
          {group.map((i) => (
            <li key={i.id}>
              <a href={i.url} target="_blank" rel="noopener noreferrer" className="block">
                <span dir="auto" className="text-[0.95rem] leading-snug font-medium hover:underline">
                  {i.title}
                </span>
                <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">
                  {i.source} · {relativeTime(i.publishedAt, now)}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function VideoCard({ card, now, showTopic }: { card: FeedCard; now: number; showTopic: boolean }) {
  const { lead } = card;
  const [open, setOpen] = useState(false);
  const img = useImage(lead);
  return (
    <article className={CARD}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="block w-full text-start">
        {img.src && (
          <div className="relative">
            {/* hqdefault is 4:3 with black bars: a 16:9 crop shows just the frame */}
            <img src={img.src} onError={img.onError} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="aspect-video w-full bg-gray-900 object-cover" />
            <span className="absolute inset-0 grid place-items-center" aria-hidden>
              <span className="grid size-14 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm">
                <svg viewBox="0 0 24 24" className="ms-1 size-7" fill="currentColor">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </span>
            </span>
          </div>
        )}
        <div className="p-3.5">
          {showTopic && <Tag card={card} />}
          <h2 dir="auto" className={`mt-1 text-[1.03rem] leading-snug font-bold ${open ? '' : 'line-clamp-3'}`}>
            {lead.title}
          </h2>
          {lead.summary && (
            <p className={`mt-1.5 text-[0.95rem] leading-relaxed text-gray-700 dark:text-gray-300 ${open ? '' : 'line-clamp-3'}`}>
              {lead.summary.text}
            </p>
          )}
          <div className="mt-2 flex items-center gap-2 text-[0.8rem] text-gray-500 dark:text-gray-400">
            <Avatars sources={[lead.source]} ring="border-white dark:border-[#17191e]" />
            <span className="font-medium">{lead.source}</span>
            <time dateTime={new Date(lead.publishedAt).toISOString()}>{relativeTime(lead.publishedAt, now)}</time>
            {lead.summary ? (
              <span className="ms-auto rounded-full bg-[#8e4ec6]/10 px-2 py-0.5 text-[0.72rem] font-medium text-[#8e4ec6] dark:text-[#bf7af0]">✨ סיכום AI</span>
            ) : (
              lead.summaryPending && <span className="ms-auto text-[0.72rem]">✨ סיכום בהכנה…</span>
            )}
          </div>
        </div>
      </button>
      {open && (
        <div className="px-4 pb-4">
          {lead.summary && lead.summary.points.length > 0 && (
            <ul className="mb-3 space-y-1.5 text-[0.95rem] leading-relaxed">
              {lead.summary.points.map((pt, i) => (
                <li key={i} className="flex gap-2">
                  <span className="mt-[0.6em] size-1.5 shrink-0 rounded-full bg-[#8e4ec6]" aria-hidden />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          )}
          {!lead.summary && lead.snippet && (
            <p dir="auto" className="mb-3 line-clamp-6 text-[0.95rem] leading-relaxed whitespace-pre-line text-gray-700 dark:text-gray-300">
              {lead.snippet}
            </p>
          )}
          <a
            href={lead.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#e5484d] px-4 py-2 text-sm font-medium text-white active:opacity-80"
          >
            <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
              <path d="M8 5v14l11-7z" />
            </svg>
            לצפייה ב-YouTube
          </a>
        </div>
      )}
    </article>
  );
}

const CARD = 'overflow-hidden rounded-[18px] bg-white shadow-[0_1px_2px_rgba(0,0,0,.05)] dark:bg-[#17191e]';

export default function Card({ card, now, hero, showTopic }: { card: FeedCard; now: number; hero?: boolean; showTopic: boolean }) {
  const [open, setOpen] = useState(false);
  const img = useImage(card.lead);

  if (card.lead.topic === 'videos') return <VideoCard card={card} now={now} showTopic={showTopic} />;

  if (hero && img.src) {
    return (
      <article className={CARD}>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="relative block w-full text-start">
          <img src={img.src} onError={img.onError} alt="" decoding="async" referrerPolicy="no-referrer" className="aspect-[4/3.3] w-full bg-gray-300 object-cover dark:bg-gray-800" />
          <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/85 via-black/10 via-55% to-transparent p-4 text-white">
            {showTopic && <Tag card={card} onImage />}
            <h2 dir="auto" className="mt-1 text-[1.45rem] leading-tight font-extrabold">
              {card.lead.title}
            </h2>
            <Meta card={card} now={now} onImage />
          </div>
        </button>
        {open && <div className="pt-4"><Details card={card} now={now} /></div>}
      </article>
    );
  }

  return (
    <article className={CARD}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full gap-3 p-3.5 text-start">
        <div className="min-w-0 flex-1">
          {showTopic && <Tag card={card} />}
          <h2 dir="auto" className={`mt-1 text-[1.03rem] leading-snug font-bold ${open ? '' : 'line-clamp-4'}`}>
            {card.lead.title}
          </h2>
          <Meta card={card} now={now} />
        </div>
        {img.src && (
          <img
            src={img.src}
            onError={img.onError}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="size-[86px] shrink-0 rounded-xl bg-gray-200 object-cover dark:bg-gray-800"
          />
        )}
      </button>
      {open && <Details card={card} now={now} />}
    </article>
  );
}
