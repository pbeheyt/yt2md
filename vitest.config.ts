import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

const srcDir = resolve(import.meta.dirname, 'src');

export default defineConfig({
  resolve: {
    alias: {
      '@': srcDir,
      '~': srcDir,
    },
  },
  test: {
    environment: 'jsdom',
    environmentOptions: {
      jsdom: {
        url: 'https://www.youtube.com/watch?v=aircAruvnKk',
      },
    },
    include: ['tests/**/*.test.ts'],
  },
});
