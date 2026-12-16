// Text helpers for HTML/XML without a DOM (Workers have none).
const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—',
  hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', laquo: '«', raquo: '»', bull: '•',
};

function decodeOnce(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

/** Decodes HTML entities. Twice, because some feeds double-encode (Globes: "&amp;#8226;"). */
export function decodeEntities(s: string): string {
  const once = decodeOnce(s);
  return /&(#x[0-9a-f]+|#\d+|[a-z]+);/i.test(once) ? decodeOnce(once) : once;
}

/** Removes a CDATA wrapper (or stray CDATA markers). */
export function unCdata(s: string): string {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
}

/** HTML fragment (possibly entity-encoded, as in RSS descriptions) -> clean single-line text. */
export function toText(html: string | null | undefined): string {
  if (!html) return '';
  let s = unCdata(html);
  // An entity-encoded fragment ("&lt;p&gt;...") becomes real HTML first, so its tags are removed too.
  if (/&lt;\/?[a-z]/i.test(s)) s = decodeOnce(s);
  s = s
    .replace(/<(script|style|figcaption)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/p>|<\/div>|<\/li>/gi, ' ')
    .replace(/<[^>]*>/g, ' ');
  return decodeEntities(s).replace(/\s+/g, ' ').trim();
}

/** Cuts to at most `max` characters, at a word boundary when one is near, with an ellipsis. */
export function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.8 ? cut.slice(0, space) : cut).trimEnd() + '…';
}
