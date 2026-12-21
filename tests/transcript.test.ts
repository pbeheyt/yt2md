import { describe, expect, it } from 'vitest';
import {
  decodeHtmlEntities,
  formatTrackLabel,
  formatTranscriptParagraphs,
  parseJson3Transcript,
  parseXmlTranscript,
  selectBestTrack,
  type CaptionTrack,
} from '@/lib/transcript';

describe('transcript', () => {
  it('selects tracks in strict priority order: manual fr > manual en > asr fr > asr en > other manual > other asr', () => {
    const tracks: CaptionTrack[] = [
      { baseUrl: 'https://yt/es-asr', languageCode: 'es', kind: 'asr' },
      { baseUrl: 'https://yt/de', languageCode: 'de' },
      { baseUrl: 'https://yt/en-asr', languageCode: 'en', kind: 'asr' },
      { baseUrl: 'https://yt/fr-asr', languageCode: 'fr', kind: 'asr' },
      { baseUrl: 'https://yt/en', languageCode: 'en' },
      { baseUrl: 'https://yt/fr-FR', languageCode: 'fr-FR' },
    ];

    expect(selectBestTrack(tracks)?.languageCode).toBe('fr-FR');
    expect(selectBestTrack(tracks.slice(0, 5))?.languageCode).toBe('en');
    expect(selectBestTrack(tracks.slice(0, 4))?.languageCode).toBe('fr');
    expect(selectBestTrack(tracks.slice(0, 3))?.languageCode).toBe('en');
    expect(selectBestTrack(tracks.slice(0, 2))?.languageCode).toBe('de');
    expect(selectBestTrack(tracks.slice(0, 1))?.languageCode).toBe('es');
    expect(selectBestTrack([])).toBeNull();
  });

  it('formats track labels cleanly', () => {
    expect(formatTrackLabel({ baseUrl: 'x', languageCode: 'fr-FR' })).toBe('fr-fr (manuel)');
    expect(formatTrackLabel({ baseUrl: 'x', languageCode: 'en', kind: 'asr' })).toBe('en (auto)');
  });

  it('decodes HTML/XML entities', () => {
    expect(decodeHtmlEntities('A &amp; B &#39;quoted&#39; &quot;ok&quot; &#x2014; fin')).toBe(
      'A & B \'quoted\' "ok" — fin'
    );
  });

  it('parses JSON3 transcripts and strips noise tags', () => {
    const json3 = JSON.stringify({
      events: [
        { segs: [{ utf8: '[Music]' }] },
        { segs: [{ utf8: 'Bonjour ' }, { utf8: 'tout le monde.' }] },
        { segs: [{ utf8: '[Applause] Super vidéo !' }] },
      ],
    });
    expect(parseJson3Transcript(json3)).toEqual(['Bonjour tout le monde.', 'Super vidéo !']);
    expect(parseJson3Transcript('{invalid')).toBeNull();
  });

  it('parses XML timedtext transcripts', () => {
    const xml =
      '<transcript><text start="0" dur="2">Hello &amp; welcome.</text><text start="2" dur="2">[Music]</text><text start="4" dur="2">Second line.</text></transcript>';
    expect(parseXmlTranscript(xml)).toEqual(['Hello & welcome.', 'Second line.']);
    expect(parseXmlTranscript('<html>not xml</html>')).toBeNull();
  });

  it('deduplicates consecutive segments and groups into paragraphs without short orphan tails', () => {
    const result = formatTranscriptParagraphs(
      [
        'Première phrase.',
        'Première phrase.',
        'Deuxième phrase assez longue pour dépasser la limite.',
        'Troisième phrase suffisamment longue pour former un vrai paragraphe.',
      ],
      40,
      20
    );
    expect(result).toBe(
      'Première phrase. Deuxième phrase assez longue pour dépasser la limite.\n\nTroisième phrase suffisamment longue pour former un vrai paragraphe.'
    );

    const noOrphan = formatTranscriptParagraphs(
      [
        'Une longue phrase sans ponctuation qui dépasse le seuil fixe de caractères',
        'le multi de GTA VI.',
      ],
      40,
      100
    );
    expect(noOrphan).toBe(
      'Une longue phrase sans ponctuation qui dépasse le seuil fixe de caractères le multi de GTA VI.'
    );
  });
});
