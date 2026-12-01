/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// VITE_BASE is the path the app is served from (GitLab Pages: "/<project-name>/").
const base = process.env.VITE_BASE ?? '/';
const WEEK = 7 * 24 * 3600;

export default defineConfig({
  base,
  // Changes with every build, so data saved by an older version of the app is not read by a newer one.
  define: { __BUILD_ID__: JSON.stringify(Date.now().toString(36)) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon-192.png', 'icons/logo-96.png', 'club-images.json'],
      manifest: {
        name: 'ფრენბურთის ლიგა',
        short_name: 'ფრენბურთი',
        description: 'საქართველოს ფრენბურთის ლიგა: ცხრილი, თამაშები, შედეგები, გუნდები',
        lang: 'ka',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#0b0f14',
        background_color: '#0b0f14',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}', 'club-images.json'],
        // Archived seasons are fetched on demand, not downloaded up front.
        globIgnores: ['archive/**'],
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            // Worker API: always the fresh answer when online (live scores must not lag a poll
            // behind); the last saved answer when offline or when the network is too slow.
            urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
            handler: 'NetworkFirst',
            options: { cacheName: 'api', networkTimeoutSeconds: 6, expiration: { maxEntries: 200, maxAgeSeconds: WEEK }, cacheableResponse: { statuses: [200] } },
          },
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.includes('/archive/'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'archive', expiration: { maxEntries: 200, maxAgeSeconds: WEEK }, cacheableResponse: { statuses: [200] } },
          },
          {
            urlPattern: ({ url }) => url.hostname === 'images.dataproject.com',
            handler: 'CacheFirst',
            options: { cacheName: 'images', expiration: { maxEntries: 300, maxAgeSeconds: 30 * 24 * 3600 }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            urlPattern: ({ url }) => url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'fonts', expiration: { maxEntries: 20, maxAgeSeconds: 365 * 24 * 3600 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    css: false,
  },
});
