import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig, type PluginOption, type UserConfig } from 'vite';
import { injectPageMetadata } from './server/pageMetadata';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig(async (): Promise<UserConfig> => {
  const { VitePWA } = await import('vite-plugin-pwa');
  const pwaPlugins: PluginOption[] = [
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: null,
      manifest: false,
      devOptions: {
        enabled: false,
      },
      injectManifest: {
        rollupFormat: 'iife',
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // Precache all core routes, widgets, and their shared helper chunks so Home and
        // main sections never hit a missing dynamic import while offline.
        globPatterns: [
          'index.html',
          'manifest.json',
          'icon.png',
          'interaction-guard.js',
          'guest-fan-avatar.svg',
          'assets/*.{js,css}',
        ],
        globIgnores: [
          '**/storage/**',
          '**/games/**',
          '**/assets/aistudio/**',
          '**/ads/**',
          '**/*migration-report*.json',
          '**/cloudinary-backup-index.json',
          '**/OneSignalSDK*.js',
          '**/firebase-messaging-sw.js',
          '**/Admin*',
          '**/vendor-charts*',
          '**/vendor-hls*',
          '**/vendor-dash*',
          '**/vendor-onesignal*',
          '**/vendor-firebase-storage*',
          '**/vendor-confetti*',
          '**/vendor-html2canvas*',
          '**/vendor-zip*',
          '**/Game-*',
          '**/gameAccount-*',
        ],
      },
    }),
  ];
  const disableHmrClientWsPlugin: PluginOption = {
    name: 'disable-hmr-client-ws',
    apply: 'serve',
    transform(code, id) {
      if (!id.replace(/\\/g, '/').endsWith('/vite/dist/client/client.mjs')) {
        return null;
      }
      const target = 'const createWebSocketModuleRunnerTransport = (options) => {';
      if (code.includes(target)) {
        return code.replace(
          target,
          'const createWebSocketModuleRunnerTransport = () => ({ async connect() {}, disconnect() {}, send() {} });\nconst __disabledCreateWebSocketModuleRunnerTransport = (options) => {'
        );
      }
      return null;
    },
  };
  return {
    plugins: [
      {
        name: 'public-page-metadata',
        transformIndexHtml: (html) => injectPageMetadata(html, '/'),
      },
      react(),
      tailwindcss(),
      disableHmrClientWsPlugin,
      ...pwaPlugins,
    ],
    build: {
      outDir: 'dist',
      assetsDir: 'assets',
      emptyOutDir: true,
      sourcemap: false,
      target: 'es2020',
      cssMinify: 'esbuild',
      reportCompressedSize: false,
      modulePreload: { polyfill: false },
      rollupOptions: {
        input: { app: path.resolve(__dirname, "index.html"), gameAccount: path.resolve(__dirname, "game-account.html") },
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('firebase')) {
                if (id.includes('@firebase/storage') || id.includes('firebase/storage')) return 'vendor-firebase-storage';
                if (id.includes('@firebase/auth') || id.includes('firebase/auth')) return 'vendor-firebase-auth';
                if (id.includes('@firebase/firestore') || id.includes('firebase/firestore')) return 'vendor-firebase-firestore';
                return 'vendor-firebase';
              }
              if (id.includes('framer-motion') || id.includes('motion')) {
                return 'vendor-motion';
              }
              if (id.includes('lucide-react')) {
                return 'vendor-icons';
              }
              if (id.includes('hls.js')) {
                return 'vendor-hls';
              }
              if (id.includes('dashjs')) {
                return 'vendor-dash';
              }
              if (id.includes('react-onesignal')) {
                return 'vendor-onesignal';
              }
              if (id.includes('canvas-confetti')) {
                return 'vendor-confetti';
              }
              if (id.includes('date-fns')) {
                return 'vendor-date';
              }
              if (id.includes('html2canvas')) {
                return 'vendor-html2canvas';
              }
              if (id.includes('recharts') || id.includes('d3')) {
                return 'vendor-charts';
              }
              if (id.includes('jszip')) {
                return 'vendor-zip';
              }
              if (id.includes('react-router')) {
                return 'vendor-router';
              }
              if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) {
                return 'vendor-react';
              }
              if (id.includes('react-hot-toast') || id.includes('zustand')) {
                return 'vendor-ui-state';
              }
              return 'vendor-core';
            }
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
      dedupe: ['react', 'react-dom', 'react-router-dom', 'react-router'],
    },
    optimizeDeps: {
      entries: [
        'index.html',
        'src/main.tsx',
        'src/App.tsx',
        'src/pages/**/*.tsx',
        'src/components/**/*.tsx',
      ],
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'react-router',
        'react-router-dom',
        'motion/react',
        'lucide-react',
        'react-hot-toast',
        'zustand',
        'zustand/middleware',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'firebase/storage',
        'react-onesignal',
        'react-hook-form',
        'date-fns',
        'date-fns/locale',
        'date-fns-tz',
        'uuid',
        'hls.js',
        'dashjs',
        'canvas-confetti',
        'html2canvas',
        'jszip',
        'workbox-window',
        'workbox-core',
        'workbox-precaching',
        'workbox-routing',
        'workbox-strategies',
        'workbox-cacheable-response',
        'workbox-expiration',
      ],
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true,
      hmr: false,
      ws: false,
    },
  };
});
