// Minimal RSS 2.0 / Atom parser (regex based; Workers have no DOMParser).
import { decodeEntities, toText, truncate, unCdata } from './text';
import { safeHttpUrl } from './url';

export const SNIPPET_MAX = 600;

export interface ParsedItem {
  title: string;
  url: string;
  snippet: string; // plain text, at most SNIPPET_MAX chars
  image: string | null;
  publishedAt: number | null; // ms, null when missing/unparseable
}

function tag(block: string, name: string): string | null {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(block);
  return m ? unCdata(m[1]).trim() : null;
}

function attr(tagText: string, name: string): string | null {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tagText);
  return m ? decodeEntities(m[2] ?? m[3] ?? '') : null;
}

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|avif)(\?|$)/i;

/** First usable image: enclosure / media:content / media:thumbnail of an image type, else first <img> in the HTML. */
function findImage(block: string, html: string): string | null {
  for (const m of block.matchAll(/<(enclosure|media:content|media:thumbnail)\b[^>]*>/gi)) {
    const url = attr(m[0], 'url');
    if (!url) continue;
    const type = attr(m[0], 'type') ?? '';
    const medium = attr(m[0], 'medium') ?? '';
    const isImage =
      m[1].toLowerCase() === 'media:thumbnail' || type.startsWith('image') || medium === 'image' || (!type && IMAGE_EXT.test(url));
    if (isImage) {
      const safe = safeHttpUrl(url);
      if (safe) return safe;
    }
  }
  const decoded = /&lt;img/i.test(html) ? decodeEntities(html) : html;
  const img = /<img\b[^>]*>/i.exec(decoded);
  return img ? safeHttpUrl(attr(img[0], 'src')) : null;
}

function parseDate(s: string | null): number | null {
  if (!s) return null;
  const t = Date.parse(toText(s));
  return Number.isFinite(t) ? t : null;
}

function parseRssItem(block: string): ParsedItem {
  const desc = tag(block, 'description') ?? '';
  const content = tag(block, 'content:encoded') ?? '';
  let link = toText(tag(block, 'link'));
  if (!link) {
    const guid = /<guid\b[^>]*>([\s\S]*?)<\/guid>/i.exec(block);
    if (guid && !/isPermaLink\s*=\s*["']false/i.test(guid[0])) link = toText(guid[1]);
  }
  return {
    title: toText(tag(block, 'title')),
    url: safeHttpUrl(link) ?? '',
    snippet: truncate(toText(desc || content), SNIPPET_MAX),
    image: findImage(block, desc + content),
    publishedAt: parseDate(tag(block, 'pubDate') ?? tag(block, 'dc:date')),
  };
}

function parseAtomEntry(block: string): ParsedItem {
  const links = [...block.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
  const alt = links.find((l) => /rel\s*=\s*["']alternate["']/i.test(l)) ?? links.find((l) => !/rel\s*=/i.test(l));
  const summary = tag(block, 'summary') ?? tag(block, 'media:description') ?? ''; // media:description: YouTube
  const content = tag(block, 'content') ?? '';
  return {
    title: toText(tag(block, 'title')),
    url: safeHttpUrl(alt ? attr(alt, 'href') : null) ?? '',
    snippet: truncate(toText(summary || content), SNIPPET_MAX),
    image: findImage(block, content + summary),
    publishedAt: parseDate(tag(block, 'published') ?? tag(block, 'updated')),
  };
}

/** Parses an RSS 2.0 or Atom document. Throws if it is neither (e.g. an HTML block page). */
export function parseFeed(xml: string): ParsedItem[] {
  let items: ParsedItem[];
  if (/<feed[\s>]/i.test(xml) && /<entry[\s>]/i.test(xml)) {
    items = [...xml.matchAll(/<entry[\s>][\s\S]*?<\/entry>/gi)].map((m) => parseAtomEntry(m[0]));
  } else if (/<rss[\s>]|<channel[\s>]|<rdf:RDF[\s>]/i.test(xml)) {
    items = [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)].map((m) => parseRssItem(m[0]));
  } else if (/<feed[\s>]/i.test(xml)) {
    items = [];
  } else {
    throw new Error('not an RSS/Atom document');
  }
  return items.filter((i) => i.title && i.url);
}
