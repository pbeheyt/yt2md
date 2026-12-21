import { describe, expect, it, vi } from 'vitest';
import { extractYouTubeTranscript } from '@/lib/innertube';

function mockResponse(body: string, status = 200): Response {
  return new Response(body, { status });
}

describe('innertube cascade', () => {
  it('succeeds on Stage 1 (IOS + json3)', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/youtubei/v1/player') && url.includes('_yt2md=ios')) {
        return mockResponse(
          JSON.stringify({
            playabilityStatus: { status: 'OK' },
            videoDetails: {
              videoId: 'aircAruvnKk',
              title: 'Neural Networks',
              author: '3Blue1Brown',
              lengthSeconds: '1153',
              shortDescription: 'Intro to NN',
            },
            captions: {
              playerCaptionsTracklistRenderer: {
                captionTracks: [
                  { baseUrl: 'https://www.youtube.com/api/timedtext?v=aircAruvnKk', languageCode: 'fr' },
                ],
              },
            },
          })
        );
      }
      if (url.includes('/api/timedtext') && url.includes('fmt=json3') && url.includes('_yt2md=ios')) {
        return mockResponse(
          JSON.stringify({
            events: [{ segs: [{ utf8: 'Bienvenue dans cette vidéo.' }] }],
          })
        );
      }
      return mockResponse('not found', 404);
    });

    const result = await extractYouTubeTranscript('aircAruvnKk', false, {
      fetchImpl: fetchMock,
    });

    expect(result.source).toBe('ios');
    expect(result.trackLabel).toBe('fr (manuel)');
    expect(result.transcript).toBe('Bienvenue dans cette vidéo.');
    expect(result.wordCount).toBe(4);
  });

  it('falls back to Stage 2 (ANDROID + XML) when Stage 1 fails', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('_yt2md=ios')) {
        return mockResponse('forbidden', 403);
      }
      if (url.includes('/youtubei/v1/player') && url.includes('_yt2md=android')) {
        return mockResponse(
          JSON.stringify({
            playabilityStatus: { status: 'OK' },
            videoDetails: {
              videoId: 'zjkBMFhNj_g',
              title: 'Intro to LLMs',
              author: 'Andrej Karpathy',
              lengthSeconds: '3600',
              shortDescription: 'LLM talk',
            },
            captions: {
              playerCaptionsTracklistRenderer: {
                captionTracks: [
                  {
                    baseUrl: 'https://www.youtube.com/api/timedtext?v=zjkBMFhNj_g',
                    languageCode: 'en',
                    kind: 'asr',
                  },
                ],
              },
            },
          })
        );
      }
      if (url.includes('/api/timedtext') && url.includes('_yt2md=android')) {
        return mockResponse('<transcript><text start="0">Hello world.</text></transcript>');
      }
      return mockResponse('error', 500);
    });

    const result = await extractYouTubeTranscript('zjkBMFhNj_g', false, {
      fetchImpl: fetchMock,
    });

    expect(result.source).toBe('android');
    expect(result.trackLabel).toBe('en (auto)');
    expect(result.transcript).toBe('Hello world.');
  });

  it('falls back to Stage 3 (page context) when Stage 1 and Stage 2 fail', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => mockResponse('forbidden', 403));

    const result = await extractYouTubeTranscript('LNQR-Xot3j0', true, {
      fetchImpl: fetchMock,
      fetchFromPageContext: async (videoId) => ({
        metadata: {
          videoId,
          title: 'My Short',
          author: 'Creator',
          lengthSeconds: 30,
          shortDescription: 'Short desc',
        },
        trackLabel: 'en (auto)',
        rawTranscript: JSON.stringify({
          events: [{ segs: [{ utf8: 'Quick tip here.' }] }],
        }),
        format: 'json3',
      }),
    });

    expect(result.source).toBe('page');
    expect(result.metadata.isShort).toBe(true);
    expect(result.transcript).toBe('Quick tip here.');
  });

  it('returns transcript: null cleanly when video has no captions', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      mockResponse(
        JSON.stringify({
          playabilityStatus: { status: 'OK' },
          videoDetails: {
            videoId: 'LNQR-Xot3j0',
            title: 'Silent Short',
            author: 'Creator',
            lengthSeconds: '15',
            shortDescription: 'No speech',
          },
          captions: { playerCaptionsTracklistRenderer: { captionTracks: [] } },
        })
      )
    );

    const result = await extractYouTubeTranscript('LNQR-Xot3j0', true, {
      fetchImpl: fetchMock,
    });

    expect(result.transcript).toBeNull();
    expect(result.trackLabel).toBeNull();
    expect(result.wordCount).toBe(0);
    expect(result.metadata.title).toBe('Silent Short');
  });
});
