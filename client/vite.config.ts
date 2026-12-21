import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// `npm run dev` serves the client with hot reload and forwards /api and
// /data to a running Pinako (by default the docker-compose.dev.yml stack on
// port 8080), whose nginx proxies the API and serves the image files.
const backend = process.env.PINAKO_BACKEND ?? 'http://localhost:8080';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: backend, changeOrigin: true },
      '/data': { target: backend, changeOrigin: true },
    },
  },
  test: {
    environment: 'node',
  },
});
