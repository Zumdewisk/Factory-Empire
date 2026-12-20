import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';
import {handbook, publicFiles} from './scripts/handbook';
import {VitePWA} from 'vite-plugin-pwa';

const rootDir = import.meta.dirname ?? path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  const files = publicFiles();
  return {
    build: {
      rollupOptions: {
        input: { main: path.resolve(rootDir, 'index.html'), sv: path.resolve(rootDir, 'sv/index.html') },
      },
    },
    plugins: [
      {
        name: 'factory-handbook',
        transformIndexHtml(html) {
          const {head, body} = handbook(html.includes('lang="sv"') ? 'sv' : 'en', 'home');
          return html.replace('<!-- handbook-head -->', () => head)
            .replace('<!-- handbook-body -->', () => body);
        },
        generateBundle() {
          for (const [fileName, source] of files) {
            this.emitFile({ type: 'asset', fileName, source });
          }
        },
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const route = (req.url || '').split('?')[0].slice(1);
            const file = files.get(route.endsWith('/') ? route + 'index.html' : route);
            if (!file) return next();
            res.setHeader('Content-Type', route.endsWith('.xml') ? 'application/xml' : 'text/html; charset=utf-8');
            res.end(file);
          });
        },
      },
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        manifestFilename: 'manifest.json',
        filename: 'sw.js',
        injectRegister: 'auto',
        devOptions: {
          enabled: true,
        },
        includeAssets: [
          'favicon.ico',
          'favicon.png',
          'apple-touch-icon.png',
          'icon.svg',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'robots.txt',
        ],
        manifest: {
          id: '/',
          name: 'Factory Empire',
          short_name: 'Factory Empire',
          description:
            'Play Factory Empire, a free online factory building and management game. Build production lines, automate machines, discover resources and expand your industrial empire.',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'any',
          theme_color: '#101419',
          background_color: '#101419',
          categories: ['games', 'simulation', 'strategy'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/icon.svg',
              sizes: '512x512',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,jpg,jpeg,webp,png,svg,woff,woff2}'],
          cleanupOutdatedCaches: true,
          navigateFallback: '/index.html',
          navigateFallbackAllowlist: [/^\/(?:index\.html)?(?:\?.*)?$/],
          // Precache both language entry points, generated bundles and local artwork.
          directoryIndex: 'index.html',
          runtimeCaching: [
            {
              // Cache Google Fonts stylesheets
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'google-fonts-stylesheets',
              },
            },
            {
              // Cache Google Fonts webfonts
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-webfonts',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 365, // 1 year
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              // Never cache API or Firebase network calls
              urlPattern: /^https:\/\/(?:firestore|identitytoolkit|securetoken)\.googleapis\.com\/.*/i,
              handler: 'NetworkOnly',
            },
          ],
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
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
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
