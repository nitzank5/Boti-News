const TZ = 'Asia/Jerusalem';
const hm = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const dm = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, day: 'numeric', month: 'numeric' });

/** "עכשיו", "לפני 12 דק'", "לפני 3 שע'", "אתמול 21:40", "14.12 09:30". Israel time. */
export function relativeTime(ms: number, now = Date.now()): string {
  const diff = Math.max(0, now - ms);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return 'עכשיו';
  if (min < 60) return `לפני ${min} דק'`;
  const h = Math.floor(min / 60);
  if (h < 6) return h === 1 ? 'לפני שעה' : `לפני ${h} שע'`;
  const d = new Date(ms);
  const today = dayKey.format(now);
  const yesterday = dayKey.format(now - 24 * 3600_000);
  const k = dayKey.format(d);
  if (k === today) return `היום ${hm.format(d)}`;
  if (k === yesterday) return `אתמול ${hm.format(d)}`;
  return `${dm.format(d)} ${hm.format(d)}`;
}
