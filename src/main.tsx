import { clearInstalledApp, rememberAppInstalled, isStandaloneApp, type BeforeInstallPromptEvent } from './lib/pwaInstallation';
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { registerSW } from 'virtual:pwa-register';

declare global {
  interface Window {
    deferredPwaInstallPrompt?: BeforeInstallPromptEvent;
  }
}

if (isStandaloneApp()) rememberAppInstalled();

// Capture this before lazy-loaded UI mounts so the install prompt is not missed.
window.addEventListener('beforeinstallprompt', (event: Event) => {
  event.preventDefault();
  if (isStandaloneApp()) return;
  // Browser firing beforeinstallprompt proves the app is not currently installed.
  clearInstalledApp();
  window.deferredPwaInstallPrompt = event as BeforeInstallPromptEvent;
  window.dispatchEvent(new Event('pwa-install-available'));
});

window.addEventListener('appinstalled', () => {
  window.deferredPwaInstallPrompt = undefined;
  rememberAppInstalled();
});

// Register immediately in both Safari browser and iOS Home Screen standalone PWA.
// iOS standalone PWAs run in an isolated WebKit storage context, so we explicitly verify
// and register /sw.js on boot, load, and pageshow when missing.
const registerAppServiceWorker = () => {
  if (import.meta.env.DEV) {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => {
          for (const reg of registrations) {
            void reg.unregister();
          }
        })
        .catch(() => {});
    }
    return;
  }

  registerSW({
    immediate: true,
    onOfflineReady() {
      console.log('[PWA] App is ready for offline use');
    },
    onRegisterError(error) {
      console.warn('[PWA] Service Worker registration error:', error);
    },
  });

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && !import.meta.env.DEV) {
    const ensureStandaloneSw = async () => {
      try {
        const existing = await navigator.serviceWorker.getRegistration('/');
        if (!existing) {
          await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        } else if (navigator.onLine !== false) {
          void existing.update().catch(() => {});
        }
      } catch (err) {
        console.warn('[PWA] Standalone SW verification error:', err);
      }
    };
    void ensureStandaloneSw();
    window.addEventListener('pageshow', () => void ensureStandaloneSw(), { passive: true });
    if (isStandaloneApp()) {
      window.addEventListener('load', () => void ensureStandaloneSw(), { once: true });
    }
  }
};

// Defer SW registration past first paint so precache downloads do not compete
// with initial rendering on mobile; it still registers on load/idle.
if (import.meta.env.DEV || document.readyState === 'complete') {
  registerAppServiceWorker();
} else {
  window.addEventListener('load', () => {
    if ('requestIdleCallback' in window) {
      (window as any).requestIdleCallback(() => registerAppServiceWorker(), { timeout: 3000 });
    } else {
      setTimeout(registerAppServiceWorker, 1000);
    }
  }, { once: true });
}

try {
  console.log('Application initialization started');
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
} catch (e) {
  console.error('CRITICAL BOOT ERROR:', e);
  document.body.innerHTML = `<div style="padding: 20px; color: red;">فشل تشغيل التطبيق. يرجى إعادة المحاولة أو التواصل مع الدعم.</div>`;
}
