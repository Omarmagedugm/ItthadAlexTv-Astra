import { canAccessAdmin } from './lib/adminAccess';
import AppPreloader, { isPreloaderDisabled } from './components/AppPreloader';
import PageFrame from "./components/design/PageFrame";
import React, { useEffect, useState, useRef, Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, useLocation, useNavigate, Navigate } from 'react-router-dom';
import toast, { Toaster } from 'react-hot-toast';
import ScrollToTop from './components/ScrollToTop';
import PullToRefresh from './components/PullToRefresh';
import { useAppStore } from './store';
import { useFirestoreSync } from './hooks/useFirestore';
import { auth, db } from './lib/firebase';
import { doc, getDoc } from 'firebase/firestore';

import Home from './pages/Home';
import MaintenanceScreen from './components/MaintenanceScreen';
import OfflineScreen from './components/OfflineScreen';
import { updateClientSEO, buildWebsiteSchema, buildPageSchema } from './lib/seo';

function safeLazy<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      return await factory();
    } catch (error: any) {
      console.warn('Failed to load route chunk on first attempt, retrying once...', error);
      try {
        return await factory();
      } catch (retryErr) {
        console.error('Route chunk failed to load:', retryErr);
        // Keep the current page in place; recovery is an explicit user action.
        throw retryErr;
      }
    }
  });
}

// Lazy loaded page components
const Auth = safeLazy(() => import('./pages/Auth'));
const News = safeLazy(() => import('./pages/News'));
const NewsDetail = safeLazy(() => import('./pages/NewsDetail'));
const Media = safeLazy(() => import('./pages/Media'));
const Live = safeLazy(() => import('./pages/Live'));
const Matches = safeLazy(() => import('./pages/Matches'));
const Team = safeLazy(() => import('./pages/Team'));
const Profile = safeLazy(() => import('./pages/Profile'));
const Admin = safeLazy(() => import('./pages/Admin'));
const FanZone = safeLazy(() => import('./pages/FanZone'));
const Game = safeLazy(() => import('./pages/Game'));
const JerseyTryOn = safeLazy(() => import('./pages/JerseyTryOn'));
const History = safeLazy(() => import('./pages/History'));
const Store = safeLazy(() => import('./pages/Store'));
const Bookmarks = safeLazy(() => import('./pages/Bookmarks'));
const Library = safeLazy(() => import('./pages/Library'));
const ClubMembers = safeLazy(() => import('./pages/ClubMembers'));
const DiscountsPage = safeLazy(() => import('./pages/DiscountsPage'));
const DiscountDetailPage = safeLazy(() => import('./pages/DiscountDetailPage'));
const BusinessDirectory = safeLazy(() => import('./pages/BusinessDirectory'));
const BusinessDetail = safeLazy(() => import('./pages/BusinessDetail'));
const WorldFans = safeLazy(() => import('./pages/WorldFans'));
const WorldGroupDetail = safeLazy(() => import('./pages/WorldGroupDetail'));
const CustomPage = safeLazy(() => import('./pages/CustomPage'));
const SocialMedia = safeLazy(() => import('./pages/SocialMedia'));
const PublicServices = safeLazy(() => import('./pages/PublicServices'));
const EducationService = safeLazy(() => import('./pages/EducationService'));
const PrivacyPolicy = safeLazy(() => import('./pages/PrivacyPolicy'));
const TermsOfService = safeLazy(() => import('./pages/TermsOfService'));
const UserDataDeletion = safeLazy(() => import('./pages/UserDataDeletion'));
const OfflineReads = safeLazy(() => import('./pages/OfflineReads'));

function safeOptionalLazy<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      return await factory();
    } catch (error) {
      console.warn('Optional widget failed to load (offline or unavailable):', error);
      return { default: (() => null) as unknown as T };
    }
  });
}

// Non-critical interactive components (degrade silently if unavailable offline)
const MusicPlayer = safeOptionalLazy(() => import('./components/MusicPlayer'));
const PWAInstallPrompt = safeOptionalLazy(() => import('./components/PWAInstallPrompt'));
const InAppNotificationCenter = safeOptionalLazy(() => import('./components/InAppNotificationCenter'));
const GoalCelebration = safeOptionalLazy(() => import('./components/GoalCelebration'));
const WinCelebration = safeOptionalLazy(() => import('./components/WinCelebration'));

import BottomNav from './components/BottomNav';
import TopHeader from './components/TopHeader';
import OfflineIndicator from './components/OfflineIndicator';
import { ManagedSectionKey } from './types/sections';

function FeatureGuardRoute({ sectionKey, component: Component }: { sectionKey: ManagedSectionKey; component: React.ComponentType<any> }) {
  const isEnabled = useAppStore(state => state.sectionFlags[sectionKey] !== false);
  
  if (!isEnabled) {
    return <Navigate to="/" replace />;
  }

  return <Component />;
}

function VercelAnalytics() {
  return null;
}

function PageLoader() {
  return <div role="status" aria-live="polite" className="flex min-h-32 items-center justify-center text-xs font-light text-slate-500">جاري تحميل المحتوى…</div>;
}

function NotFoundPage() {
  const navigate = useNavigate();
  useEffect(() => {
    updateClientSEO({
      title: 'الصفحة غير موجودة',
      description: 'عذراً، الصفحة المطلوبة غير موجودة في منصة قناة الاتحاد السكندري.',
      noindex: true,
    });
  }, []);

  return (
    <main dir="rtl" className="mx-auto flex min-h-[65vh] max-w-lg flex-col items-center justify-center gap-4 p-6 text-center">
      <div className="text-5xl font-black text-primary">404</div>
      <h1 className="text-xl font-bold text-slate-900 dark:text-white">الصفحة غير موجودة</h1>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        الرابط الذي تحاول الوصول إليه غير موجود أو تم نقله.
      </p>
      <button
        type="button"
        onClick={() => navigate('/', { replace: true })}
        className="rounded-xl bg-primary px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-primary-dark transition-colors"
      >
        العودة إلى الرئيسية
      </button>
    </main>
  );
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: any;
}

class SilentErrorBoundary extends React.Component<ErrorBoundaryProps, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error: Error) {
    console.warn('Non-critical widget error contained:', error);
  }
  render() {
    return this.state.hasError ? null : this.props.children;
  }
}

class GlobalErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("APP CRASH:", error, errorInfo);
  }

  handleReload = async () => {
    // Only clear caches when online; clearing caches offline would remove the cached app shell.
    if (navigator.onLine && 'caches' in window) {
      await caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k)))).catch(() => {});
    }
    window.location.reload();
  };

  handleGoHome = () => {
    this.setState({ hasError: false, error: null });
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (isOffline) {
        return <OfflineScreen fullPage onContinueOffline={this.handleGoHome} />;
      }
      return (
        <div style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '2rem',
          textAlign: 'center',
          backgroundColor: '#072418',
          color: '#ffffff',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          direction: 'rtl'
        }}>
          <div style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            backgroundColor: isOffline ? 'rgba(245, 158, 11, 0.2)' : 'rgba(239, 68, 68, 0.2)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '1.5rem'
          }}>
            <span style={{ fontSize: '32px' }}>{isOffline ? '📡' : '⚽'}</span>
          </div>
          <h1 style={{ fontSize: '1.25rem', fontWeight: 900, marginBottom: '0.5rem' }}>
            {isOffline ? 'هذه الصفحة غير محفوظة بدون إنترنت' : 'عذراً، حدث خطأ أثناء تحميل التطبيق'}
          </h1>
          <p style={{ fontSize: '0.875rem', opacity: 0.8, marginBottom: '1.5rem', maxWidth: '320px' }}>
            {isOffline
              ? 'يمكنك العودة للصفحة الرئيسية وتصفح الأخبار والمباريات المحفوظة.'
              : (this.state.error?.message || "فشل تحميل بعض عناصر الصفحة.")}
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            {isOffline && (
              <button
                onClick={this.handleGoHome}
                style={{
                  padding: '0.75rem 1.5rem',
                  backgroundColor: '#10b981',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '1rem',
                  fontWeight: 800,
                  fontSize: '0.875rem',
                  cursor: 'pointer',
                  boxShadow: '0 10px 15px -3px rgba(16, 185, 129, 0.3)'
                }}
              >
                العودة للرئيسية
              </button>
            )}
            <button
              onClick={this.handleReload}
              style={{
                padding: '0.75rem 1.5rem',
                backgroundColor: isOffline ? 'rgba(255,255,255,0.12)' : '#10b981',
                color: '#ffffff',
                border: 'none',
                borderRadius: '1rem',
                fontWeight: 800,
                fontSize: '0.875rem',
                cursor: 'pointer',
                boxShadow: isOffline ? 'none' : '0 10px 15px -3px rgba(16, 185, 129, 0.3)'
              }}
            >
              إعادة المحاولة
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function MainContentWrapper({ children, showGoal, showWin, activeMatch, scoredTeam, handleGoalComplete, setShowWin }: any) {
  // Mount non-critical widgets after idle so their chunks do not block first paint/INP.
  const [widgetsReady, setWidgetsReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      if ('requestIdleCallback' in window) {
        (window as any).requestIdleCallback(() => setWidgetsReady(true), { timeout: 4000 });
      } else setWidgetsReady(true);
    }, 3500);
    return () => clearTimeout(t);
  }, []);
  const location = useLocation();
  const profile = useAppStore(state => state.profile);
  const appSettings = useAppStore(state => state.appSettings);

  const isAdmin = canAccessAdmin(profile);

  const isAllowedPath = location.pathname === '/admin' || location.pathname === '/auth';
  const isMaintenanceActive = Boolean(appSettings?.maintenanceEnabled);

  if (isMaintenanceActive && !isAdmin && !isAllowedPath) {
    return <MaintenanceScreen />;
  }

  const isGameRoute = location.pathname === '/game' || location.pathname.startsWith('/games/');

  return (
    <div className="ds-app">
      <a href="#main-content" className="ds-skip-link">تخطّي إلى المحتوى</a>
      {!isGameRoute && <TopHeader />}
      <OfflineIndicator />
      <PageFrame><Suspense fallback={<PageLoader />}>{children}</Suspense></PageFrame>

      {/* Non-blocking background and utility widgets */}
      {widgetsReady && (
        <SilentErrorBoundary>
          <Suspense fallback={null}>
            <MusicPlayer />
            <PWAInstallPrompt />
            <InAppNotificationCenter />
          </Suspense>
        </SilentErrorBoundary>
      )}

      {/* Celebrations loaded only when triggered */}
      {showWin && (
        <SilentErrorBoundary>
          <Suspense fallback={null}>
            <WinCelebration
              show={showWin}
              onComplete={() => setShowWin(false)}
              match={activeMatch}
            />
          </Suspense>
        </SilentErrorBoundary>
      )}

      {showGoal && (
        <SilentErrorBoundary>
          <Suspense fallback={null}>
            <GoalCelebration 
              show={showGoal} 
              onComplete={handleGoalComplete} 
              teamName={scoredTeam} 
              match={activeMatch}
            />
          </Suspense>
        </SilentErrorBoundary>
      )}
      <AppNav />
    </div>
  );
}

export default function App() {
  return (
    <GlobalErrorBoundary>
      <AppContent />
    </GlobalErrorBoundary>
  );
}

function AppContent() {
  const { startupReady } = useFirestoreSync();
  const appSettings = useAppStore(state => state.appSettings);
  const preloaderDisabled = isPreloaderDisabled(appSettings);
  const [startupComplete, setStartupComplete] = useState(() => {
    try { return startupReady || sessionStorage.getItem('ittihad-startup-complete') === '1'; } catch { return startupReady; }
  });
  useEffect(() => {
    if (startupReady || preloaderDisabled) {
      setStartupComplete(true);
      try { sessionStorage.setItem('ittihad-startup-complete', '1'); } catch {}
    }
  }, [startupReady, preloaderDisabled]);
  const matches = useAppStore(state => state.matches);
  const [showGoal, setShowGoal] = useState(false);
  const [showWin, setShowWin] = useState(false);
  const [scoredTeam, setScoredTeam] = useState('');
  const [activeMatch, setActiveMatch] = useState<any>(null);
  
  const lastGoalCheck = useRef<Record<string, number>>({});
  const lastMatchStatus = useRef<Record<string, string>>({});
  const isInitialized = useRef(false);

  // Pre-cache key club branding assets & initialize OneSignal smoothly when online (deferred past mobile TTI)
  useEffect(() => {
    const startOnlineServices = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      // Logos/icon are already referenced by the header/manifest; preloading
      // them again only competes with content images on mobile.
      try {
        const { initOneSignal, requestNotificationPermission } = await import('./lib/onesignal');
        await initOneSignal();
        // If permission is already granted, refresh the token and update metadata
        if ('Notification' in window && Notification.permission === 'granted') {
          setTimeout(() => {
            if (navigator.onLine) requestNotificationPermission();
          }, 2000);
        }
      } catch {
        // Ignore push SDK errors on unsupported browsers
      }
    };

    const timer = setTimeout(() => {
      if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
        (window as any).requestIdleCallback(() => { void startOnlineServices(); }, { timeout: 3000 });
      } else {
        void startOnlineServices();
      }
    }, 6500);
    window.addEventListener('online', startOnlineServices);

    // Defer route prefetches well past initial TTI and skip on constrained mobile networks
    const prefetchCoreRoutes = () => {
      if (typeof navigator !== 'undefined') {
        if (navigator.onLine === false) return;
        const conn = (navigator as any).connection;
        if (conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') return;
      }
      import('./pages/News').catch(() => {});
      import('./pages/Matches').catch(() => {});
      import('./pages/FanZone').catch(() => {});
    };

    let idleId: any;
    if (typeof window !== 'undefined') {
      idleId = setTimeout(() => {
        if ('requestIdleCallback' in window) {
          (window as any).requestIdleCallback(prefetchCoreRoutes, { timeout: 5000 });
        } else {
          prefetchCoreRoutes();
        }
      }, 9000);
    }

    return () => {
      clearTimeout(timer);
      window.removeEventListener('online', startOnlineServices);
      if (idleId) {
        clearTimeout(idleId);
      }
    };
  }, []);

  useEffect(() => {
    // Check for Al-Ittihad goals in live matches
    const ittihadMatches = matches.filter(m => 
      m.status === 'live' && (m.homeTeam.includes('اتحاد') || m.awayTeam.includes('اتحاد'))
    );

    if (!isInitialized.current && ittihadMatches.length > 0) {
      ittihadMatches.forEach(m => {
        const isHome = m.homeTeam.includes('اتحاد');
        lastGoalCheck.current[m.id] = isHome ? parseInt(m.homeScore || "0") : parseInt(m.awayScore || "0");
      });
      isInitialized.current = true;
      return;
    }

    ittihadMatches.forEach(match => {
      const isHome = match.homeTeam.includes('اتحاد');
      const currentScore = isHome ? parseInt(match.homeScore || "0") : parseInt(match.awayScore || "0");
      const prevScore = lastGoalCheck.current[match.id];

      // Only trigger if we already had a record for this match (app was open)
      if (prevScore !== undefined && currentScore > prevScore && match.sport !== 'basketball') {
        setScoredTeam(isHome ? match.homeTeam : match.awayTeam);
        setActiveMatch(match);
        setShowGoal(true);
      }
      
      // Update check state
      if (currentScore !== prevScore) {
        lastGoalCheck.current[match.id] = currentScore;
      }
    });

    // Victory Detection
    matches.forEach(match => {
      const prevStatus = lastMatchStatus.current[match.id];
      if (prevStatus === 'live' && match.status === 'finished') {
        const homeScore = parseInt(match.homeScore || "0");
        const awayScore = parseInt(match.awayScore || "0");
        
        const isIttihadHome = match.homeTeam.includes('اتحاد') || match.homeTeam.includes('Ittihad');
        const isIttihadAway = match.awayTeam.includes('اتحاد') || match.awayTeam.includes('Ittihad');
        
        if ((isIttihadHome && homeScore > awayScore) || (isIttihadAway && awayScore > homeScore)) {
          setActiveMatch(match);
          setShowWin(true);
        }
      }
      if (prevStatus !== match.status) {
        lastMatchStatus.current[match.id] = match.status;
      }
    });
  }, [matches]);

  const handleGoalComplete = () => {
    setShowGoal(false);
  };

  const theme = useAppStore(state => state.theme);
  const setIsAuthReady = useAppStore(state => state.setIsAuthReady);
  const updateProfile = useAppStore(state => state.updateProfile);

  useEffect(() => {
    // Global listener for critical Firestore operations (only notify user if an active write/update fails due to connectivity)
    let offlineDebounceTimer: NodeJS.Timeout | null = null;
    const handleFirebaseError = (e: Event) => {
      const customEvent = e as CustomEvent;
      const op = customEvent.detail?.operationType;
      // Do not disturb users with transient read reconnection messages while offline/cached data is seamlessly serving the UI
      if (customEvent.detail?.code === 'unavailable' && (op === 'create' || op === 'update' || op === 'delete' || op === 'write')) {
        if (offlineDebounceTimer) clearTimeout(offlineDebounceTimer);
        offlineDebounceTimer = setTimeout(() => {
          toast.error('تعذر إتمام العملية بسبب ضعف اتصال الإنترنت، سيتم حفظ التعديلات محلياً ومزامنتها تلقائياً.', {
            id: 'firestore-unavailable-write',
            duration: 4000
          });
        }, 1500);
      }
    };
    window.addEventListener('firestore-error', handleFirebaseError);
    return () => {
      if (offlineDebounceTimer) clearTimeout(offlineDebounceTimer);
      window.removeEventListener('firestore-error', handleFirebaseError);
    };
  }, []);

  useEffect(() => {
    const unsub = auth.onAuthStateChanged(async (user) => {
      if (user) {
        const authDisplayName = user.displayName && user.displayName !== 'مشجع سكندري' ? user.displayName : '';
        updateProfile({
          uid: user.uid,
          email: user.email || '',
          ...(authDisplayName ? { name: authDisplayName, displayName: authDisplayName } : { displayName: '' })
        });
        try {
          const userDoc = await getDoc(doc(db, 'users', user.uid));
          if (userDoc.exists()) {
            const data = userDoc.data();
            const resolvedName =
              (data.name && data.name !== 'مشجع سكندري' ? data.name : '') ||
              (data.displayName && data.displayName !== 'مشجع سكندري' ? data.displayName : '') ||
              authDisplayName ||
              data.name ||
              '';
            updateProfile({
              ...data,
              uid: user.uid,
              email: user.email || data.email || '',
              ...(resolvedName ? { name: resolvedName, displayName: resolvedName } : {})
            });
          }
        } catch (e) {
          console.debug('Failed to sync user profile on auth change:', e);
        }
      } else {
        updateProfile({ uid: undefined, name: 'مشجع سكندري', displayName: 'مشجع سكندري', username: 'fan_ittihad', location: 'الإسكندرية، مصر', avatar: '/guest-fan-avatar.svg', email: '', role: 'user', roles: [], tier: 'new', isVerified: false, isVerifiedMember: false, points: 0, stats: { predictions: 0, comments: 0, favorites: 0 } });
      }
      setIsAuthReady(true);
    });
    return unsub;
  }, [setIsAuthReady, updateProfile]);

  useEffect(() => {
    const root = window.document.documentElement;
    const themeColorMeta = document.getElementById('theme-color-meta');
    
    if (theme === 'dark') {
      root.classList.add('dark');
      if (themeColorMeta) themeColorMeta.setAttribute('content', '#072418'); // background-dark
    } else {
      root.classList.remove('dark');
      if (themeColorMeta) themeColorMeta.setAttribute('content', '#F8FAFC'); // background-light
    }
  }, [theme]);

  const handlePullRefresh = async () => {
    try {
      Object.keys(localStorage).forEach(key => {
        if (key.startsWith('fs_cache_')) {
          localStorage.removeItem(key);
        }
      });
    } catch (e) {}

    window.dispatchEvent(new CustomEvent('app-pull-refresh'));
    await new Promise(resolve => setTimeout(resolve, 700));
  };

function GlobalSEOSynchronizer() {
  const location = useLocation();

  useEffect(() => {
    const pathname = location.pathname;
    
    // News detail handles its own specific SEO and canonical tag
    if (pathname.startsWith('/news/')) {
      return;
    }

    const noindexPaths = ['/admin', '/auth', '/profile', '/bookmarks', '/jersey-tryon', '/offline-reads'];
    const isBusinessDetail = pathname.startsWith('/business/') && pathname !== '/business/';
    const isNoIndex = isBusinessDetail || noindexPaths.some(p => pathname === p || pathname.startsWith(p + '/'));

    if (isNoIndex) {
      updateClientSEO({
        noindex: true,
        canonicalUrl: pathname
      });
      return;
    }

    const routeSeoMap: Record<string, { title: string; description: string; canonical?: string; pageType?: 'WebPage' | 'CollectionPage' | 'AboutPage' }> = {
      '/news': {
        title: 'أخبار الاتحاد السكندري العاجلة والحصرية',
        description: 'تابع أحدث أخبار نادي الاتحاد السكندري في كرة القدم وكرة السلة وكافة الألعاب الرياضية، وتحليلات ومقالات حصرية عن زعيم الثغر لحظة بلحظة.',
        pageType: 'CollectionPage'
      },
      '/matches': {
        title: 'جدول مباريات ونتائج الاتحاد السكندري',
        description: 'تعرف على مواعيد ونتائج مباريات نادي الاتحاد السكندري القادمة والسابقة في الدوري والكأس ودوري السلة بتحديث فوري وتفاصيل شاملة.',
        pageType: 'CollectionPage'
      },
      '/media': {
        title: 'المركز الإعلامي – صور وفيديوهات الاتحاد السكندري',
        description: 'شاهد أهداف وملخصات مباريات الاتحاد السكندري وألبومات الصور الحصرية من التدريبات والمباريات ومدرجات جماهير زعيم الثغر.',
        pageType: 'CollectionPage'
      },
      '/live': {
        title: 'البث المباشر لمباريات وبرامج الاتحاد السكندري',
        description: 'شاهد البث المباشر لمباريات كرة القدم وكرة السلة وبرامج قناة الاتحاد السكندري والتغطيات الحصرية لحظة بلحظة بجودة عالية.',
        pageType: 'WebPage'
      },
      '/history': {
        title: 'تاريخ وبطولات نادي الاتحاد السكندري منذ 1906',
        description: 'استكشف تاريخ نادي الاتحاد السكندري العريق منذ عام 1906، سجل البطولات والألقاب في القدم والسلة، الخط الزمني والملاعب التاريخية.',
        pageType: 'AboutPage'
      },
      '/fanzone': {
        title: 'مدرج جماهير الاتحاد السكندري – التوقعات والتفاعل',
        description: 'شارك في مدرج جماهير سيد البلد، توقع نتائج مباريات الاتحاد السكندري، تفاعل في الاستفتاءات وتصدّر قائمة المشجعين.',
        canonical: '/fanzone',
        pageType: 'CollectionPage'
      },
      '/feed': {
        title: 'مدرج جماهير الاتحاد السكندري – التوقعات والتفاعل',
        description: 'شارك في مدرج جماهير سيد البلد، توقع نتائج مباريات الاتحاد السكندري، تفاعل في الاستفتاءات وتصدّر قائمة المشجعين.',
        canonical: '/fanzone',
        pageType: 'CollectionPage'
      },
      '/fan-zone': {
        title: 'مدرج جماهير الاتحاد السكندري – التوقعات والتفاعل',
        description: 'شارك في مدرج جماهير سيد البلد، توقع نتائج مباريات الاتحاد السكندري، تفاعل في الاستفتاءات وتصدّر قائمة المشجعين.',
        canonical: '/fanzone',
        pageType: 'CollectionPage'
      },
      '/club-members': {
        title: 'بوابة أعضاء نادي الاتحاد السكندري',
        description: 'الخدمات والإعلانات والرحلات والخصومات الحصرية المخصصة لأعضاء نادي الاتحاد السكندري وعائلاتهم في فرعي الشاطبي وسموحة.',
        pageType: 'WebPage'
      },
      '/discounts': {
        title: 'عروض وخصومات جماهير وأعضاء الاتحاد السكندري',
        description: 'اكتشف أحدث العروض والخصومات الحصرية المقدمة لجماهير وأعضاء نادي الاتحاد السكندري في الإسكندرية ومختلف المحافظات.',
        pageType: 'CollectionPage'
      },
      '/business': {
        title: 'دليل أعمال الاتحداوية – مشروعات وخدمات الجماهير',
        description: 'تصفح دليل أعمال ومشروعات مشجعي نادي الاتحاد السكندري وادعم الأنشطة التجارية والخدمات المقدمة من أبناء زعيم الثغر.',
        pageType: 'CollectionPage'
      },
      '/world-fans': {
        title: 'رابطة مشجعي الاتحاد السكندري حول العالم',
        description: 'تواصل مع روابط ومجموعات مشجعي نادي الاتحاد السكندري في مصر والدول العربية وجميع أنحاء العالم.',
        canonical: '/world-fans',
        pageType: 'CollectionPage'
      },
      '/world-association': {
        title: 'رابطة مشجعي الاتحاد السكندري حول العالم',
        description: 'تواصل مع روابط ومجموعات مشجعي نادي الاتحاد السكندري في مصر والدول العربية وجميع أنحاء العالم.',
        canonical: '/world-fans',
        pageType: 'CollectionPage'
      },
      '/services': {
        title: 'الخدمات العامة لجماهير الاتحاد السكندري',
        description: 'باقة من الخدمات المجتمعية والتعليمية والمبادرات الموجهة لجماهير نادي الاتحاد السكندري وأبناء الإسكندرية.',
        canonical: '/services',
        pageType: 'WebPage'
      },
      '/public-services': {
        title: 'الخدمات العامة لجماهير الاتحاد السكندري',
        description: 'باقة من الخدمات المجتمعية والتعليمية والمبادرات الموجهة لجماهير نادي الاتحاد السكندري وأبناء الإسكندرية.',
        canonical: '/services',
        pageType: 'WebPage'
      },
      '/library': {
        title: 'مكتبة نادي الاتحاد السكندري – الأناشيد والكتب والأرشيف',
        description: 'استمع لأناشيد وأهازيج جماهير الاتحاد السكندري وتصفح الكتب والوثائق والأرشيف الثقافي والتاريخي لنادي سيد البلد.',
        canonical: '/library',
        pageType: 'CollectionPage'
      },
      '/social': {
        title: 'الصفحة الرسمية لقناة الاتحاد السكندري – آخر المنشورات',
        description: 'تابع أحدث منشورات وتغطيات الصفحة الرسمية لقناة الاتحاد السكندري وحسابات النادي على مواقع التواصل الاجتماعي.',
        canonical: '/social',
        pageType: 'CollectionPage'
      },
      '/social-media': {
        title: 'الصفحة الرسمية لقناة الاتحاد السكندري – آخر المنشورات',
        description: 'تابع أحدث منشورات وتغطيات الصفحة الرسمية لقناة الاتحاد السكندري وحسابات النادي على مواقع التواصل الاجتماعي.',
        canonical: '/social',
        pageType: 'CollectionPage'
      },
      '/facebook': {
        title: 'الصفحة الرسمية لقناة الاتحاد السكندري – آخر المنشورات',
        description: 'تابع أحدث منشورات وتغطيات الصفحة الرسمية لقناة الاتحاد السكندري وحسابات النادي على مواقع التواصل الاجتماعي.',
        canonical: '/social',
        pageType: 'CollectionPage'
      },
      '/store': {
        title: 'متجر جماهير الاتحاد السكندري',
        description: 'تصفح منتجات وتيشيرتات وإكسسوارات جماهير نادي الاتحاد السكندري الرسمية بأفضل جودة.',
        canonical: '/store',
        pageType: 'CollectionPage'
      },
      '/game': {
        title: 'لعبة الاتحداوي – مغامرة سيد البلد التفاعلية',
        description: 'العب واستمتع بلعبة الاتحداوي الرسمية في شوارع الإسكندرية ونافس جماهير زعيم الثغر على أعلى النقاط.',
        canonical: '/game',
        pageType: 'WebPage'
      },
      '/privacy-policy': {
        title: 'سياسة الخصوصية',
        description: 'سياسة الخصوصية وحماية البيانات الشخصية لمستخدمي موقع وتطبيق قناة الاتحاد السكندري.',
        canonical: '/privacy-policy'
      },
      '/privacy': {
        title: 'سياسة الخصوصية',
        description: 'سياسة الخصوصية وحماية البيانات الشخصية لمستخدمي موقع وتطبيق قناة الاتحاد السكندري.',
        canonical: '/privacy'
      },
      '/terms': {
        title: 'شروط الاستخدام والخدمة',
        description: 'الشروط والأحكام المنظمة لاستخدام موقع وتطبيق وخدمات قناة الاتحاد السكندري.',
        canonical: '/terms'
      },
      '/data-deletion': {
        title: 'حذف بيانات المستخدم',
        description: 'تعليمات وطلب حذف حسابك وبياناتك الشخصية من موقع وتطبيق قناة الاتحاد السكندري.',
        canonical: '/data-deletion'
      },
      '/user-data-deletion': {
        title: 'حذف بيانات المستخدم',
        description: 'تعليمات وطلب حذف حسابك وبياناتك الشخصية من موقع وتطبيق قناة الاتحاد السكندري.',
        canonical: '/data-deletion'
      }
    };

    if (pathname === '/') {
      updateClientSEO({
        title: 'قناة الاتحاد السكندري – أخبار ومباريات وبث مباشر زعيم الثغر',
        description: 'المنصة الرسمية لجماهير نادي الاتحاد السكندري (سيد البلد): أخبار النادي العاجلة، جدول ونتائج المباريات، البث المباشر، المكتبة الإعلامية وتاريخ زعيم الثغر.',
        canonicalUrl: '/',
        type: 'website',
        structuredData: pathname === '/' ? buildWebsiteSchema() : undefined
      });
    } else if (routeSeoMap[pathname]) {
      const entry = routeSeoMap[pathname];
      const canonical = entry.canonical || pathname;
      updateClientSEO({
        title: entry.title,
        description: entry.description,
        canonicalUrl: canonical,
        type: 'website',
        structuredData: buildPageSchema({
          title: entry.title,
          description: entry.description,
          path: canonical,
          pageType: entry.pageType
        })
      });
    } else {
      const dynamicPatterns = [
        /^\/club-members\/discounts\/[^/]+$/,
        /^\/discounts\/[^/]+$/,
        /^\/world-fans\/group\/[^/]+$/,
        /^\/page\/[^/]+$/,
        /^\/services\/education$/,
        /^\/education(?:-services)?$/,
        /^\/club-members\/discounts$/,
        /^\/games\/ittihadawy$/,
        /^\/leaderboard$/,
      ];
      const isKnownDynamic = dynamicPatterns.some((re) => re.test(pathname));
      updateClientSEO({
        canonicalUrl: pathname,
        noindex: !isKnownDynamic,
      });
    }
  }, [location.pathname]);

  return null;
}

  // Keep all navigation and page chrome unmounted during startup unless preloader is disabled.
  if (!preloaderDisabled && !startupReady && !startupComplete) return <AppPreloader />;

  // Auth Redirection Logic
  return (
    <BrowserRouter>
      <ScrollToTop />
      <NotificationNavigator />
      <AuthRedirector />
      <GlobalSEOSynchronizer />
      <Toaster 
        position="top-center" 
        toastOptions={{
          duration: 4000,
          className: 'bg-white dark:bg-card-dark text-slate-800 dark:text-white font-bold font-display shadow-2xl rounded-2xl border border-border-light dark:border-border-dark',
        }}
      />
      <VercelAnalytics />
      <PullToRefresh onRefresh={handlePullRefresh}>
        <MainContentWrapper
          showGoal={showGoal}
          showWin={showWin}
          activeMatch={activeMatch}
          scoredTeam={scoredTeam}
          handleGoalComplete={handleGoalComplete}
          setShowWin={setShowWin}
        >
          <Routes>
            <Route path="/auth" element={<Auth />} />
            <Route path="/" element={<Home />} />
            <Route path="/feed" element={<FanZone />} />
            <Route path="/fanzone" element={<FanZone />} />
            <Route path="/fan-zone" element={<FanZone />} />
            <Route path="/leaderboard" element={<FanZone />} />
            <Route path="/news" element={<News />} />
            <Route path="/news/:id" element={<NewsDetail />} />
            <Route path="/news/:id/:slug" element={<NewsDetail />} />
            <Route path="/media" element={<Media />} />
            <Route path="/live" element={<Live />} />
            <Route path="/matches" element={<Matches />} />
            <Route path="/team" element={<Team />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/game" element={<FeatureGuardRoute sectionKey="game" component={Game} />} />
            <Route path="/games/ittihadawy" element={<FeatureGuardRoute sectionKey="game" component={Game} />} />
            <Route path="/jersey-tryon" element={<JerseyTryOn />} />
            <Route path="/history" element={<History />} />
            <Route path="/store" element={<FeatureGuardRoute sectionKey="fanStore" component={Store} />} />
            <Route path="/bookmarks" element={<Bookmarks />} />
            <Route path="/library" element={<Library />} />
            <Route path="/club-members" element={<ClubMembers />} />
            <Route path="/club-members/discounts" element={<DiscountsPage />} />
            <Route path="/club-members/discounts/:id" element={<DiscountDetailPage />} />
            <Route path="/discounts" element={<DiscountsPage />} />
            <Route path="/discounts/:id" element={<DiscountDetailPage />} />
            <Route path="/business" element={<FeatureGuardRoute sectionKey="itthadawyBusiness" component={BusinessDirectory} />} />
            <Route path="/business/:id" element={<FeatureGuardRoute sectionKey="itthadawyBusiness" component={BusinessDetail} />} />
            <Route path="/world-fans" element={<FeatureGuardRoute sectionKey="worldFans" component={WorldFans} />} />
            <Route path="/world-fans/group/:id" element={<FeatureGuardRoute sectionKey="worldFans" component={WorldGroupDetail} />} />
            <Route path="/world-association" element={<FeatureGuardRoute sectionKey="worldFans" component={WorldFans} />} />
            <Route path="/services" element={<FeatureGuardRoute sectionKey="fanServices" component={PublicServices} />} />
            <Route path="/public-services" element={<FeatureGuardRoute sectionKey="fanServices" component={PublicServices} />} />
            <Route path="/services/education" element={<FeatureGuardRoute sectionKey="fanServices" component={EducationService} />} />
            <Route path="/education" element={<FeatureGuardRoute sectionKey="fanServices" component={EducationService} />} />
            <Route path="/education-services" element={<FeatureGuardRoute sectionKey="fanServices" component={EducationService} />} />
            <Route path="/social" element={<SocialMedia />} />
            <Route path="/social-media" element={<SocialMedia />} />
            <Route path="/facebook" element={<SocialMedia />} />
            <Route path="/page/:slug" element={<CustomPage />} />
            <Route path="/image-compressor" element={<Navigate to="/admin" replace />} />
            <Route path="/compress-images" element={<Navigate to="/admin" replace />} />
            <Route path="/compress" element={<Navigate to="/admin" replace />} />
            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/privacy-policy" element={<PrivacyPolicy />} />
            <Route path="/terms" element={<TermsOfService />} />
            <Route path="/data-deletion" element={<UserDataDeletion />} />
            <Route path="/user-data-deletion" element={<UserDataDeletion />} />
            <Route path="/offline" element={<OfflineScreen fullPage />} />
            <Route path="/offline-reads" element={<OfflineReads />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </MainContentWrapper>
      </PullToRefresh>
    </BrowserRouter>
  );
}

function AuthRedirector() {
  const profile = useAppStore(state => state.profile);
  const isAuthReady = useAppStore(state => state.isAuthReady);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isAuthReady) return;

    const hasAdminAccess = canAccessAdmin(profile);

    // If logged in and on auth page, go home
    if (profile.uid && location.pathname === '/auth') {
      navigate('/', { replace: true });
    }
    
    // If not logged in and on a protected page like admin or profile, go to auth
    const protectedPaths = ['/admin', '/profile', '/bookmarks', '/store']; 
    if (!profile.uid && protectedPaths.includes(location.pathname)) {
      navigate('/auth', { replace: true });
    }

    // Role-based protection for /admin
    if (profile.uid && location.pathname === '/admin' && !hasAdminAccess) {
      toast.error('عذراً، لا تمتلك الصلاحيات الكافية للوصول إلى هذه الصفحة');
      navigate('/', { replace: true });
    }
  }, [profile.uid, profile.role, profile.roles, profile.email, location.pathname, navigate, isAuthReady]);

  return null;
}

function AppNav() {
  const location = useLocation();
  const hideNavPaths = ['/auth', '/game'];
  const isHidden = hideNavPaths.some(p => location.pathname === p || location.pathname.startsWith('/games/'));
  if (isHidden) return null;
  return <BottomNav />;
}

function NotificationNavigator() {
  const navigate = useNavigate();

  useEffect(() => {
    // Listen for native push notification clicks forwarded by Service Worker
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const handleSwMessage = (event: MessageEvent) => {
        if (event.data?.type === 'NOTIFICATION_CLICK' && event.data?.url) {
          navigate(event.data.url);
        }
      };
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
      return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    }
  }, [navigate]);

  return null;
}

