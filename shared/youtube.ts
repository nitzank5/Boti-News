// YouTube channels as sources: every channel has a public Atom feed of its latest 15 uploads.
export const ytFeedUrl = (channelId: string) => `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;

const CHANNEL_ID = /^UC[\w-]{22}$/;

export function isYouTubeUrl(raw: string): boolean {
  try {
    return /(^|\.)youtube\.com$/i.test(new URL(raw).hostname);
  } catch {
    return false;
  }
}

/** Channel id straight from the URL when it's in it (/channel/UC…, or already a feed URL), else null. */
export function channelIdFromUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    const fromQuery = u.searchParams.get('channel_id');
    if (fromQuery && CHANNEL_ID.test(fromQuery)) return fromQuery;
    const m = /^\/channel\/(UC[\w-]{22})/.exec(u.pathname);
    return m ? m[1]! : null;
  } catch {
    return null;
  }
}

/** The channel id on a channel page (@handle, /c/…, /user/…): its canonical link. */
export function channelIdFromPage(html: string): string | null {
  const m = /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/.exec(html);
  return m ? m[1]! : null;
}

/** "Name" of a feed: its first <title>, before the first entry. */
export function feedTitle(xml: string): string | null {
  const head = xml.split(/<(entry|item)[\s>]/i)[0] ?? '';
  const m = /<title(?:\s[^>]*)?>([\s\S]*?)<\/title>/i.exec(head);
  return m ? m[1]!.replace(/<!\[CDATA\[|\]\]>/g, '').trim() || null : null;
}
