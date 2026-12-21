import { describe, expect, it } from 'vitest';
import { buildVideoMarkdown, formatDuration, truncateDescription } from '@/lib/markdown';

describe('markdown', () => {
  it('formats durations properly', () => {
    expect(formatDuration(45)).toBe('0:45');
    expect(formatDuration(125)).toBe('2:05');
    expect(formatDuration(3661)).toBe('1:01:01');
  });

  it('truncates long descriptions cleanly', () => {
    expect(truncateDescription('')).toBe('*(Aucune description)*');
    expect(truncateDescription('abc', 10)).toBe('abc');
    expect(truncateDescription('abcdefghij', 5)).toBe('abcde…');
  });

  it('builds complete Markdown with transcript', () => {
    const md = buildVideoMarkdown({
      metadata: {
        videoId: 'aircAruvnKk',
        title: 'Neural Networks',
        author: '3Blue1Brown',
        lengthSeconds: 1153,
        shortDescription: 'Une super vidéo.',
        isShort: false,
      },
      transcript: 'Bonjour tout le monde.',
      trackLabel: 'fr (manuel)',
      wordCount: 4,
      source: 'ios',
    });

    expect(md).toContain('# Neural Networks');
    expect(md).toContain('- **Chaîne** : 3Blue1Brown');
    expect(md).toContain('- **Durée** : 19:13');
    expect(md).toContain('- **Sous-titres** : fr (manuel)');
    expect(md).toContain('- **URL** : https://www.youtube.com/watch?v=aircAruvnKk');
    expect(md).toContain('## Description\n\nUne super vidéo.');
    expect(md).toContain('## Transcription\n\nBonjour tout le monde.');
  });

  it('builds Markdown with explicit fallback when no subtitles exist', () => {
    const md = buildVideoMarkdown({
      metadata: {
        videoId: 'LNQR-Xot3j0',
        title: 'Silent Short',
        author: 'Creator',
        lengthSeconds: 15,
        shortDescription: '',
        isShort: true,
      },
      transcript: null,
      trackLabel: null,
      wordCount: 0,
      source: 'ios',
    });

    expect(md).toContain('- **Sous-titres** : Aucun');
    expect(md).toContain('- **URL** : https://www.youtube.com/shorts/LNQR-Xot3j0');
    expect(md).toContain('## Transcription\n\n*(Aucun sous-titre disponible)*');
  });
});
