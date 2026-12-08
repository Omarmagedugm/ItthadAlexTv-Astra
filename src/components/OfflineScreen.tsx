import { useEffect, useState } from 'react';
import { RefreshCw, WifiOff, BookOpen } from 'lucide-react';

interface OfflineScreenProps {
  onContinueOffline?: () => void;
  fullPage?: boolean;
}

export default function OfflineScreen({ onContinueOffline, fullPage = false }: OfflineScreenProps) {
  const [checking, setChecking] = useState(false);
  const [stillOfflineMsg, setStillOfflineMsg] = useState(false);

  useEffect(() => {
    const handleOnline = () => {
      window.location.reload();
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  const handleRetry = async () => {
    if (checking) return;
    setChecking(true);
    setStillOfflineMsg(false);

    if (typeof navigator !== 'undefined' && navigator.onLine) {
      window.location.reload();
      return;
    }

    try {
      const res = await fetch(`/manifest.json?_=${Date.now()}`, {
        method: 'HEAD',
        cache: 'no-store',
      });
      if (res.ok) {
        window.location.reload();
        return;
      }
    } catch {
      // Connection still unavailable
    } finally {
      setChecking(false);
    }

    setStillOfflineMsg(true);
  };

  return (
    <div
      role="alert"
      aria-live="assertive"
      dir="rtl"
      lang="ar"
      className={`${
        fullPage ? 'min-h-screen' : 'fixed inset-0 z-[9995]'
      } flex items-center justify-center p-6 text-center text-white`}
      style={{
        background: 'linear-gradient(155deg, #0B3D2E 0%, #072A1F 60%, #041912 100%)',
        fontFamily: "'Alexandria', system-ui, -apple-system, sans-serif",
        paddingTop: 'max(24px, env(safe-area-inset-top))',
        paddingBottom: 'max(24px, env(safe-area-inset-bottom))',
      }}
    >
      <div
        className="w-full max-w-sm rounded-3xl p-7 shadow-2xl border"
        style={{
          backgroundColor: 'rgba(11, 61, 46, 0.92)',
          borderColor: 'rgba(212, 175, 55, 0.35)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
        }}
      >
        <div className="mx-auto mb-5 flex items-center justify-center gap-3">
          <img
            src="/icon.png"
            alt="شعار قناة الاتحاد السكندري"
            width={56}
            height={56}
            className="h-14 w-14 rounded-2xl border border-amber-400/40 object-contain shadow-md bg-[#072A1F] p-1"
          />
          <div
            className="flex h-14 w-14 items-center justify-center rounded-2xl border"
            style={{
              backgroundColor: 'rgba(212, 175, 55, 0.14)',
              borderColor: 'rgba(212, 175, 55, 0.4)',
            }}
          >
            <WifiOff className="h-7 w-7 text-amber-300" aria-hidden="true" />
          </div>
        </div>

        <h1 className="text-xl font-extrabold tracking-tight text-white mb-2">
          لا يوجد اتصال بالإنترنت
        </h1>
        <p className="text-sm leading-7 text-emerald-100/85 mb-6">
          تحقق من اتصالك بالشبكة لإعادة تحميل أحدث أخبار ومباريات وفيديوهات زعيم الثغر، وسيُحدَّث التطبيق تلقائياً فور عودة الاتصال.
        </p>

        {stillOfflineMsg && (
          <p className="mb-4 rounded-xl bg-black/25 px-3 py-2 text-xs font-bold text-amber-300 border border-amber-400/25">
            لا يزال الاتصال غير متاح — سيتم إعادة التحميل تلقائياً عند عودة الإنترنت
          </p>
        )}

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => void handleRetry()}
            disabled={checking}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-sm font-extrabold text-[#0B3D2E] shadow-lg transition-transform active:scale-98 disabled:opacity-70 cursor-pointer"
            style={{
              backgroundColor: '#D4AF37',
            }}
          >
            <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{checking ? 'جارٍ التحقق من الاتصال...' : 'إعادة المحاولة'}</span>
          </button>

          {onContinueOffline && (
            <button
              type="button"
              onClick={onContinueOffline}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-5 py-3 text-xs font-bold text-white transition-colors hover:bg-white/15 cursor-pointer"
            >
              <BookOpen className="h-4 w-4 text-emerald-200" aria-hidden="true" />
              <span>تصفح المحتوى المحفوظ بدون إنترنت</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
