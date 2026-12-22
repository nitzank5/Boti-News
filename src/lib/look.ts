import type { Topic } from '../../shared/topics';

/** Topic accent (dot + label). Full class strings so Tailwind sees them. */
export const TOPIC_TEXT: Record<Topic, string> = {
  news: 'text-[#e5484d] dark:text-[#ff6369]',
  economy: 'text-[#12a594] dark:text-[#0bd8b6]',
  tech: 'text-[#8e4ec6] dark:text-[#bf7af0]',
  cars: 'text-[#f76b15] dark:text-[#ff801f]',
  videos: 'text-[#e5484d] dark:text-[#ff6369]',
};

/** Neutral per-source colors for the small initial circles (not brand colors). */
const PALETTE = ['#e5484d', '#3e63dd', '#e2a336', '#12a594', '#8e4ec6', '#0090ff', '#d6409f', '#f76b15'];
export function sourceColor(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return PALETTE[h % PALETTE.length]!;
}

/** Text size: three steps, saved on this device, applied by scaling the root font size. */
export const FONT_STEPS = [
  { scale: 1, label: 'רגיל' },
  { scale: 1.125, label: 'גדול' },
  { scale: 1.25, label: 'גדול מאוד' },
] as const;
const KEY = 'boti.fontStep';
export function getFontStep(): number {
  const n = Number(localStorage.getItem(KEY));
  return Number.isInteger(n) && n >= 0 && n < FONT_STEPS.length ? n : 0;
}
export function applyFontStep(step: number) {
  document.documentElement.style.fontSize = `${FONT_STEPS[step]!.scale * 100}%`;
  try {
    localStorage.setItem(KEY, String(step));
  } catch {
    /* private mode */
  }
}
