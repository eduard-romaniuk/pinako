import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// The extension's pages and service worker. The content script is a classic
// script injected into pages, so it is built on its own (vite.content.config.ts).
export default defineConfig({
  plugins: [react()],
  resolve: {
    // shared with the web app: design tokens, fuzzy matching, tag types
    alias: { '@': fileURLToPath(new URL('../client/src', import.meta.url)) },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    modulePreload: false,
    rollupOptions: {
      input: {
        popup: 'popup.html',
        options: 'options.html',
        picker: 'picker.html',
        background: 'src/background.ts',
      },
      output: {
        entryFileNames: (chunk) => (chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js'),
      },
    },
  },
  test: {
    environment: 'node',
  },
});
