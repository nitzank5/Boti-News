import { useEffect, useState } from 'react';
import { TOPICS } from '../shared/topics';
import type { ClusterDecision, Health, StatusResponse } from '../shared/types';
import { relativeTime } from './lib/format';

const topicLabel = (t: string) => TOPICS.find((x) => x.id === t)?.label ?? t;
const DOT: Record<Health, string> = { ok: 'bg-emerald-500', warn: 'bg-amber-500', error: 'bg-red-500' };
const usd = (n: number) => (n < 0.01 && n > 0 ? '<$0.01' : `$${n.toFixed(2)}`);
const num = (n: number) => n.toLocaleString('en-US');
const ago = (ms: number | null, now: number) => (ms == null ? 'אף פעם' : relativeTime(ms, now));

const Dot = ({ h }: { h: Health }) => <span className={`inline-block size-2.5 shrink-0 rounded-full ${DOT[h]}`} aria-label={h} />;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-slate-200 px-4 py-4 dark:border-slate-800">
      <h2 className="mb-3 text-sm font-bold text-slate-500 dark:text-slate-400">{title}</h2>
      {children}
    </section>
  );
}

const DECISION: Record<ClusterDecision['decision'], { label: string; cls: string }> = {
  join: { label: 'צורף', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' },
  rejected: { label: 'נדחה בקוד', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
  new: { label: 'חדש', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
};

export default function Status() {
  const [data, setData] = useState<StatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () =>
    fetch(`/api/status?t=${Date.now()}`)
      .then((r) => (r.ok ? (r.json() as Promise<StatusResponse>) : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => (setData(d), setError(null)))
      .catch((e: Error) => setError(e.message));

  useEffect(() => {
    void load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, []);

  const now = data?.now ?? Date.now();
  const bad = data?.sources.filter((s) => s.health !== 'ok').length ?? 0;

  return (
    <div className="mx-auto min-h-dvh max-w-2xl pb-10">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-[#f2f3f5]/95 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur dark:border-slate-800 dark:bg-[#0b0c0f]/95">
        <h1 className="text-lg font-bold">סטטוס</h1>
        <nav className="flex gap-4 text-sm text-blue-600 dark:text-blue-400">
          <a href="/sources">ניהול מקורות</a>
          <a href="/">חזרה לפיד ←</a>
        </nav>
      </header>

      {error && <p className="p-4 text-sm text-red-600">לא הצלחנו לטעון: {error}</p>}
      {!data && !error && <p className="p-6 text-center text-sm text-slate-500">טוען…</p>}

      {data && (
        <>
          <Section title="מערכת">
            <div className="flex items-center gap-2 text-sm">
              <Dot h={data.worker.health} />
              <span>
                ריצה אחרונה של ה-Worker: <b>{ago(data.worker.lastRunAt, now)}</b>
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-2 text-sm">
              <Dot h={bad === 0 ? 'ok' : data.sources.some((s) => s.health === 'error') ? 'error' : 'warn'} />
              <span>{bad === 0 ? `כל ${data.sources.length} המקורות תקינים` : `${bad} מקורות דורשים תשומת לב`}</span>
            </div>
          </Section>

          <Section title="מקורות">
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.sources.map((s) => (
                <li key={s.id} className="py-2.5">
                  <div className="flex items-center gap-2">
                    <Dot h={s.health} />
                    <span className="font-medium">{s.name}</span>
                    <span className="text-xs text-slate-500">· {topicLabel(s.topic)}</span>
                    {!s.enabled && <span className="text-xs text-amber-600">מושבת</span>}
                    <span className="ms-auto text-xs text-slate-500 tabular-nums">{s.items24h} ב-24 שעות</span>
                  </div>
                  <div className="ms-4.5 mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    עדכון אחרון: {ago(s.lastOkAt, now)} · כתבה אחרונה: {ago(s.lastItemAt, now)} · כל {s.refreshMin} דק'
                  </div>
                  {s.lastError && (
                    <div dir="auto" className="ms-4.5 mt-0.5 text-xs break-words text-red-600 dark:text-red-400">
                      {s.failCount > 0 ? `${s.failCount} כשלונות ברצף · ` : ''}
                      {s.lastError}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Section>

          <Section title="עלות AI">
            {!data.ai.hasRun ? (
              <p className="text-sm text-slate-500">אין עדיין שימוש ב-AI בשבוע האחרון.</p>
            ) : (
              <>
                <div className="flex items-baseline justify-between">
                  <span className="text-sm">היום (UTC)</span>
                  <span className="text-2xl font-bold tabular-nums">{usd(data.ai.today.costUsd)}</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full ${(data.ai.today.tokensIn + data.ai.today.tokensOut) / data.ai.cap > 0.8 ? 'bg-red-500' : 'bg-blue-600'}`}
                    style={{ width: `${Math.min(100, ((data.ai.today.tokensIn + data.ai.today.tokensOut) / data.ai.cap) * 100)}%` }}
                  />
                </div>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {num(data.ai.today.tokensIn + data.ai.today.tokensOut)} מתוך {num(data.ai.cap)} טוקנים (תקרה יומית) · {data.ai.today.calls} קריאות
                  {data.ai.today.errors > 0 && <span className="text-red-600"> · {data.ai.today.errors} נכשלו</span>}
                </p>
                <table className="mt-3 w-full text-xs tabular-nums">
                  <thead className="text-slate-500">
                    <tr>
                      <th className="py-1 text-start font-normal">יום</th>
                      <th className="text-start font-normal">קריאות</th>
                      <th className="text-start font-normal">טוקנים</th>
                      <th className="text-end font-normal">עלות</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.ai.days.map((d) => (
                      <tr key={d.day} className="border-t border-slate-100 dark:border-slate-800">
                        <td className="py-1">{d.day.slice(5).split('-').reverse().join('.')}</td>
                        <td>{d.calls}</td>
                        <td>{num(d.tokensIn + d.tokensOut)}</td>
                        <td className="text-end">{usd(d.costUsd)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-300 font-medium dark:border-slate-700">
                      <td className="py-1">7 ימים</td>
                      <td>{data.ai.days.reduce((a, d) => a + d.calls, 0)}</td>
                      <td>{num(data.ai.days.reduce((a, d) => a + d.tokensIn + d.tokensOut, 0))}</td>
                      <td className="text-end">{usd(data.ai.days.reduce((a, d) => a + d.costUsd, 0))}</td>
                    </tr>
                  </tfoot>
                </table>
                <p className="mt-2 text-[11px] text-slate-400">
                  {data.ai.model} · הערכה לפי מחירון ($0.10 / $0.50 למיליון טוקנים). החשבון המדויק ב-Claude Console.
                </p>
              </>
            )}
            {data.ai.lastError && (
              <p dir="auto" className="mt-2 text-xs break-words text-red-600 dark:text-red-400">
                שגיאת AI אחרונה ({ago(data.ai.lastError.at, now)}, {topicLabel(data.ai.lastError.topic)}): {data.ai.lastError.error}
              </p>
            )}
          </Section>

          <Section title="קיבוץ">
            <p className="text-sm">
              <b>{data.clustering.groups24h}</b> קבוצות של 2+ כתבות ב-24 השעות האחרונות
            </p>
            <p className="mt-1 text-xs text-slate-500">
              ממתינות: {data.clustering.counts.pending ?? 0} · טופלו: {data.clustering.counts.done ?? 0} · נכשלו: {data.clustering.counts.failed ?? 0}
            </p>
            <h3 className="mt-4 mb-2 text-xs font-bold text-slate-500">החלטות אחרונות (צירופים ודחיות)</h3>
            {data.clustering.decisions.length === 0 && <p className="text-xs text-slate-500">אין עדיין.</p>}
            <ul className="space-y-3">
              {data.clustering.decisions.map((d, k) => (
                <li key={k} className="text-sm">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className={`rounded px-1.5 py-px ${DECISION[d.decision].cls}`}>{DECISION[d.decision].label}</span>
                    <span>{ago(d.at, now)}</span>
                    {d.reason && <span dir="auto" className="truncate">· {d.reason}</span>}
                  </div>
                  <a href={d.item.url} target="_blank" rel="noopener noreferrer" dir="auto" className="mt-0.5 block hover:underline">
                    <span className="text-slate-500">{d.item.source}:</span> {d.item.title}
                  </a>
                  {d.decision === 'join' && d.cluster.leadTitle && (
                    <div dir="auto" className="text-xs text-slate-500">
                      ← לקבוצה: {d.cluster.leadTitle}
                      {d.cluster.size ? ` (${d.cluster.size})` : ''}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Section>
        </>
      )}
    </div>
  );
}
