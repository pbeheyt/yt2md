const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

export interface ParsedYouTubeTarget {
  videoId: string;
  isShort: boolean;
}

export function isValidVideoId(value: string | null | undefined): value is string {
  return typeof value === 'string' && VIDEO_ID_RE.test(value);
}

function unwrapRedirectUrl(url: URL): URL {
  const host = url.hostname.toLowerCase();
  if (
    (host === 'www.youtube.com' || host === 'youtube.com') &&
    url.pathname === '/redirect'
  ) {
    const q = url.searchParams.get('q');
    if (q) {
      try {
        return new URL(q);
      } catch {
        return url;
      }
    }
  }
  if ((host === 'www.google.com' || host === 'google.com') && url.pathname === '/url') {
    const target = url.searchParams.get('q') ?? url.searchParams.get('url');
    if (target) {
      try {
        return new URL(target);
      } catch {
        return url;
      }
    }
  }
  return url;
}

export function parseYouTubeUrl(rawUrl: string | null | undefined): ParsedYouTubeTarget | null {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return null;
  }

  let url: URL;
  try {
    url = unwrapRedirectUrl(new URL(rawUrl.trim()));
  } catch {
    return null;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return null;
  }

  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const candidate = segments[0];
    return isValidVideoId(candidate) ? { videoId: candidate, isShort: false } : null;
  }

  if (!YOUTUBE_HOSTS.has(host)) {
    return null;
  }

  const first = segments[0];
  const second = segments[1];

  if (first === 'watch') {
    const v = url.searchParams.get('v');
    return isValidVideoId(v) ? { videoId: v, isShort: false } : null;
  }

  if (first === 'shorts' && isValidVideoId(second)) {
    return { videoId: second, isShort: true };
  }

  if ((first === 'live' || first === 'embed' || first === 'v') && isValidVideoId(second)) {
    return { videoId: second, isShort: false };
  }

  return null;
}

export function extractVideoId(rawUrl: string | null | undefined): string | null {
  return parseYouTubeUrl(rawUrl)?.videoId ?? null;
}

export function isYouTubePageUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) {
    return false;
  }
  try {
    const url = new URL(rawUrl);
    return YOUTUBE_HOSTS.has(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function canonicalVideoUrl(videoId: string, isShort = false): string {
  return isShort
    ? `https://www.youtube.com/shorts/${videoId}`
    : `https://www.youtube.com/watch?v=${videoId}`;
}
