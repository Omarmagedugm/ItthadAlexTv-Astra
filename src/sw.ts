import { clientsClaim } from 'workbox-core';
import {
  cleanupOutdatedCaches,
  matchPrecache,
  precacheAndRoute,
  type PrecacheEntry,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { ExpirationPlugin } from 'workbox-expiration';

interface SWGlobalScope {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
  skipWaiting: () => Promise<void>;
  location: Location;
  importScripts?: (...urls: string[]) => void;
  addEventListener: (type: string, listener: (event: any) => void) => void;
}

const swSelf = self as unknown as SWGlobalScope;

// Activate updated workers promptly and claim open tabs without forcing reloads.
swSelf.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();

swSelf.addEventListener('message', (event: any) => {
  if (event?.data && event.data.type === 'SKIP_WAITING') {
    void swSelf.skipWaiting();
  }
});

// Precache the compact core app shell (index.html, manifest, icon, core JS/CSS).
precacheAndRoute((self as any).__WB_MANIFEST, {
  ignoreURLParametersMatching: [/^v$/, /^utm_/, /^fbclid$/],
});

// Resilient SPA navigation handler:
// Online: tries network (3s timeout) and refreshes runtime HTML cache.
// Offline / timeout: ALWAYS serves the precached app shell so iOS Safari never shows
// "Safari cannot open the page because you are not connected to the Internet".
const navigationStrategy = new NetworkFirst({
  cacheName: 'app-shell-html-v1',
  networkTimeoutSeconds: 3,
  plugins: [
    new CacheableResponsePlugin({
      statuses: [200],
    }),
  ],
});

const OFFLINE_FALLBACK_HTML = `<!doctype html>
<html dir="rtl" lang="ar">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>لا يوجد اتصال بالإنترنت | قناة الاتحاد السكندري</title>
</head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0B3D2E;color:#fff;font-family:system-ui,-apple-system,sans-serif;text-align:center;padding:24px;">
  <div style="max-width:360px;width:100%;background:rgba(7,42,31,0.9);border:1px solid rgba(212,175,55,0.35);border-radius:24px;padding:28px;box-shadow:0 20px 50px rgba(0,0,0,0.4);">
    <img src="/icon.png" alt="قناة الاتحاد السكندري" style="width:64px;height:64px;border-radius:16px;margin-bottom:16px;border:1px solid rgba(212,175,55,0.4);" />
    <h1 style="font-size:20px;font-weight:800;margin:0 0 10px;">لا يوجد اتصال بالإنترنت</h1>
    <p style="font-size:14px;opacity:0.85;line-height:1.7;margin:0 0 22px;">تحقق من اتصالك بالشبكة وسيُحدَّث التطبيق تلقائياً فور عودة الاتصال.</p>
    <button onclick="if(navigator.onLine!==false){window.location.reload();}else{fetch('/manifest.json',{method:'HEAD',cache:'no-store'}).then(function(r){if(r.ok)window.location.reload();}).catch(function(){});}" style="width:100%;padding:12px 22px;border:0;border-radius:14px;background:#D4AF37;color:#0B3D2E;font-weight:800;font-size:14px;cursor:pointer;">إعادة المحاولة</button>
  </div>
  <script>window.addEventListener('online',function(){window.location.reload();});</script>
</body>
</html>`;

registerRoute(
  new NavigationRoute(
    async ({ event, request }) => {
      try {
        const response = await navigationStrategy.handle({ event, request });
        if (response && response.ok) {
          return response;
        }
      } catch {
        // Offline or network timeout — fall back to precached index.html
      }

      const cachedShell =
        (await matchPrecache('/index.html')) ||
        (await matchPrecache('index.html')) ||
        (await caches.match('/index.html', { ignoreSearch: true })) ||
        (await caches.match('/', { ignoreSearch: true }));

      if (cachedShell) {
        return cachedShell;
      }

      return new Response(OFFLINE_FALLBACK_HTML, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    },
    {
      denylist: [
        /^\/api(?:\/|$)/,
        /^\/(?:robots\.txt|(?:news-)?sitemap\.xml|ads\.txt|llms\.txt)$/,
        /\.[^/]+$/,
      ],
    }
  )
);

// Runtime cache for hashed Vite JS/CSS chunks so every visited or prefetched lazy page works offline.
registerRoute(
  ({ url, request }) =>
    url.origin === swSelf.location.origin &&
    url.pathname.startsWith('/assets/') &&
    (request.destination === 'script' ||
      request.destination === 'style' ||
      /\.(?:js|css)$/i.test(url.pathname)),
  new CacheFirst({
    cacheName: 'app-assets-cache-v1',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 120,
        maxAgeSeconds: 60 * 60 * 24 * 30,
        purgeOnQuotaError: true,
      }),
      new CacheableResponsePlugin({
        statuses: [200],
      }),
    ],
  })
);

// Same-origin non-hashed static scripts & manifest
registerRoute(
  ({ url }) =>
    url.origin === swSelf.location.origin &&
    (url.pathname === '/manifest.json' || url.pathname === '/interaction-guard.js'),
  new StaleWhileRevalidate({
    cacheName: 'app-static-shell-v1',
    plugins: [
      new CacheableResponsePlugin({
        statuses: [200],
      }),
    ],
  })
);

// Runtime caching for news and videos lists using StaleWhileRevalidate
// so the latest cached content is displayed immediately even when offline.
registerRoute(
  ({ url, request }) => {
    if (request.method !== 'GET') return false;
    if (url.origin === swSelf.location.origin) {
      return /^\/api\/(?:news|news-meta|videos|media|media_playlists|facebook-posts|video-thumbnail|matches|history)(?:\/|$)/i.test(
        url.pathname
      );
    }
    return (
      /(?:api\.rss2json\.com|www\.googleapis\.com\/youtube)/i.test(url.href) ||
      (/firestore\.googleapis\.com\/v1\//i.test(url.href) &&
        /(?:news|media|videos|playlists|matches)/i.test(url.pathname + url.search))
    );
  },
  new StaleWhileRevalidate({
    cacheName: 'news-videos-lists-cache-v1',
    plugins: [
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
      new ExpirationPlugin({
        maxEntries: 80,
        maxAgeSeconds: 60 * 60 * 24 * 7,
        purgeOnQuotaError: true,
      }),
    ],
  })
);

// Google Fonts stylesheets
registerRoute(
  /^https:\/\/fonts\.googleapis\.com\/.*/i,
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  })
);

// Google Fonts files
registerRoute(
  /^https:\/\/fonts\.gstatic\.com\/.*/i,
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 20,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  })
);

// Cloudinary media
registerRoute(
  /^https:\/\/res\.cloudinary\.com\/.*/i,
  new CacheFirst({
    cacheName: 'cloudinary-images-cache-v1',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 300,
        maxAgeSeconds: 60 * 60 * 24 * 30,
        purgeOnQuotaError: true,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  })
);

// External CDN images
registerRoute(
  /^https:\/\/(?:images\.unsplash\.com|firebasestorage\.googleapis\.com|upload\.wikimedia\.org|ui-avatars\.com|lh3\.googleusercontent\.com)\/.*/i,
  new CacheFirst({
    cacheName: 'cdn-images-cache-v1',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 200,
        maxAgeSeconds: 60 * 60 * 24 * 30,
        purgeOnQuotaError: true,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  })
);

// Static images (including /icon.png?v=2 and local icons)
registerRoute(
  /\.(?:png|jpg|jpeg|svg|gif|webp|avif|ico)(?:\?.*)?$/i,
  new CacheFirst({
    cacheName: 'static-images-cache-v1',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 250,
        maxAgeSeconds: 60 * 60 * 24 * 30,
        purgeOnQuotaError: true,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  })
);

// Load OneSignal Push SDK ONLY AFTER all Workbox precaching & fetch routes are registered.
// Guarded by online check + try/catch so offline iOS Safari boot or content blockers
// NEVER crash the Service Worker script.
try {
  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
  const isHttpsProd =
    swSelf.location.protocol === 'https:' &&
    swSelf.location.hostname !== 'localhost' &&
    swSelf.location.hostname !== '127.0.0.1';

  if (isOnline && isHttpsProd && typeof swSelf.importScripts === 'function') {
    swSelf.importScripts('https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js');
  }
} catch (err) {
  console.warn('[SW] OneSignal SDK import skipped (offline or unavailable):', err);
}
