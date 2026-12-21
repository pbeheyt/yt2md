import {
  countWords,
  formatTrackLabel,
  formatTranscriptParagraphs,
  parseJson3Transcript,
  parseXmlTranscript,
  selectBestTrack,
  type CaptionTrack,
} from '@/lib/transcript';

export const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;

export interface VideoMetadata {
  videoId: string;
  title: string;
  author: string;
  lengthSeconds: number;
  shortDescription: string;
  isShort: boolean;
}

export type ExtractionSource = 'ios' | 'android' | 'page';

export interface TranscriptResult {
  metadata: VideoMetadata;
  transcript: string | null;
  trackLabel: string | null;
  wordCount: number;
  source: ExtractionSource;
}

export interface PageFallbackPayload {
  metadata: Partial<VideoMetadata> & { videoId: string };
  trackLabel: string | null;
  rawTranscript: string | null;
  format: 'json3' | 'xml';
}

export interface InnertubeDeps {
  fetchImpl?: typeof fetch;
  fetchFromPageContext?: (videoId: string) => Promise<PageFallbackPayload | null>;
}

interface InnertubePlayerResponse {
  playabilityStatus?: {
    status?: string;
    reason?: string;
  };
  videoDetails?: {
    videoId?: string;
    title?: string;
    author?: string;
    lengthSeconds?: string;
    shortDescription?: string;
  };
  captions?: {
    playerCaptionsTracklistRenderer?: {
      captionTracks?: CaptionTrack[];
    };
  };
}

const IOS_CLIENT = {
  clientName: 'IOS',
  clientVersion: '20.10.4',
  deviceMake: 'Apple',
  deviceModel: 'iPhone16,2',
  osName: 'iPhone',
  osVersion: '18.3.2.22D82',
  hl: 'en',
  gl: 'US',
} as const;

const ANDROID_CLIENT = {
  clientName: 'ANDROID',
  clientVersion: '20.10.38',
  androidSdkVersion: 34,
  hl: 'en',
  gl: 'US',
} as const;

export async function readTextWithLimit(
  response: Response,
  maxBytes: number = MAX_RESPONSE_BYTES
): Promise<string> {
  const contentLength = response.headers?.get?.('content-length');
  if (contentLength) {
    const declared = Number.parseInt(contentLength, 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new Error(`Response exceeds ${maxBytes} bytes limit`);
    }
  }

  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) {
      throw new Error(`Response exceeds ${maxBytes} bytes limit`);
    }
    return text;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let result = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new Error(`Response exceeds ${maxBytes} bytes limit`);
      }
      result += decoder.decode(value, { stream: true });
    }
    result += decoder.decode();
    return result;
  } finally {
    reader.releaseLock();
  }
}

function appendQueryParam(url: string, key: string, value: string): string {
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}${key}=${encodeURIComponent(value)}`;
}

function extractMetadata(
  videoId: string,
  isShort: boolean,
  details?: InnertubePlayerResponse['videoDetails']
): VideoMetadata {
  const parsedLength = Number.parseInt(details?.lengthSeconds ?? '0', 10);
  return {
    videoId,
    title: details?.title?.trim() || `Vidéo YouTube (${videoId})`,
    author: details?.author?.trim() || 'Inconnu',
    lengthSeconds: Number.isFinite(parsedLength) && parsedLength >= 0 ? parsedLength : 0,
    shortDescription: details?.shortDescription?.trim() ?? '',
    isShort,
  };
}

async function fetchInnertubeStage(
  videoId: string,
  isShort: boolean,
  stage: 'ios' | 'android',
  fetchImpl: typeof fetch
): Promise<TranscriptResult | null> {
  const client = stage === 'ios' ? IOS_CLIENT : ANDROID_CLIENT;
  const playerUrl = `https://www.youtube.com/youtubei/v1/player?prettyPrint=false&_yt2md=${stage}`;

  const playerRes = await fetchImpl(playerUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ context: { client }, videoId }),
  });

  if (!playerRes.ok) {
    return null;
  }

  const playerText = await readTextWithLimit(playerRes);
  let data: InnertubePlayerResponse;
  try {
    data = JSON.parse(playerText) as InnertubePlayerResponse;
  } catch {
    return null;
  }

  if (data.playabilityStatus?.status && data.playabilityStatus.status !== 'OK') {
    return null;
  }

  if (data.videoDetails?.videoId && data.videoDetails.videoId !== videoId) {
    return null;
  }

  const metadata = extractMetadata(videoId, isShort, data.videoDetails);
  const tracks = data.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  const bestTrack = selectBestTrack(tracks);

  if (!bestTrack) {
    return {
      metadata,
      transcript: null,
      trackLabel: null,
      wordCount: 0,
      source: stage,
    };
  }

  let captionUrl = bestTrack.baseUrl;
  if (stage === 'ios' && !captionUrl.includes('fmt=json3')) {
    captionUrl = appendQueryParam(captionUrl, 'fmt', 'json3');
  }
  captionUrl = appendQueryParam(captionUrl, '_yt2md', stage);

  const subRes = await fetchImpl(captionUrl);
  if (!subRes.ok) {
    return null;
  }

  const subText = await readTextWithLimit(subRes);
  const segments =
    stage === 'ios' ? parseJson3Transcript(subText) : parseXmlTranscript(subText);

  if (!segments || segments.length === 0) {
    return null;
  }

  const transcript = formatTranscriptParagraphs(segments);
  if (!transcript) {
    return null;
  }

  return {
    metadata,
    transcript,
    trackLabel: formatTrackLabel(bestTrack),
    wordCount: countWords(transcript),
    source: stage,
  };
}

function buildResultFromPageFallback(
  videoId: string,
  isShort: boolean,
  payload: PageFallbackPayload
): TranscriptResult | null {
  if (payload.metadata.videoId !== videoId) {
    return null;
  }

  const metadata: VideoMetadata = {
    videoId,
    title: payload.metadata.title?.trim() || `Vidéo YouTube (${videoId})`,
    author: payload.metadata.author?.trim() || 'Inconnu',
    lengthSeconds: payload.metadata.lengthSeconds ?? 0,
    shortDescription: payload.metadata.shortDescription?.trim() ?? '',
    isShort,
  };

  if (!payload.rawTranscript) {
    return {
      metadata,
      transcript: null,
      trackLabel: null,
      wordCount: 0,
      source: 'page',
    };
  }

  const segments =
    payload.format === 'json3'
      ? parseJson3Transcript(payload.rawTranscript)
      : parseXmlTranscript(payload.rawTranscript);

  if (!segments || segments.length === 0) {
    return {
      metadata,
      transcript: null,
      trackLabel: null,
      wordCount: 0,
      source: 'page',
    };
  }

  const transcript = formatTranscriptParagraphs(segments);
  return {
    metadata,
    transcript: transcript || null,
    trackLabel: transcript ? payload.trackLabel : null,
    wordCount: countWords(transcript),
    source: 'page',
  };
}

export async function extractYouTubeTranscript(
  videoId: string,
  isShort = false,
  deps: InnertubeDeps = {}
): Promise<TranscriptResult> {
  const fetchImpl = deps.fetchImpl ?? fetch;

  try {
    const iosResult = await fetchInnertubeStage(videoId, isShort, 'ios', fetchImpl);
    if (iosResult) {
      return iosResult;
    }
  } catch (error) {
    console.warn('[yt2md] Stage 1 (IOS) failed:', error);
  }

  try {
    const androidResult = await fetchInnertubeStage(videoId, isShort, 'android', fetchImpl);
    if (androidResult) {
      return androidResult;
    }
  } catch (error) {
    console.warn('[yt2md] Stage 2 (ANDROID) failed:', error);
  }

  if (deps.fetchFromPageContext) {
    try {
      const pagePayload = await deps.fetchFromPageContext(videoId);
      if (pagePayload) {
        const pageResult = buildResultFromPageFallback(videoId, isShort, pagePayload);
        if (pageResult) {
          return pageResult;
        }
      }
    } catch (error) {
      console.warn('[yt2md] Stage 3 (page fallback) failed:', error);
    }
  }

  throw new Error('Impossible d’extraire la transcription YouTube.');
}
