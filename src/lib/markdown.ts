import type { TranscriptResult } from '@/lib/innertube';
import { canonicalVideoUrl } from '@/lib/youtube-url';

const MAX_DESCRIPTION_CHARS = 800;

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

export function truncateDescription(
  description: string,
  maxChars: number = MAX_DESCRIPTION_CHARS
): string {
  const normalized = description.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return '*(Aucune description)*';
  }
  if (normalized.length <= maxChars) {
    return normalized;
  }
  const sliced = normalized.slice(0, maxChars).trimEnd();
  return `${sliced}…`;
}

export function buildVideoMarkdown(result: TranscriptResult): string {
  const { metadata, transcript, trackLabel } = result;
  const url = canonicalVideoUrl(metadata.videoId, metadata.isShort);
  const duration = formatDuration(metadata.lengthSeconds);
  const subtitlesMeta = trackLabel ?? 'Aucun';
  const description = truncateDescription(metadata.shortDescription);
  const transcriptBody = transcript ?? '*(Aucun sous-titre disponible)*';

  return [
    `# ${metadata.title}`,
    '',
    `- **Chaîne** : ${metadata.author}`,
    `- **Durée** : ${duration}`,
    `- **Sous-titres** : ${subtitlesMeta}`,
    `- **URL** : ${url}`,
    '',
    '## Description',
    '',
    description,
    '',
    '## Transcription',
    '',
    transcriptBody,
    '',
  ].join('\n');
}
