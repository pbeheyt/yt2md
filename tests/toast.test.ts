import { describe, expect, it } from 'vitest';
import { showToast } from '@/lib/toast';

describe('toast', () => {
  it('renders a closed Shadow DOM toast host and replaces previous toasts', () => {
    showToast('Transcription copiée (120 mots · fr manuel)', 'success', document);
    const host1 = document.getElementById('yt2md-toast-host');
    expect(host1).not.toBeNull();
    expect(host1?.shadowRoot).toBeNull(); // closed shadow DOM

    showToast('Aucun sous-titre — métadonnées copiées', 'warning', document);
    const hosts = document.querySelectorAll('#yt2md-toast-host');
    expect(hosts).toHaveLength(1);
  });
});
