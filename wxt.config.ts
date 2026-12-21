import { defineConfig } from 'wxt';

const YOUTUBE_HOST_PATTERNS = ['https://www.youtube.com/*', 'https://*.youtube.com/*'];

export default defineConfig({
  srcDir: 'src',
  vite: () => ({
    esbuild: {
      charset: 'ascii',
    },
  }),
  manifest: ({ browser, manifestVersion }) => {
    const basePermissions = [
      'activeTab',
      'scripting',
      'contextMenus',
      'clipboardWrite',
      'declarativeNetRequestWithHostAccess',
    ];

    return {
      name: 'YT2MD',
      description:
        'Copie la transcription d’une vidéo ou d’un Short YouTube en Markdown propre pour LLM.',
      permissions:
        manifestVersion === 2 ? [...basePermissions, ...YOUTUBE_HOST_PATTERNS] : basePermissions,
      ...(manifestVersion === 3 && {
        host_permissions: YOUTUBE_HOST_PATTERNS,
      }),
      declarative_net_request: {
        rule_resources: [
          {
            id: 'yt2md_headers',
            enabled: true,
            path: 'rules.json',
          },
        ],
      },
      action: {
        default_title: 'Copier la transcription YouTube en Markdown',
      },
      commands: {
        [manifestVersion === 2 ? '_execute_browser_action' : '_execute_action']: {
          suggested_key: {
            default: 'Ctrl+Shift+X',
          },
          description: 'Copier la transcription YouTube en Markdown',
        },
      },
      icons: {
        16: 'icon/16.png',
        32: 'icon/32.png',
        48: 'icon/48.png',
        128: 'icon/128.png',
      },
      ...(browser === 'firefox' && {
        browser_specific_settings: {
          gecko: {
            id: 'yt2md@pbeheyt.local',
            strict_min_version: '140.0',
            data_collection_permissions: {
              required: ['none'],
            },
          },
        },
      }),
    };
  },
});
