export interface CaptionTrack {
  baseUrl: string;
  languageCode: string;
  kind?: string;
  name?: {
    simpleText?: string;
    runs?: Array<{ text?: string }>;
  };
}

const NOISE_TAG_RE =
  /\[(?:music|musique|applause|applaudissements|laughter|rires|cheering|acclamations|silence|inaudible|♪[^\]]*)\]/gi;

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function isAsrTrack(track: CaptionTrack): boolean {
  return track.kind === 'asr';
}

export function formatTrackLabel(track: CaptionTrack): string {
  const lang = track.languageCode.toLowerCase();
  const kind = isAsrTrack(track) ? 'auto' : 'manuel';
  return `${lang} (${kind})`;
}

export function selectBestTrack(tracks: readonly CaptionTrack[]): CaptionTrack | null {
  if (tracks.length === 0) {
    return null;
  }

  const valid = tracks.filter(
    (t) => typeof t.baseUrl === 'string' && t.baseUrl.length > 0 && typeof t.languageCode === 'string'
  );
  if (valid.length === 0) {
    return null;
  }

  const manual = valid.filter((t) => !isAsrTrack(t));
  const asr = valid.filter((t) => isAsrTrack(t));

  const byPrefix = (list: readonly CaptionTrack[], prefix: string): CaptionTrack | undefined =>
    list.find((t) => t.languageCode.toLowerCase().startsWith(prefix));

  return (
    byPrefix(manual, 'fr') ??
    byPrefix(manual, 'en') ??
    byPrefix(asr, 'fr') ??
    byPrefix(asr, 'en') ??
    manual[0] ??
    asr[0] ??
    null
  );
}

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : match;
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

function cleanSegment(raw: string): string {
  const decoded = decodeHtmlEntities(raw)
    .replace(NOISE_TAG_RE, ' ')
    .replace(/♪+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return decoded;
}

export function parseJson3Transcript(raw: string): string[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return null;
  }

  const events = (parsed as { events?: unknown }).events;
  if (!Array.isArray(events)) {
    return null;
  }

  const segments: string[] = [];
  for (const event of events) {
    if (typeof event !== 'object' || event === null) {
      continue;
    }
    const segs = (event as { segs?: unknown }).segs;
    if (!Array.isArray(segs)) {
      continue;
    }
    const line = segs
      .map((seg) =>
        typeof seg === 'object' && seg !== null && typeof (seg as { utf8?: unknown }).utf8 === 'string'
          ? (seg as { utf8: string }).utf8
          : ''
      )
      .join('');
    const cleaned = cleanSegment(line);
    if (cleaned.length > 0) {
      segments.push(cleaned);
    }
  }

  return segments;
}

export function parseXmlTranscript(raw: string): string[] | null {
  if (!raw || (!raw.includes('<text') && !raw.includes('<p'))) {
    return null;
  }

  const segments: string[] = [];
  const tagRe = /<(?:text|p)\b[^>]*>([\s\S]*?)<\/(?:text|p)>/gi;
  let match: RegExpExecArray | null;

  while ((match = tagRe.exec(raw)) !== null) {
    const inner = (match[1] ?? '').replace(/<[^>]+>/g, '');
    const cleaned = cleanSegment(inner);
    if (cleaned.length > 0) {
      segments.push(cleaned);
    }
  }

  return segments.length > 0 ? segments : null;
}

export function formatTranscriptParagraphs(
  segments: readonly string[],
  targetParagraphChars = 450,
  minTailChars = 120
): string {
  const deduped: string[] = [];
  for (const seg of segments) {
    const cleaned = cleanSegment(seg);
    if (!cleaned) {
      continue;
    }
    const prev = deduped[deduped.length - 1];
    if (prev && prev.toLowerCase() === cleaned.toLowerCase()) {
      continue;
    }
    deduped.push(cleaned);
  }

  if (deduped.length === 0) {
    return '';
  }

  const paragraphs: string[] = [];
  let current = '';

  for (const piece of deduped) {
    const candidate = current ? `${current} ${piece}` : piece;
    const endsSentence = /[.!?…»"]$/.test(piece);

    if (candidate.length >= targetParagraphChars && endsSentence) {
      paragraphs.push(candidate);
      current = '';
    } else if (candidate.length >= targetParagraphChars * 1.6) {
      paragraphs.push(candidate);
      current = '';
    } else {
      current = candidate;
    }
  }

  if (current) {
    if (paragraphs.length > 0 && current.length < minTailChars) {
      paragraphs[paragraphs.length - 1] = `${paragraphs[paragraphs.length - 1]} ${current}`;
    } else {
      paragraphs.push(current);
    }
  }

  return paragraphs.join('\n\n');
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) {
    return 0;
  }
  return trimmed.split(/\s+/).length;
}
