import type { ToastVariant } from '@/lib/toast';

export const UI_RUNNER_SYMBOL_KEY = 'yt2md.uiRunner';

export interface UiFeedbackPayload {
  text?: string;
  toastMessage: string;
  toastVariant: ToastVariant;
}

export interface UiFeedbackResult {
  ok: boolean;
  copied: boolean;
}

export type Yt2MdUiRunner = (payload: UiFeedbackPayload) => Promise<UiFeedbackResult>;

export type UiInvocationResult =
  | { status: 'missing' }
  | { status: 'ok'; result: UiFeedbackResult }
  | { status: 'error'; message: string };
