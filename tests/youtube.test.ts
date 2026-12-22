import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { channelIdFromPage, channelIdFromUrl, feedTitle, isYouTubeUrl } from '../shared/youtube';

describe('youtube helpers', () => {
  it('recognizes channel URLs', () => {
    expect(isYouTubeUrl('https://www.youtube.com/@LinusTechTips')).toBe(true);
    expect(isYouTubeUrl('https://youtube.com/channel/x')).toBe(true);
    expect(isYouTubeUrl('https://notyoutube.com/@x')).toBe(false);
  });
  it('takes the channel id from /channel/ and feed URLs', () => {
    expect(channelIdFromUrl('https://www.youtube.com/channel/UCXuqSBlHAE6Xw-yeJA0Tunw/videos')).toBe('UCXuqSBlHAE6Xw-yeJA0Tunw');
    expect(channelIdFromUrl('https://www.youtube.com/feeds/videos.xml?channel_id=UCXuqSBlHAE6Xw-yeJA0Tunw')).toBe('UCXuqSBlHAE6Xw-yeJA0Tunw');
    expect(channelIdFromUrl('https://www.youtube.com/@LinusTechTips')).toBeNull();
  });
  it('finds the canonical channel id on a handle page', () => {
    expect(channelIdFromPage('<link rel="canonical" href="https://www.youtube.com/channel/UCXuqSBlHAE6Xw-yeJA0Tunw">')).toBe('UCXuqSBlHAE6Xw-yeJA0Tunw');
  });
  it('reads the channel name from the feed', () => {
    expect(feedTitle(readFileSync(new URL('./fixtures/youtube.xml', import.meta.url), 'utf8'))).toBe('Linus Tech Tips');
  });
});
