/** Normalized URL for de-duplication: no utm_* (or similar tracking) params, no fragment, lower-case host. */
export function normalizeUrl(raw: string): string {
  try {
    const u = new URL(raw.trim());
    u.hash = '';
    u.hostname = u.hostname.toLowerCase();
    for (const k of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$|ref$|ref_src$)/i.test(k)) u.searchParams.delete(k);
    }
    u.search = u.searchParams.toString() ? `?${u.searchParams.toString()}` : '';
    return u.toString();
  } catch {
    return raw.trim();
  }
}

/** Item id: first 16 hex chars of SHA-256 of the normalized URL. */
export async function itemId(url: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalizeUrl(url))));
  return [...d.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Only http(s) URLs are stored and linked to. */
export function safeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}
