import { useEffect, useState } from 'react';
import { TOPICS } from '../shared/topics';
import type { AdminSource } from '../shared/types';
import { relativeTime } from './lib/format';
import { TOPIC_TEXT } from './lib/look';
import type { Topic } from '../shared/topics';

const REFRESH = [15, 30, 60, 120];
const pct = (x: number) => `${Math.round(x * 100)}%`;

async function api<T>(body?: unknown): Promise<T> {
  const r = await fetch('/api/admin/sources', body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (r.status === 401) throw new Error('צריך להתחבר מחדש. רעננו את הדף.');
  if (!r.ok) throw new Error(data.error ?? `HTTP ${r.status}`);
  return data;
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-gray-700'}`}
    >
      <span className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-all ${on ? 'start-[1.375rem]' : 'start-0.5'}`} />
    </button>
  );
}

function SourceRow({ s, busy, onToggle, onRefresh }: { s: AdminSource; busy: boolean; onToggle: (v: boolean) => void; onRefresh: (m: number) => void }) {
  const now = Date.now();
  return (
    <li className={`rounded-[18px] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,.05)] dark:bg-[#17191e] ${s.enabled ? '' : 'opacity-60'} ${busy ? 'animate-pulse' : ''}`}>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-bold">{s.name}</span>
            <span className={`text-xs font-bold ${TOPIC_TEXT[s.topic as Topic] ?? ''}`}>{TOPICS.find((t) => t.id === s.topic)?.label}</span>
            {s.lang === 'en' && <span className="rounded bg-gray-100 px-1.5 text-[10px] dark:bg-gray-800">EN</span>}
          </div>
          <div dir="ltr" className="truncate text-start text-[11px] text-gray-400">
            {s.feedUrl.replace(/^https?:\/\/(www\.)?/, '')}
          </div>
        </div>
        <Toggle on={s.enabled} onChange={onToggle} label={`${s.name}: ${s.enabled ? 'פעיל' : 'כבוי'}`} />
      </div>
      {s.enabled && (
        <>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <Stat value={String(s.perDay)} label="כתבות ביום" />
            <Stat value={pct(s.dupShare)} label="מופיעות גם במקור אחר" warn={s.dupShare > 0.4} />
            <Stat value={pct(s.opinionShare)} label="טורי דעה (מוסתרים)" />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-400">
            <span>
              עדכון אחרון: {s.lastOkAt ? relativeTime(s.lastOkAt, now) : 'עוד לא'}
              {s.failCount > 0 && <span className="text-red-600"> · {s.failCount} כשלונות ברצף</span>}
            </span>
            <label className="flex items-center gap-1">
              בדיקה כל
              <select value={s.refreshMin} onChange={(e) => onRefresh(Number(e.target.value))} className="rounded-md bg-gray-100 px-1 py-0.5 dark:bg-gray-800">
                {REFRESH.map((m) => (
                  <option key={m} value={m}>
                    {m < 60 ? `${m} דק'` : `${m / 60} שע'`}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {s.lastError && (
            <p dir="auto" className="mt-1 text-xs break-words text-red-600 dark:text-red-400">
              {s.lastError}
            </p>
          )}
        </>
      )}
    </li>
  );
}

const Stat = ({ value, label, warn }: { value: string; label: string; warn?: boolean }) => (
  <div className="rounded-xl bg-gray-50 px-1 py-2 dark:bg-[#0f1114]">
    <div className={`text-lg font-extrabold tabular-nums ${warn ? 'text-amber-600 dark:text-amber-400' : ''}`}>{value}</div>
    <div className="text-[11px] leading-tight text-gray-500 dark:text-gray-400">{label}</div>
  </div>
);

function AddSource({ onAdded }: { onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', topic: 'news', feedUrl: '', lang: 'he', refreshMin: 30 });
  const [check, setCheck] = useState<{ count: number; titles: string[]; youtube: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string | number) => {
    setF({ ...f, [k]: v });
    if (k === 'feedUrl') setCheck(null);
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const doCheck = () =>
    run(async () => {
      const r = await api<{ ok: boolean; count?: number; titles?: string[]; title?: string | null; youtube?: boolean; error?: string }>({
        action: 'preview',
        feedUrl: f.feedUrl,
      });
      if (!r.ok) throw new Error(r.error ?? 'הבדיקה נכשלה');
      setCheck({ count: r.count!, titles: r.titles!, youtube: !!r.youtube });
      // A YouTube channel: fill in its name and the videos tab, check every 30 minutes.
      setF((cur) => ({
        ...cur,
        name: cur.name || (r.title ?? '').slice(0, 40),
        ...(r.youtube ? { topic: 'videos', refreshMin: 30 } : {}),
      }));
    });
  const doAdd = () =>
    run(async () => {
      await api({ action: 'add', ...f });
      setOpen(false);
      setF({ name: '', topic: 'news', feedUrl: '', lang: 'he', refreshMin: 30 });
      setCheck(null);
      onAdded();
    });

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="w-full rounded-[18px] border-2 border-dashed border-gray-300 py-3 font-medium text-gray-500 dark:border-gray-700">
        + הוספת מקור
      </button>
    );
  const input = 'w-full rounded-xl bg-gray-100 px-3 py-2 dark:bg-[#0f1114]';
  return (
    <div className="space-y-3 rounded-[18px] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,.05)] dark:bg-[#17191e]">
      <h2 className="font-bold">מקור חדש</h2>
      <label className="block text-sm">
        כתובת הפיד (RSS / Atom) או קישור לערוץ YouTube
        <input
          dir="ltr"
          type="url"
          inputMode="url"
          value={f.feedUrl}
          onChange={(e) => set('feedUrl', e.target.value)}
          placeholder="https://…/rss  או  youtube.com/@ערוץ"
          className={`${input} mt-1`}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-sm">
          שם שיוצג
          <input value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="למשל: כלכליסט" className={`${input} mt-1`} />
        </label>
        <label className="block text-sm">
          טאב
          <select value={f.topic} onChange={(e) => set('topic', e.target.value)} className={`${input} mt-1`}>
            {TOPICS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          שפה
          <select value={f.lang} onChange={(e) => set('lang', e.target.value)} className={`${input} mt-1`}>
            <option value="he">עברית</option>
            <option value="en">אנגלית</option>
          </select>
        </label>
        <label className="block text-sm">
          בדיקה כל
          <select value={f.refreshMin} onChange={(e) => set('refreshMin', Number(e.target.value))} className={`${input} mt-1`}>
            {REFRESH.map((m) => (
              <option key={m} value={m}>
                {m < 60 ? `${m} דקות` : `${m / 60} שעות`}
              </option>
            ))}
          </select>
        </label>
      </div>
      {check && (
        <div className="rounded-xl bg-emerald-50 p-3 text-sm dark:bg-emerald-950">
          <b>✓ {check.youtube ? `ערוץ YouTube: ${check.count} סרטונים אחרונים.` : `נמצאו ${check.count} כתבות.`}</b> לדוגמה:
          <ul className="mt-1 list-disc ps-5 text-xs">
            {check.titles.map((t) => (
              <li key={t} dir="auto">
                {t}
              </li>
            ))}
          </ul>
        </div>
      )}
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex gap-2">
        {!check ? (
          <button type="button" disabled={busy || !f.feedUrl} onClick={doCheck} className="rounded-full bg-gray-900 px-5 py-2 text-sm font-medium text-white disabled:opacity-40 dark:bg-gray-100 dark:text-gray-900">
            {busy ? 'בודק…' : 'בדיקת הפיד'}
          </button>
        ) : (
          <button type="button" disabled={busy || !f.name} onClick={doAdd} className="rounded-full bg-blue-600 px-5 py-2 text-sm font-medium text-white disabled:opacity-40">
            {busy ? 'מוסיף…' : 'הוספה'}
          </button>
        )}
        <button type="button" onClick={() => setOpen(false)} className="rounded-full px-4 py-2 text-sm text-gray-500">
          ביטול
        </button>
      </div>
    </div>
  );
}

export default function Sources() {
  const [list, setList] = useState<AdminSource[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = () =>
    api<{ sources: AdminSource[] }>()
      .then((d) => (setList(d.sources), setError(null)))
      .catch((e: Error) => setError(e.message));
  useEffect(() => void load(), []);

  const act = async (id: string, body: object, confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    setBusy(id);
    try {
      await api({ id, ...body });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const on = list?.filter((s) => s.enabled) ?? [];
  const off = list?.filter((s) => !s.enabled) ?? [];
  const perDay = Math.round(on.reduce((a, s) => a + s.perDay, 0));

  return (
    <div className="mx-auto min-h-dvh max-w-2xl px-3 pb-10">
      <header className="flex items-center justify-between px-1 pt-[max(1rem,env(safe-area-inset-top))] pb-3">
        <h1 className="text-[22px] font-extrabold">מקורות</h1>
        <nav className="flex gap-4 text-sm text-blue-600 dark:text-blue-400">
          <a href="/status">סטטוס</a>
          <a href="/">חזרה לפיד ←</a>
        </nav>
      </header>
      {error && <p className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      {!list && !error && <p className="p-6 text-center text-sm text-gray-500">טוען…</p>}
      {list && (
        <>
          <p className="mb-3 px-1 text-sm text-gray-500 dark:text-gray-400">
            {on.length} מקורות פעילים · כ-{perDay} כתבות ביום · נתונים מ-7 הימים האחרונים
          </p>
          <ul className="space-y-2.5">
            {on.map((s) => (
              <SourceRow
                key={s.id}
                s={s}
                busy={busy === s.id}
                onToggle={(v) => act(s.id, { action: 'toggle', enabled: v }, v ? undefined : `לכבות את ${s.name}? הכתבות שלו יוסרו מהפיד.`)}
                onRefresh={(m) => act(s.id, { action: 'refresh', refreshMin: m })}
              />
            ))}
          </ul>
          <div className="mt-4">
            <AddSource onAdded={load} />
          </div>
          {off.length > 0 && (
            <>
              <h2 className="mt-6 mb-2 px-1 text-sm font-bold text-gray-500">כבויים</h2>
              <ul className="space-y-2.5">
                {off.map((s) => (
                  <SourceRow key={s.id} s={s} busy={busy === s.id} onToggle={(v) => act(s.id, { action: 'toggle', enabled: v })} onRefresh={() => {}} />
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}
