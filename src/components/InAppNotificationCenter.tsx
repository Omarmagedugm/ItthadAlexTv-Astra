import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpLeft,
  Bell,
  BellRing,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Megaphone,
  Sparkles,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { arrayUnion, doc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAppStore, type AppNotification } from '../store';
import {
  formatNotificationRelativeTime,
  getActiveBannerNotification,
  getEligibleNotifications,
  getLocallyReadNotificationIds,
  INAPP_NOTIFICATIONS_UPDATED_EVENT,
  isNotificationRead,
  isSafeActionUrl,
  markAllNotificationsReadLocally,
  markNotificationReadLocally,
  OPEN_INAPP_NOTIFICATIONS_EVENT,
} from '../lib/inAppNotifications';
import {
  isNotificationPermissionGranted,
  requestNotificationPermission,
} from '../lib/onesignal';

const InAppNotificationCenter: React.FC = () => {
  const { notifications, profile, upsertNotification } = useAppStore();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const [inboxOpen, setInboxOpen] = useState(false);
  const [bannerReady, setBannerReady] = useState(false);
  const [localReadIds, setLocalReadIds] = useState<string[]>(() =>
    getLocallyReadNotificationIds()
  );
  const [sessionDismissedIds, setSessionDismissedIds] = useState<string[]>([]);
  const [isPushSubscribed, setIsPushSubscribed] = useState<boolean>(() =>
    isNotificationPermissionGranted()
  );
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [subscribingDirect, setSubscribingDirect] = useState(false);

  const syncLocalState = useCallback(() => {
    setLocalReadIds(getLocallyReadNotificationIds());
    setIsPushSubscribed(isNotificationPermissionGranted());
  }, []);

  useEffect(() => {
    const delayTimer = window.setTimeout(() => setBannerReady(true), 900);

    const handleOpenInbox = () => {
      syncLocalState();
      setInboxOpen(true);
    };

    const handleUpdated = () => syncLocalState();

    window.addEventListener(OPEN_INAPP_NOTIFICATIONS_EVENT, handleOpenInbox);
    window.addEventListener(INAPP_NOTIFICATIONS_UPDATED_EVENT, handleUpdated);
    window.addEventListener('focus', handleUpdated);

    return () => {
      window.clearTimeout(delayTimer);
      window.removeEventListener(OPEN_INAPP_NOTIFICATIONS_EVENT, handleOpenInbox);
      window.removeEventListener(INAPP_NOTIFICATIONS_UPDATED_EVENT, handleUpdated);
      window.removeEventListener('focus', handleUpdated);
    };
  }, [syncLocalState]);

  useEffect(() => {
    setInboxOpen(false);
  }, [pathname]);

  const eligibleNotifications = useMemo(
    () =>
      getEligibleNotifications(notifications, {
        uid: profile.uid,
        isPushSubscribed,
      }),
    [notifications, profile.uid, isPushSubscribed]
  );

  const unreadNotifications = useMemo(
    () =>
      eligibleNotifications.filter(
        (item) => !isNotificationRead(item, profile.uid, localReadIds)
      ),
    [eligibleNotifications, profile.uid, localReadIds]
  );

  const isSuppressedRoute =
    pathname.startsWith('/admin') ||
    pathname.startsWith('/auth') ||
    pathname === '/game' ||
    pathname.startsWith('/games/');

  const activeBanner = useMemo(() => {
    if (!bannerReady || inboxOpen || isSuppressedRoute) return null;
    return getActiveBannerNotification(notifications, {
      uid: profile.uid,
      isPushSubscribed,
      localReadIds,
      sessionDismissedIds,
    });
  }, [
    bannerReady,
    inboxOpen,
    isSuppressedRoute,
    notifications,
    profile.uid,
    isPushSubscribed,
    localReadIds,
    sessionDismissedIds,
  ]);

  const markAsRead = useCallback(
    async (notification: AppNotification) => {
      if (!notification?.id) return;
      setSessionDismissedIds((prev) =>
        prev.includes(notification.id) ? prev : [...prev, notification.id]
      );
      const nextLocal = markNotificationReadLocally(notification.id);
      setLocalReadIds(nextLocal);

      if (profile.uid && !notification.readBy?.includes(profile.uid)) {
        const nextReadBy = [...(notification.readBy || []), profile.uid];
        upsertNotification({ ...notification, readBy: nextReadBy });
        try {
          await updateDoc(doc(db, 'notifications', notification.id), {
            readBy: arrayUnion(profile.uid),
          });
        } catch (err) {
          console.debug('Could not persist read receipt to Firestore:', err);
        }
      }
    },
    [profile.uid, upsertNotification]
  );

  const handleMarkAllRead = useCallback(async () => {
    const unreadIds = unreadNotifications.map((item) => item.id);
    if (unreadIds.length === 0) return;

    setSessionDismissedIds((prev) => Array.from(new Set([...prev, ...unreadIds])));
    const nextLocal = markAllNotificationsReadLocally(unreadIds);
    setLocalReadIds(nextLocal);

    if (profile.uid) {
      await Promise.allSettled(
        unreadNotifications.map(async (item) => {
          if (item.readBy?.includes(profile.uid!)) return;
          upsertNotification({
            ...item,
            readBy: [...(item.readBy || []), profile.uid!],
          });
          await updateDoc(doc(db, 'notifications', item.id), {
            readBy: arrayUnion(profile.uid!),
          });
        })
      );
    }
    toast.success('تم تحديد جميع الإشعارات كمقروءة');
  }, [unreadNotifications, profile.uid, upsertNotification]);

  const triggerOneSignalSubscribe = useCallback(async (): Promise<boolean> => {
    const result = await requestNotificationPermission();
    const granted = result.success || isNotificationPermissionGranted();
    setIsPushSubscribed(granted);
    window.dispatchEvent(new CustomEvent(INAPP_NOTIFICATIONS_UPDATED_EVENT));

    if (result.success) {
      toast.success('تم تفعيل إشعارات OneSignal بنجاح! 🔔');
      return true;
    }

    if (result.reason === 'ios_not_standalone') {
      toast.error('على الآيفون: ثبّت التطبيق على الشاشة الرئيسية أولاً لتفعيل إشعارات OneSignal');
      window.dispatchEvent(new Event('pwa-open-install-prompt'));
    } else if (result.reason === 'permission_denied') {
      toast.error('تم حظر الإشعارات من المتصفح، اسمح بها من إعدادات الموقع (أيقونة القفل)');
    } else if (result.reason === 'unsupported') {
      toast.error('متصفحك الحالي لا يدعم إشعارات الدفع الفورية');
    } else {
      toast.error('تعذر إكمال الاشتراك في إشعارات OneSignal حالياً');
    }
    return false;
  }, []);

  const handleNotificationAction = useCallback(
    async (notification: AppNotification) => {
      if (busyActionId) return;
      setBusyActionId(notification.id);
      try {
        if (notification.actionType === 'onesignal_subscribe') {
          if (isNotificationPermissionGranted()) {
            setIsPushSubscribed(true);
            toast.success('أنت مشترك بالفعل في إشعارات OneSignal 🔔');
            await markAsRead(notification);
            return;
          }
          const subscribed = await triggerOneSignalSubscribe();
          if (subscribed) {
            await markAsRead(notification);
          }
          return;
        }

        if (notification.actionType === 'link' && isSafeActionUrl(notification.actionUrl)) {
          const targetUrl = String(notification.actionUrl).trim();
          await markAsRead(notification);
          setInboxOpen(false);
          if (targetUrl.startsWith('/')) {
            navigate(targetUrl);
          } else {
            window.open(targetUrl, '_blank', 'noopener,noreferrer');
          }
          return;
        }

        await markAsRead(notification);
      } finally {
        setBusyActionId(null);
      }
    },
    [busyActionId, markAsRead, navigate, triggerOneSignalSubscribe]
  );

  const handleDirectOneSignalSubscribe = async () => {
    if (subscribingDirect) return;
    setSubscribingDirect(true);
    try {
      await triggerOneSignalSubscribe();
    } finally {
      setSubscribingDirect(false);
    }
  };

  const renderBanner = (
    <AnimatePresence>
      {activeBanner && (
        <motion.div
          key={activeBanner.id}
          initial={{ y: -48, opacity: 0, scale: 0.97 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: -48, opacity: 0, scale: 0.97 }}
          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
          className="fixed top-20 left-4 right-4 z-[998] sm:max-w-md sm:mx-auto pointer-events-auto"
          role="region"
          aria-label="إشعار داخلي من التطبيق"
          dir="rtl"
        >
          <div className="ds-content-card rounded-2xl bg-white dark:bg-[#072418] border-2 border-emerald-500/40 dark:border-emerald-500/45 shadow-2xl p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 shrink-0 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  {activeBanner.actionType === 'onesignal_subscribe' ? (
                    <BellRing size={20} />
                  ) : (
                    <Megaphone size={20} />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span>إشعار داخلي</span>
                    <span className="text-slate-400">•</span>
                    <span className="text-slate-400">
                      {formatNotificationRelativeTime(activeBanner.createdAt)}
                    </span>
                  </div>
                  <h3 className="mt-1 text-sm font-black text-slate-900 dark:text-white leading-snug">
                    {activeBanner.title}
                  </h3>
                  <p className="mt-1 text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-200 whitespace-pre-line">
                    {activeBanner.body}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void markAsRead(activeBanner)}
                aria-label="إغلاق الإشعار"
                className="ds-control shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            <div className="mt-3 flex items-center gap-2">
              {activeBanner.actionType === 'onesignal_subscribe' ? (
                <button
                  type="button"
                  disabled={busyActionId === activeBanner.id}
                  onClick={() => void handleNotificationAction(activeBanner)}
                  className="ds-control flex-1 flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary-dark text-white px-4 py-2.5 text-xs font-black shadow-lg shadow-primary/25 transition-all disabled:opacity-60"
                >
                  {busyActionId === activeBanner.id ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <BellRing size={16} />
                  )}
                  <span>{activeBanner.actionLabel || 'اشترك في إشعارات OneSignal'}</span>
                </button>
              ) : activeBanner.actionType === 'link' && isSafeActionUrl(activeBanner.actionUrl) ? (
                <button
                  type="button"
                  onClick={() => void handleNotificationAction(activeBanner)}
                  className="ds-control flex-1 flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary-dark text-white px-4 py-2.5 text-xs font-black shadow-lg shadow-primary/25 transition-all"
                >
                  {String(activeBanner.actionUrl).startsWith('/') ? (
                    <ArrowUpLeft size={16} />
                  ) : (
                    <ExternalLink size={15} />
                  )}
                  <span>{activeBanner.actionLabel || 'عرض التفاصيل'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void markAsRead(activeBanner)}
                  className="ds-control flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-700 dark:text-emerald-300 px-4 py-2 text-xs font-bold transition-colors"
                >
                  <CheckCircle2 size={15} />
                  <span>تمت القراءة</span>
                </button>
              )}

              {activeBanner.actionType && activeBanner.actionType !== 'none' && (
                <button
                  type="button"
                  onClick={() => void markAsRead(activeBanner)}
                  className="ds-control rounded-xl px-3 py-2.5 text-xs font-bold text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
                >
                  لاحقاً
                </button>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  const renderInboxModal = (
    <AnimatePresence>
      {inboxOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[1050] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setInboxOpen(false)}
          dir="rtl"
        >
          <motion.div
            initial={{ y: 36, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 36, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="مركز الإشعارات الداخلية"
            className="w-full sm:max-w-lg max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#072418] border border-slate-200 dark:border-emerald-700/40 shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-emerald-800/40">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
                  <Bell size={18} />
                </div>
                <div>
                  <h2 className="text-sm font-black text-slate-900 dark:text-white">
                    إشعارات التطبيق
                  </h2>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-300">
                    {unreadNotifications.length > 0
                      ? `لديك ${unreadNotifications.length} إشعار غير مقروء`
                      : 'كل الإشعارات مقروءة'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {unreadNotifications.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleMarkAllRead()}
                    className="ds-control flex items-center gap-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 px-2.5 py-1.5 text-[11px] font-bold transition-colors"
                  >
                    <CheckCheck size={14} />
                    <span>قراءة الكل</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setInboxOpen(false)}
                  aria-label="إغلاق مركز الإشعارات"
                  className="ds-control p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* OneSignal Push Quick Status Banner inside Notification Center */}
            <div className="px-5 pt-4">
              {isPushSubscribed ? (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CheckCircle2 size={18} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <div className="min-w-0">
                      <p className="text-xs font-black text-emerald-800 dark:text-emerald-200">
                        إشعارات الجهاز الفورية (OneSignal) مفعّلة
                      </p>
                      <p className="text-[11px] font-medium text-emerald-700/80 dark:text-emerald-300/80">
                        ستصلك تنبيهات الأهداف والأخبار العاجلة خارج التطبيق أيضاً.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-amber-500/10 dark:bg-emerald-900/50 border border-amber-500/25 dark:border-emerald-500/30 px-3.5 py-3">
                  <div className="min-w-0">
                    <p className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Sparkles size={14} className="text-amber-500 shrink-0" />
                      <span>اشترك في إشعارات OneSignal الفورية</span>
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      فعّلها لتصلك أهداف الاتحاد والأخبار العاجلة حتى عند إغلاق التطبيق.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={subscribingDirect}
                    onClick={() => void handleDirectOneSignalSubscribe()}
                    className="ds-control shrink-0 rounded-xl bg-primary hover:bg-primary-dark text-white px-3 py-2 text-xs font-black shadow-md shadow-primary/20 flex items-center gap-1.5 disabled:opacity-60"
                  >
                    {subscribingDirect ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <BellRing size={14} />
                    )}
                    <span>تفعيل</span>
                  </button>
                </div>
              )}
            </div>

            {/* Feed */}
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {eligibleNotifications.length === 0 ? (
                <div className="py-12 text-center">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 dark:bg-white/5 text-slate-400 flex items-center justify-center mb-3">
                    <Bell size={22} />
                  </div>
                  <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                    لا توجد إشعارات داخلية حالياً
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    ستظهر هنا جميع الرسائل والتنبيهات المرسلة من إدارة قناة الاتحاد.
                  </p>
                </div>
              ) : (
                eligibleNotifications.map((item) => {
                  const unread = !isNotificationRead(item, profile.uid, localReadIds);
                  const isOneSignalInvite = item.actionType === 'onesignal_subscribe';
                  const isLink = item.actionType === 'link' && isSafeActionUrl(item.actionUrl);

                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        if (unread) void markAsRead(item);
                      }}
                      className={`rounded-xl border p-4 transition-colors ${
                        unread
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/60 border-emerald-500/40'
                          : 'bg-slate-50/70 dark:bg-white/5 border-slate-200 dark:border-white/10'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {unread && (
                            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                          )}
                          <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white leading-snug">
                            {item.title}
                          </h3>
                        </div>
                        <span className="text-[10px] font-bold text-slate-400 shrink-0">
                          {formatNotificationRelativeTime(item.createdAt)}
                        </span>
                      </div>

                      <p className="mt-1.5 text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-200 whitespace-pre-line">
                        {item.body}
                      </p>

                      {isOneSignalInvite && (
                        <div className="mt-3">
                          {isPushSubscribed ? (
                            <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-3 py-1.5 text-[11px] font-bold">
                              <CheckCircle2 size={14} />
                              <span>تم الاشتراك في إشعارات OneSignal بالفعل</span>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={busyActionId === item.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleNotificationAction(item);
                              }}
                              className="ds-control inline-flex items-center gap-2 rounded-xl bg-primary hover:bg-primary-dark text-white px-4 py-2 text-xs font-black shadow-md shadow-primary/20 transition-all disabled:opacity-60"
                            >
                              {busyActionId === item.id ? (
                                <Loader2 size={14} className="animate-spin" />
                              ) : (
                                <BellRing size={14} />
                              )}
                              <span>{item.actionLabel || 'اشترك في إشعارات OneSignal'}</span>
                            </button>
                          )}
                        </div>
                      )}

                      {isLink && (
                        <div className="mt-3">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleNotificationAction(item);
                            }}
                            className="ds-control inline-flex items-center gap-1.5 rounded-xl bg-primary hover:bg-primary-dark text-white px-4 py-2 text-xs font-black shadow-md shadow-primary/20 transition-all"
                          >
                            {String(item.actionUrl).startsWith('/') ? (
                              <ArrowUpLeft size={14} />
                            ) : (
                              <ExternalLink size={14} />
                            )}
                            <span>{item.actionLabel || 'فتح الرابط'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  const combined = (
    <>
      {renderBanner}
      {renderInboxModal}
    </>
  );

  if (typeof document !== 'undefined') {
    return createPortal(combined, document.body);
  }

  return combined;
};

export default InAppNotificationCenter;
