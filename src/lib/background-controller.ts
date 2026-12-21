import {
  extractYouTubeTranscript,
  type PageFallbackPayload,
  type TranscriptResult,
} from '@/lib/innertube';
import { buildVideoMarkdown } from '@/lib/markdown';
import {
  UI_RUNNER_SYMBOL_KEY,
  type UiFeedbackPayload,
  type UiInvocationResult,
  type Yt2MdUiRunner,
} from '@/lib/protocol';
import { isYouTubePageUrl, parseYouTubeUrl } from '@/lib/youtube-url';

interface ContextMenuConfig {
  readonly id: string;
  readonly title: string;
  readonly contexts: readonly ('page' | 'link')[];
  readonly documentUrlPatterns?: readonly string[];
  readonly targetUrlPatterns?: readonly string[];
}

const CONTEXT_MENUS: readonly ContextMenuConfig[] = [
  {
    id: 'yt2md-copy-page',
    title: 'Copier la transcription YouTube en Markdown',
    contexts: ['page'],
    documentUrlPatterns: ['*://*.youtube.com/*'],
  },
  {
    id: 'yt2md-copy-link',
    title: 'Copier la transcription de cette vidéo en Markdown',
    contexts: ['link'],
    targetUrlPatterns: ['*://*.youtube.com/*', '*://youtu.be/*'],
  },
];

const BADGE_ERROR_COLOR = '#b91c1c';
const BADGE_ERROR_TEXT_COLOR = '#ffffff';
const BADGE_ERROR_DURATION_MS = 2200;

interface ScriptInjectionTarget {
  tabId: number;
}

interface ScriptExecutionItem {
  result?: unknown;
  error?: unknown;
}

export interface BackgroundActionApi {
  setBadgeBackgroundColor(details: { tabId: number; color: string }): Promise<void> | void;
  setBadgeTextColor?: (details: { tabId: number; color: string }) => Promise<void> | void;
  setBadgeText(details: { tabId: number; text: string }): Promise<void> | void;
  onClicked: {
    addListener(listener: (tab: { id?: number; url?: string }) => void): void;
  };
}

export interface BackgroundRuntime {
  actionApi: BackgroundActionApi;
  scripting: {
    executeScript(details: {
      target: ScriptInjectionTarget;
      files?: string[];
      func?: (...args: unknown[]) => unknown;
      args?: unknown[];
      world?: 'ISOLATED' | 'MAIN';
    }): Promise<ScriptExecutionItem[]>;
  };
  contextMenus: {
    removeAll(): Promise<void> | void;
    create(
      properties: {
        id: string;
        title: string;
        contexts: ('page' | 'link')[];
        documentUrlPatterns?: string[];
        targetUrlPatterns?: string[];
      },
      callback?: () => void
    ): unknown;
    onClicked: {
      addListener(
        listener: (
          info: { menuItemId: string | number; linkUrl?: string; pageUrl?: string },
          tab?: { id?: number; url?: string }
        ) => void
      ): void;
    };
  };
  runtime: {
    lastError?: { message?: string } | null;
    onInstalled: { addListener(listener: () => void): void };
    onStartup: { addListener(listener: () => void): void };
  };
  tabs: {
    TAB_ID_NONE: number;
    onRemoved?: { addListener(listener: (tabId: number) => void): void };
  };
  fetchImpl?: typeof fetch;
}

export async function invokeInjectedUiRunner(
  runnerKey?: unknown,
  payload?: unknown
): Promise<UiInvocationResult> {
  if (typeof runnerKey !== 'string' || typeof payload !== 'object' || payload === null) {
    return { status: 'error', message: 'Invalid UI runner arguments' };
  }
  const candidate: unknown = Reflect.get(globalThis, Symbol.for(runnerKey));
  if (typeof candidate !== 'function') {
    return { status: 'missing' };
  }
  try {
    const result = await (candidate as Yt2MdUiRunner)(payload as UiFeedbackPayload);
    return { status: 'ok', result };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { status: 'error', message };
  }
}

/**
 * Self-contained MAIN-world function for Plan C fallback.
 * Strictly validates videoDetails.videoId === targetVideoId to avoid stale SPA state.
 */
export async function readYouTubePageFallback(
  targetVideoId?: unknown
): Promise<PageFallbackPayload | null> {
  if (typeof targetVideoId !== 'string' || !targetVideoId) {
    return null;
  }

  type PlayerElement = HTMLElement & { getPlayerResponse?: () => unknown };
  type RawPlayerResponse = {
    videoDetails?: {
      videoId?: string;
      title?: string;
      author?: string;
      lengthSeconds?: string;
      shortDescription?: string;
    };
    captions?: {
      playerCaptionsTracklistRenderer?: {
        captionTracks?: Array<{ baseUrl?: string; languageCode?: string; kind?: string }>;
      };
    };
  };

  const candidates: unknown[] = [];
  const shortsPlayer = document.getElementById('shorts-player') as PlayerElement | null;
  if (shortsPlayer && typeof shortsPlayer.getPlayerResponse === 'function') {
    try {
      candidates.push(shortsPlayer.getPlayerResponse());
    } catch {
      // Ignore
    }
  }
  const moviePlayer = document.getElementById('movie_player') as PlayerElement | null;
  if (moviePlayer && typeof moviePlayer.getPlayerResponse === 'function') {
    try {
      candidates.push(moviePlayer.getPlayerResponse());
    } catch {
      // Ignore
    }
  }
  const initialResponse = (window as unknown as { ytInitialPlayerResponse?: unknown })
    .ytInitialPlayerResponse;
  if (initialResponse) {
    candidates.push(initialResponse);
  }

  let matched: RawPlayerResponse | null = null;
  for (const item of candidates) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    const resp = item as RawPlayerResponse;
    if (resp.videoDetails?.videoId === targetVideoId) {
      matched = resp;
      break;
    }
  }

  if (!matched?.videoDetails) {
    return null;
  }

  const tracks = (
    matched.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []
  ).filter(
    (t): t is { baseUrl: string; languageCode: string; kind?: string } =>
      typeof t.baseUrl === 'string' &&
      t.baseUrl.length > 0 &&
      typeof t.languageCode === 'string'
  );

  const manual = tracks.filter((t) => t.kind !== 'asr');
  const asr = tracks.filter((t) => t.kind === 'asr');
  const byPrefix = (
    list: typeof tracks,
    prefix: string
  ) => list.find((t) => t.languageCode.toLowerCase().startsWith(prefix));

  const best =
    byPrefix(manual, 'fr') ??
    byPrefix(manual, 'en') ??
    byPrefix(asr, 'fr') ??
    byPrefix(asr, 'en') ??
    manual[0] ??
    asr[0] ??
    null;

  const lengthSeconds = Number.parseInt(matched.videoDetails.lengthSeconds ?? '0', 10);
  const metadata = {
    videoId: targetVideoId,
    title: matched.videoDetails.title,
    author: matched.videoDetails.author,
    lengthSeconds: Number.isFinite(lengthSeconds) ? lengthSeconds : 0,
    shortDescription: matched.videoDetails.shortDescription,
  };

  if (!best) {
    return { metadata, trackLabel: null, rawTranscript: null, format: 'json3' };
  }

  const trackLabel = `${best.languageCode.toLowerCase()} (${best.kind === 'asr' ? 'auto' : 'manuel'})`;
  const url = best.baseUrl.includes('fmt=json3')
    ? best.baseUrl
    : `${best.baseUrl}${best.baseUrl.includes('?') ? '&' : '?'}fmt=json3`;

  try {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) {
      return null;
    }
    const text = await res.text();
    return {
      metadata,
      trackLabel,
      rawTranscript: text,
      format: text.trimStart().startsWith('{') ? 'json3' : 'xml',
    };
  } catch {
    return null;
  }
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    (typeof value === 'object' || typeof value === 'function') &&
    value !== null &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}

function isUiInvocationResult(value: unknown): value is UiInvocationResult {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  if (record.status === 'missing') {
    return true;
  }
  if (record.status === 'error') {
    return typeof record.message === 'string';
  }
  if (record.status === 'ok') {
    return (
      typeof record.result === 'object' &&
      record.result !== null &&
      typeof (record.result as Record<string, unknown>).ok === 'boolean'
    );
  }
  return false;
}

function createBadgeManager(actionApi: BackgroundActionApi) {
  const badgeTimers = new Map<number, ReturnType<typeof setTimeout>>();

  function clearBadgeTimer(tabId: number): void {
    const previous = badgeTimers.get(tabId);
    if (previous !== undefined) {
      clearTimeout(previous);
      badgeTimers.delete(tabId);
    }
  }

  function flashErrorBadge(tabId: number): void {
    clearBadgeTimer(tabId);

    const updates: Promise<unknown>[] = [
      Promise.resolve(
        actionApi.setBadgeBackgroundColor({ tabId, color: BADGE_ERROR_COLOR })
      ),
      Promise.resolve(actionApi.setBadgeText({ tabId, text: '!' })),
    ];
    if (typeof actionApi.setBadgeTextColor === 'function') {
      updates.push(
        Promise.resolve(
          actionApi.setBadgeTextColor({ tabId, color: BADGE_ERROR_TEXT_COLOR })
        )
      );
    }

    void Promise.all(updates).catch(() => {});

    const timerId = setTimeout(() => {
      badgeTimers.delete(tabId);
      void Promise.resolve(actionApi.setBadgeText({ tabId, text: '' })).catch(() => {});
    }, BADGE_ERROR_DURATION_MS);

    badgeTimers.set(tabId, timerId);
  }

  return { clearBadgeTimer, flashErrorBadge };
}

function createContextMenuItem(
  runtime: BackgroundRuntime,
  menu: ContextMenuConfig
): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (): void => {
      if (settled) {
        return;
      }
      settled = true;
      resolve();
    };

    try {
      const maybePromise = runtime.contextMenus.create(
        {
          id: menu.id,
          title: menu.title,
          contexts: [...menu.contexts],
          ...(menu.documentUrlPatterns && {
            documentUrlPatterns: [...menu.documentUrlPatterns],
          }),
          ...(menu.targetUrlPatterns && {
            targetUrlPatterns: [...menu.targetUrlPatterns],
          }),
        },
        finish
      );
      if (isPromiseLike(maybePromise)) {
        void maybePromise.then(finish, finish);
      }
    } catch {
      finish();
    }
  });
}

function formatSuccessToast(result: TranscriptResult): UiFeedbackPayload {
  const markdown = buildVideoMarkdown(result);
  if (!result.transcript) {
    return {
      text: markdown,
      toastMessage: 'Aucun sous-titre — métadonnées copiées',
      toastVariant: 'warning',
    };
  }
  const words = result.wordCount.toLocaleString('fr-FR');
  const langSuffix = result.trackLabel ? ` · ${result.trackLabel}` : '';
  return {
    text: markdown,
    toastMessage: `Transcription copiée (${words} mots${langSuffix})`,
    toastVariant: 'success',
  };
}

export function createBackgroundController(runtime: BackgroundRuntime) {
  const { clearBadgeTimer, flashErrorBadge } = createBadgeManager(runtime.actionApi);
  const inFlightTabs = new Set<number>();
  let menuQueue: Promise<void> = Promise.resolve();

  function isValidTabId(id: number | undefined): id is number {
    return typeof id === 'number' && id !== runtime.tabs.TAB_ID_NONE;
  }

  function registerContextMenus(): Promise<void> {
    menuQueue = menuQueue
      .then(async () => {
        await Promise.resolve(runtime.contextMenus.removeAll());
        for (const menu of CONTEXT_MENUS) {
          await createContextMenuItem(runtime, menu);
        }
      })
      .catch((error: unknown) => {
        console.warn('[yt2md] Failed to register context menus:', error);
      });
    return menuQueue;
  }

  async function runUiInTab(
    tabId: number,
    payload: UiFeedbackPayload
  ): Promise<UiInvocationResult> {
    const results = await runtime.scripting.executeScript({
      target: { tabId },
      func: invokeInjectedUiRunner,
      args: [UI_RUNNER_SYMBOL_KEY, payload],
    });
    const first = results[0];
    if (!first) {
      return { status: 'error', message: 'No execution result returned' };
    }
    if (first.error !== undefined) {
      return {
        status: 'error',
        message: first.error instanceof Error ? first.error.message : String(first.error),
      };
    }
    if (!isUiInvocationResult(first.result)) {
      return { status: 'error', message: 'Invalid UI invocation result' };
    }
    return first.result;
  }

  async function deliverUiFeedback(
    tabId: number,
    payload: UiFeedbackPayload
  ): Promise<boolean> {
    try {
      let invocation = await runUiInTab(tabId, payload);
      if (invocation.status === 'missing') {
        await runtime.scripting.executeScript({
          target: { tabId },
          files: ['/ui-feedback.js'],
        });
        invocation = await runUiInTab(tabId, payload);
      }
      if (invocation.status === 'ok' && invocation.result.ok) {
        return true;
      }
    } catch (error) {
      console.warn('[yt2md] Unable to inject UI feedback:', error);
    }
    flashErrorBadge(tabId);
    return false;
  }

  async function runPageFallback(
    tabId: number,
    videoId: string
  ): Promise<PageFallbackPayload | null> {
    try {
      const results = await runtime.scripting.executeScript({
        target: { tabId },
        world: 'MAIN',
        func: readYouTubePageFallback,
        args: [videoId],
      });
      const candidate = results[0]?.result;
      if (typeof candidate === 'object' && candidate !== null) {
        return candidate as PageFallbackPayload;
      }
      return null;
    } catch {
      return null;
    }
  }

  async function triggerCopy(
    tabId: number,
    targetUrl: string | undefined,
    tabUrl?: string
  ): Promise<void> {
    if (inFlightTabs.has(tabId)) {
      return;
    }
    inFlightTabs.add(tabId);

    try {
      const parsed = parseYouTubeUrl(targetUrl);
      if (!parsed) {
        await deliverUiFeedback(tabId, {
          toastMessage: 'Aucune vidéo YouTube détectée',
          toastVariant: 'error',
        });
        return;
      }

      const canUsePageFallback = isYouTubePageUrl(tabUrl ?? targetUrl);
      const result = await extractYouTubeTranscript(parsed.videoId, parsed.isShort, {
        fetchImpl: runtime.fetchImpl,
        fetchFromPageContext: canUsePageFallback
          ? (id) => runPageFallback(tabId, id)
          : undefined,
      });

      const uiPayload = formatSuccessToast(result);
      await deliverUiFeedback(tabId, uiPayload);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Erreur lors de l’extraction YouTube';
      await deliverUiFeedback(tabId, {
        toastMessage: message,
        toastVariant: 'error',
      });
    } finally {
      inFlightTabs.delete(tabId);
    }
  }

  function attachListeners(): void {
    runtime.runtime.onInstalled.addListener(() => {
      void registerContextMenus();
    });

    runtime.runtime.onStartup.addListener(() => {
      void registerContextMenus();
    });

    runtime.contextMenus.onClicked.addListener((info, tab) => {
      if (!isValidTabId(tab?.id) || typeof info.menuItemId !== 'string') {
        return;
      }
      if (info.menuItemId === 'yt2md-copy-link') {
        void triggerCopy(tab.id, info.linkUrl, tab.url);
      } else if (info.menuItemId === 'yt2md-copy-page') {
        void triggerCopy(tab.id, tab.url ?? info.pageUrl, tab.url);
      }
    });

    runtime.actionApi.onClicked.addListener((tab) => {
      if (isValidTabId(tab.id)) {
        void triggerCopy(tab.id, tab.url, tab.url);
      }
    });

    runtime.tabs.onRemoved?.addListener((tabId) => {
      clearBadgeTimer(tabId);
    });
  }

  return {
    triggerCopy,
    registerContextMenus,
    flashErrorBadge,
    attachListeners,
  };
}
