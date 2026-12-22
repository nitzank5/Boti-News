import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseFeed, SNIPPET_MAX } from '../shared/feed';
import { normalizeUrl, itemId } from '../shared/url';
import { toText, truncate } from '../shared/text';

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}.xml`, import.meta.url), 'utf8');

describe('parseFeed on real feeds (Dec 2026)', () => {
  it.each(['ynet2', 'walla', 'maariv', 'globes', 'gcars', 'verge'])('%s: 3 items with title, url, date, clean snippet', (name) => {
    const items = parseFeed(fx(name));
    expect(items).toHaveLength(3);
    for (const i of items) {
      expect(i.title.length).toBeGreaterThan(5);
      expect(i.url).toMatch(/^https:\/\//);
      expect(i.publishedAt).toBeGreaterThan(Date.UTC(2026, 0, 1));
      expect(i.snippet.length).toBeGreaterThan(20);
      expect(i.snippet.length).toBeLessThanOrEqual(SNIPPET_MAX);
      expect(i.snippet).not.toMatch(/<[a-z/]|&[a-z#0-9]+;/i);
      expect(i.title).not.toMatch(/<[a-z/]|&[a-z#0-9]+;|CDATA/i);
    }
  });

  it('ynet: image from the <img> inside the description', () => {
    expect(parseFeed(fx('ynet2'))[0].image).toMatch(/^https:\/\/ynet-pic\d\.yit\.co\.il\//);
  });

  it('maariv: image from the entity-encoded <img>', () => {
    expect(parseFeed(fx('maariv'))[0].image).toMatch(/^https:\/\/images\.maariv\.co\.il\//);
  });

  it('globes: media:content image, double-encoded bullet decoded', () => {
    const items = parseFeed(fx('globes'));
    expect(items[0].image).toMatch(/cloudinary\.com\/globes/);
    expect(items.some((i) => i.snippet.includes('•'))).toBe(true);
  });

  it('walla: video enclosures are not used as images', () => {
    for (const i of parseFeed(fx('walla'))) expect(i.image ?? '').not.toMatch(/m3u8/);
  });

  it('verge (Atom): alternate link, published date, figure image', () => {
    const [first] = parseFeed(fx('verge'));
    expect(first.url).toMatch(/^https:\/\/www\.theverge\.com\//);
    expect(first.image).toMatch(/^https:\/\/platform\.theverge\.com\//);
    expect(first.image).not.toContain('&#038;');
  });

  it('rejects an HTML block page', () => {
    expect(() => parseFeed('<!DOCTYPE html><html><head><title>Attention Required!</title></head></html>')).toThrow();
  });
});

describe('url', () => {
  it('removes utm params and fragments', () => {
    expect(normalizeUrl('https://WWW.Globes.co.il/news/article.aspx?did=1&utm_source=x#utm_source=RSS')).toBe(
      'https://www.globes.co.il/news/article.aspx?did=1',
    );
  });
  it('same id for the same article with tracking noise', async () => {
    expect(await itemId('https://a.com/x?utm_medium=rss')).toBe(await itemId('https://a.com/x#top'));
  });
});

describe('text', () => {
  it('strips HTML and decodes entities', () => {
    expect(toText('<p>a &amp; b</p><br/>c')).toBe('a & b c');
  });
  it('truncates at a word boundary', () => {
    const t = truncate('word '.repeat(200), 600);
    expect(t.length).toBeLessThanOrEqual(600);
    expect(t.endsWith('…')).toBe(true);
  });
});

describe('YouTube channel feed', () => {
  const items = parseFeed(readFileSync(new URL('./fixtures/youtube.xml', import.meta.url), 'utf8'));
  it('reads videos with link, thumbnail and description', () => {
    expect(items.length).toBe(15);
    expect(items[0]!.url).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=/);
    expect(items[0]!.image).toMatch(/ytimg\.com\/vi\/.+\/hqdefault\.jpg/);
    expect(items[0]!.snippet.length).toBeGreaterThan(20);
  });
});
