import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode: viteMode }) => {
const root = fileURLToPath(new URL('../..', import.meta.url));
const local = viteMode === 'desktop' || viteMode === 'tauri';

const input: Record<string, string> =
  viteMode === 'tauri'
    ? { tauri: 'index.tauri.html' }
    : local
      ? { local: 'index.local.html' }
      : { main: 'index.html' };
const outDir = viteMode === 'tauri' ? 'dist-tauri' : local ? 'dist-local' : 'dist';

return {
  define: { __MODE__: JSON.stringify(local ? 'local' : 'server') },
  plugins: [
    react(),
    tailwindcss(),
    // The service worker is server-mode only; local mode makes no network requests.
    ...(local ? [] : [
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg'],
        manifest: {
          name: 'Memoirly',
          short_name: 'Memoirly',
          description: 'Your memories. Your privacy.',
          theme_color: '#7A6BA8',
          background_color: '#FBFAF7',
          display: 'standalone',
          start_url: '/',
          icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,woff2}'],
          // Main bundle exceeds the 2 MiB workbox default; keep offline
          // caching working within the documented 30 MB installer gate.
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        },
      }),
    ]),
  ],
  resolve: {
    alias: {
      '@memoirly/shared': path.resolve(root, 'packages/shared/src/index.ts'),
      '@memoirly/crypto/encoding': path.resolve(root, 'packages/crypto/src/encoding.ts'),
      '@memoirly/crypto/node-provider': path.resolve(root, 'packages/crypto/src/node-provider.ts'),
      '@memoirly/crypto/web-provider': path.resolve(root, 'apps/web/src/lib/crypto/web-provider.ts'),
      '@memoirly/crypto/fixtures': path.resolve(root, 'packages/crypto/src/fixtures.ts'),
      '@memoirly/crypto': path.resolve(root, 'packages/crypto/src/index.ts'),
      '@memoirly/vault/store': path.resolve(root, 'packages/vault/src/store.ts'),
      '@memoirly/desktop/store': path.resolve(root, 'apps/desktop/src/tauri-store.ts'),
      '@memoirly/vault': path.resolve(root, 'packages/vault/src/index.ts'),
    },
  },
  build: { outDir, rollupOptions: { input } },
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:3000', changeOrigin: true } },
  },
};
});
