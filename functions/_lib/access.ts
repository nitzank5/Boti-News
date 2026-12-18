// Verifies the Cloudflare Access token on admin requests (defense in depth: Access also blocks at the edge).
// Needs ACCESS_TEAM_DOMAIN (e.g. https://team.cloudflareaccess.com) and ACCESS_AUD (the application's AUD tag).
interface Jwk extends JsonWebKey {
  kid: string;
}
let certs: { at: number; keys: Jwk[] } | null = null;

const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function keys(team: string): Promise<Jwk[]> {
  if (certs && Date.now() - certs.at < 3600_000) return certs.keys;
  const r = await fetch(`${team}/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error('certs');
  certs = { at: Date.now(), keys: ((await r.json()) as { keys: Jwk[] }).keys };
  return certs.keys;
}

/** Returns the signed-in email, or null if the token is missing or invalid. */
export async function accessEmail(req: Request, team: string | undefined, aud: string | undefined): Promise<string | null> {
  if (!team || !aud) return null; // not configured: fail closed
  const token = req.headers.get('cf-access-jwt-assertion');
  if (!token) return null;
  const [h, p, sig] = token.split('.');
  if (!h || !p || !sig) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(b64url(h))) as { kid?: string; alg?: string };
    if (header.alg !== 'RS256') return null;
    const jwk = (await keys(team.replace(/\/+$/, ''))).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(sig), new TextEncoder().encode(`${h}.${p}`));
    if (!ok) return null;
    const claims = JSON.parse(new TextDecoder().decode(b64url(p))) as { aud?: string | string[]; exp?: number; iss?: string; email?: string };
    const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!auds.includes(aud)) return null;
    if (!claims.exp || claims.exp * 1000 < Date.now()) return null;
    if (claims.iss !== team.replace(/\/+$/, '')) return null;
    return claims.email ?? null;
  } catch {
    return null;
  }
}
