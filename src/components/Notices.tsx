import { useEffect, useState } from 'react';

/** "No connection" strip: the browser is offline, or the feed came from the service worker's cache. */
export function OfflineNotice() {
  const [cached, setCached] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const onData = (e: Event) => setCached((e as CustomEvent<boolean>).detail);
    const onNet = () => setOnline(navigator.onLine);
    addEventListener('boti:offline', onData);
    addEventListener('online', onNet);
    addEventListener('offline', onNet);
    return () => {
      removeEventListener('boti:offline', onData);
      removeEventListener('online', onNet);
      removeEventListener('offline', onNet);
    };
  }, []);
  if (online && !cached) return null;
  return (
    <div role="status" className="mx-3 mb-2.5 rounded-xl bg-amber-100 px-3 py-2 text-center text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
      אין חיבור. מוצגות הכתבות האחרונות שנשמרו.
    </div>
  );
}

const HINT_KEY = 'boti.installHint';
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** iPhone has no install prompt: explain the Share → Add to Home Screen step, once, until dismissed. */
export function InstallHint() {
  const [show, setShow] = useState(() => {
    try {
      return isIos() && !isStandalone() && !localStorage.getItem(HINT_KEY);
    } catch {
      return false;
    }
  });
  if (!show) return null;
  const close = () => {
    setShow(false);
    try {
      localStorage.setItem(HINT_KEY, '1');
    } catch {
      /* private mode */
    }
  };
  return (
    <div className="mx-3 mb-2.5 flex items-start gap-3 rounded-[18px] bg-white p-3.5 text-sm shadow-[0_1px_2px_rgba(0,0,0,.05)] dark:bg-[#17191e]">
      <img src="/icons/icon-192.png" alt="" className="size-10 shrink-0 rounded-[10px]" />
      <p className="flex-1 leading-snug">
        <b>להתקנה כאפליקציה:</b> לחצו על כפתור השיתוף{' '}
        <svg viewBox="0 0 24 24" className="inline size-4 -translate-y-px align-middle" fill="none" stroke="currentColor" strokeWidth="2" aria-label="שיתוף">
          <path d="M12 3v12M7 8l5-5 5 5M5 12v8h14v-8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>{' '}
        ואז על &quot;הוספה למסך הבית&quot;.
      </p>
      <button type="button" onClick={close} aria-label="סגירה" className="-m-1 p-1 text-lg leading-none text-gray-400">
        ×
      </button>
    </div>
  );
}
