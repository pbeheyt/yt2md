import { copyToClipboard } from '@/lib/clipboard';
import { UI_RUNNER_SYMBOL_KEY, type Yt2MdUiRunner } from '@/lib/protocol';
import { showToast } from '@/lib/toast';

export default defineUnlistedScript({
  main() {
    const runner: Yt2MdUiRunner = async (payload) => {
      if (typeof payload.text === 'string') {
        const copied = await copyToClipboard(payload.text, document);
        if (!copied) {
          showToast('Échec de la copie dans le presse-papiers', 'error', document);
          return { ok: false, copied: false };
        }
        showToast(payload.toastMessage, payload.toastVariant, document);
        return { ok: true, copied: true };
      }

      showToast(payload.toastMessage, payload.toastVariant, document);
      return { ok: true, copied: false };
    };

    Reflect.set(globalThis, Symbol.for(UI_RUNNER_SYMBOL_KEY), runner);
  },
});
