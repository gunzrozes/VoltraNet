import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(({command}) => {
  const basePath = process.env.VITE_BASE_PATH || '/';
  const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;
  const assetUrl = (file: string) => `${normalizedBase}${file.replace(/^\/+/, '')}`;
  const buildId = command === 'build' ? String(Date.now()) : 'dev';
  const builtAt = new Date().toISOString();

  return {
    base: normalizedBase,
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildId),
      __APP_BUILT_AT__: JSON.stringify(builtAt),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg'],
        manifest: {
          id: normalizedBase,
          name: 'GUNZ Billing Enterprise',
          short_name: 'GUNZ ISP',
          description: 'Platform Billing ISP & Manajemen MikroTik dengan Peta GIS ODP, Invoice QRIS Dinamis, Broadcast WA, dan Sinkronisasi Cloud.',
          theme_color: '#2563eb',
          background_color: '#0f172a',
          display: 'standalone',
          orientation: 'any',
          start_url: normalizedBase,
          scope: normalizedBase,
          lang: 'id',
          icons: [
            {
              src: assetUrl('pwa-192x192.png'),
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: assetUrl('pwa-512x512.png'),
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: assetUrl('pwa-maskable-512x512.png'),
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,svg,woff,woff2}'],
          globIgnores: ['**/assets/aistudio/**', 'pwa-*.png', 'apple-touch-icon.png', 'version.json'],
          navigateFallback: assetUrl('index.html'),
          navigateFallbackDenylist: [/^\/api\//, /\/api\//, /manifest\.webmanifest/, /version\.json/],
          runtimeCaching: [
            {
              urlPattern: ({url}) =>
                url.pathname.startsWith('/api/') ||
                url.pathname.endsWith('/version.json'),
              handler: 'NetworkOnly',
            },
            {
              urlPattern: ({url}) => url.pathname.endsWith('/manifest.webmanifest'),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'pwa-manifest-cache',
                networkTimeoutSeconds: 4,
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {statuses: [0, 200]},
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {statuses: [0, 200]},
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Emit version.json into dist/ so installed PWAs/APKs can detect new builds and auto clear cache
      {
        name: 'emit-version-manifest',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) {
            return;
          }
          fs.writeFileSync(
            path.join(distDir, 'version.json'),
            JSON.stringify({buildId, builtAt}, null, 2),
            'utf8'
          );
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
