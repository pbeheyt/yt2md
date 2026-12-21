import { describe, expect, it, vi } from 'vitest';
import {
  createBackgroundController,
  readYouTubePageFallback,
  type BackgroundRuntime,
} from '@/lib/background-controller';

describe('background-controller', () => {
  it('registers scoped context menus for YouTube page and YouTube links', async () => {
    const created: Array<Record<string, unknown>> = [];
    const runtime: BackgroundRuntime = {
      actionApi: {
        setBadgeBackgroundColor: vi.fn(),
        setBadgeText: vi.fn(),
        onClicked: { addListener: vi.fn() },
      },
      scripting: { executeScript: vi.fn(async () => [{ result: { status: 'ok', result: { ok: true, copied: true } } }]) },
      contextMenus: {
        removeAll: vi.fn(),
        create: vi.fn((props, cb) => {
          created.push(props);
          cb?.();
        }),
        onClicked: { addListener: vi.fn() },
      },
      runtime: {
        onInstalled: { addListener: vi.fn() },
        onStartup: { addListener: vi.fn() },
      },
      tabs: { TAB_ID_NONE: -1 },
    };

    const controller = createBackgroundController(runtime);
    await controller.registerContextMenus();

    expect(created).toHaveLength(2);
    expect(created[0]).toMatchObject({
      id: 'yt2md-copy-page',
      contexts: ['page'],
      documentUrlPatterns: ['*://*.youtube.com/*'],
    });
    expect(created[1]).toMatchObject({
      id: 'yt2md-copy-link',
      contexts: ['link'],
      targetUrlPatterns: ['*://*.youtube.com/*', '*://youtu.be/*'],
    });
  });

  it('rejects stale SPA playerResponse in readYouTubePageFallback when videoId mismatches', async () => {
    (window as unknown as { ytInitialPlayerResponse?: unknown }).ytInitialPlayerResponse = {
      videoDetails: {
        videoId: 'OTHER_ID_11',
        title: 'Stale Video',
      },
    };

    const result = await readYouTubePageFallback('aircAruvnKk');
    expect(result).toBeNull();

    delete (window as unknown as { ytInitialPlayerResponse?: unknown }).ytInitialPlayerResponse;
  });
});
