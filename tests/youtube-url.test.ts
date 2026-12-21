import { describe, expect, it } from 'vitest';
import {
  canonicalVideoUrl,
  extractVideoId,
  isYouTubePageUrl,
  parseYouTubeUrl,
} from '@/lib/youtube-url';

describe('youtube-url', () => {
  it('parses standard watch URLs', () => {
    expect(parseYouTubeUrl('https://www.youtube.com/watch?v=aircAruvnKk&t=42s')).toEqual({
      videoId: 'aircAruvnKk',
      isShort: false,
    });
    expect(extractVideoId('https://m.youtube.com/watch?v=zjkBMFhNj_g')).toBe('zjkBMFhNj_g');
  });

  it('parses Shorts URLs and marks isShort = true', () => {
    expect(parseYouTubeUrl('https://www.youtube.com/shorts/LNQR-Xot3j0?feature=share')).toEqual({
      videoId: 'LNQR-Xot3j0',
      isShort: true,
    });
  });

  it('parses live, embed, v, and youtu.be URLs', () => {
    expect(extractVideoId('https://www.youtube.com/live/aircAruvnKk')).toBe('aircAruvnKk');
    expect(extractVideoId('https://www.youtube.com/embed/aircAruvnKk')).toBe('aircAruvnKk');
    expect(extractVideoId('https://youtu.be/aircAruvnKk?si=abc')).toBe('aircAruvnKk');
  });

  it('unwraps Google and YouTube redirect URLs', () => {
    expect(
      extractVideoId(
        'https://www.google.com/url?q=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DaircAruvnKk'
      )
    ).toBe('aircAruvnKk');
    expect(
      extractVideoId(
        'https://www.youtube.com/redirect?q=https%3A%2F%2Fyoutu.be%2FLNQR-Xot3j0'
      )
    ).toBe('LNQR-Xot3j0');
  });

  it('rejects invalid IDs and non-YouTube URLs', () => {
    expect(parseYouTubeUrl('https://www.youtube.com/watch?v=short')).toBeNull();
    expect(parseYouTubeUrl('https://www.youtube.com/')).toBeNull();
    expect(parseYouTubeUrl('https://example.com/watch?v=aircAruvnKk')).toBeNull();
    expect(parseYouTubeUrl('not-a-url')).toBeNull();
  });

  it('checks YouTube page URLs and builds canonical URLs', () => {
    expect(isYouTubePageUrl('https://www.youtube.com/shorts/LNQR-Xot3j0')).toBe(true);
    expect(isYouTubePageUrl('https://www.reddit.com/r/programming')).toBe(false);
    expect(canonicalVideoUrl('aircAruvnKk', false)).toBe(
      'https://www.youtube.com/watch?v=aircAruvnKk'
    );
    expect(canonicalVideoUrl('LNQR-Xot3j0', true)).toBe(
      'https://www.youtube.com/shorts/LNQR-Xot3j0'
    );
  });
});
