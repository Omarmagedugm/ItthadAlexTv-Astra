import type { AppNotification, InAppNotificationActionType, InAppNotificationDisplayMode } from '../store';

export const READ_INAPP_NOTIFICATIONS_KEY = 'ittihad-read-inapp-notifications-v1';
export const INAPP_NOTIFICATIONS_UPDATED_EVENT = 'ittihad-inapp-notifications-changed';
export const OPEN_INAPP_NOTIFICATIONS_EVENT = 'club:notifications';

export interface NotificationDraftInput {
  title: string;
  body: string;
  target: string;
  actionType: InAppNotificationActionType;
  actionLabel?: string;
  actionUrl?: string;
  displayMode: InAppNotificationDisplayMode;
  skipIfPushSubscribed: boolean;
}

export interface NotificationTemplate {
  id: string;
  label: string;
  description: string;
  draft: NotificationDraftInput;
}

export const INAPP_NOTIFICATION_TEMPLATES: NotificationTemplate[] = [
  {
    id: 'onesignal-invite',
    label: 'دعوة للاشتراك في إشعارات OneSignal',
    description: 'يرسل إشعاراً داخل التطبيق يدعو الجمهور لتفعيل إشعارات OneSignal بضغطة واحدة.',
    draft: {
      title: 'فعّل إشعارات الأهداف والأخبار العاجلة 🔔',
      body: 'اشترك الآن في إشعارات OneSignal الفورية لتصلك أهداف نادي الاتحاد السكندري والأخبار العاجلة ومواعيد المباريات فور حدوثها.',
      target: 'all',
      actionType: 'onesignal_subscribe',
      actionLabel: 'اشترك في الإشعارات الآن',
      actionUrl: '',
      displayMode: 'banner',
      skipIfPushSubscribed: true,
    },
  },
  {
    id: 'live-match-alert',
    label: 'تنبيه بث مباشر / مباراة',
    description: 'تنبيه منبثق يوجه الزوار مباشرة إلى صفحة البث المباشر.',
    draft: {
      title: 'مباراة سيد البلد بدأت الآن ⚽💚',
      body: 'ادخل الآن إلى غرفة البث المباشر وتابع تغطية المباراة لحظة بلحظة مع جماهير الاتحاد.',
      target: 'all',
      actionType: 'link',
      actionLabel: 'شاهد البث المباشر',
      actionUrl: '/live',
      displayMode: 'banner',
      skipIfPushSubscribed: false,
    },
  },
  {
    id: 'general-announcement',
    label: 'إعلان عام للجمهور',
    description: 'رسالة داخلية تظهر داخل التطبيق دون زر اشتراك أو رابط خارجي.',
    draft: {
      title: 'تنويه هام من قناة الاتحاد السكندري',
      body: 'اكتب نص التنويه أو الإعلان الذي تريد إيصاله لجميع مستخدمي التطبيق هنا.',
      target: 'all',
      actionType: 'none',
      actionLabel: '',
      actionUrl: '',
      displayMode: 'banner',
      skipIfPushSubscribed: false,
    },
  },
];

export const QUICK_INAPP_ROUTES: Array<{ label: string; path: string }> = [
  { label: 'البث المباشر', path: '/live' },
  { label: 'الأخبار', path: '/news' },
  { label: 'المباريات', path: '/matches' },
  { label: 'منطقة الجماهير', path: '/fan-zone' },
  { label: 'متحف وتاريخ النادي', path: '/history' },
  { label: 'المتجر', path: '/store' },
];

export function getNotificationTimestamp(createdAt?: unknown): number {
  if (!createdAt) return 0;
  if (typeof createdAt === 'number') return Number.isFinite(createdAt) ? createdAt : 0;
  if (typeof createdAt === 'string') {
    const parsed = new Date(createdAt).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof createdAt === 'object' && createdAt !== null) {
    const obj = createdAt as { toMillis?: () => number; toDate?: () => Date; seconds?: number };
    if (typeof obj.toMillis === 'function') return obj.toMillis();
    if (typeof obj.toDate === 'function') return obj.toDate().getTime();
    if (typeof obj.seconds === 'number') return obj.seconds * 1000;
  }
  return 0;
}

export function mergeNotifications(...lists: AppNotification[][]): AppNotification[] {
  const byId = new Map<string, AppNotification>();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item?.id) continue;
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => getNotificationTimestamp(b.createdAt) - getNotificationTimestamp(a.createdAt)
  );
}

export function getLocallyReadNotificationIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(READ_INAPP_NOTIFICATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function saveLocallyReadNotificationIds(ids: string[]): string[] {
  const unique = Array.from(new Set(ids)).slice(-200);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(READ_INAPP_NOTIFICATIONS_KEY, JSON.stringify(unique));
      window.dispatchEvent(new CustomEvent(INAPP_NOTIFICATIONS_UPDATED_EVENT));
    } catch {
      // Ignore storage quota errors
    }
  }
  return unique;
}

export function markNotificationReadLocally(id: string): string[] {
  if (!id) return getLocallyReadNotificationIds();
  const current = getLocallyReadNotificationIds();
  if (current.includes(id)) return current;
  return saveLocallyReadNotificationIds([...current, id]);
}

export function markAllNotificationsReadLocally(ids: string[]): string[] {
  const current = getLocallyReadNotificationIds();
  return saveLocallyReadNotificationIds([...current, ...ids.filter(Boolean)]);
}

export function isNotificationRead(
  notification: AppNotification,
  uid?: string,
  localReadIds: string[] = []
): boolean {
  if (localReadIds.includes(notification.id)) return true;
  if (uid && Array.isArray(notification.readBy) && notification.readBy.includes(uid)) return true;
  return false;
}

export function isNotificationEligibleForUser(
  notification: AppNotification,
  options: { uid?: string; isPushSubscribed: boolean }
): boolean {
  if (!notification || !notification.id) return false;
  if (notification.active === false) return false;

  const isForAll = notification.target === 'all';
  const isForUser = Boolean(options.uid && notification.target === options.uid);
  if (!isForAll && !isForUser) return false;

  if (
    notification.actionType === 'onesignal_subscribe' &&
    notification.skipIfPushSubscribed === true &&
    options.isPushSubscribed
  ) {
    return false;
  }

  return true;
}

export function getEligibleNotifications(
  notifications: AppNotification[],
  options: { uid?: string; isPushSubscribed: boolean }
): AppNotification[] {
  return mergeNotifications(notifications).filter((item) =>
    isNotificationEligibleForUser(item, options)
  );
}

export function getActiveBannerNotification(
  notifications: AppNotification[],
  options: {
    uid?: string;
    isPushSubscribed: boolean;
    localReadIds: string[];
    sessionDismissedIds?: string[];
  }
): AppNotification | null {
  const dismissed = options.sessionDismissedIds || [];
  const eligible = getEligibleNotifications(notifications, {
    uid: options.uid,
    isPushSubscribed: options.isPushSubscribed,
  });

  return (
    eligible.find((item) => {
      const mode = item.displayMode || 'banner';
      if (mode !== 'banner') return false;
      if (dismissed.includes(item.id)) return false;
      return !isNotificationRead(item, options.uid, options.localReadIds);
    }) || null
  );
}

export function isSafeActionUrl(rawUrl?: string): boolean {
  const value = String(rawUrl || '').trim();
  if (!value) return false;
  if (value.startsWith('/')) return !value.startsWith('//');
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateNotificationDraft(
  draft: Partial<NotificationDraftInput>
): { valid: boolean; error?: string; normalized?: NotificationDraftInput } {
  const title = String(draft.title || '').trim();
  const body = String(draft.body || '').trim();
  const target = String(draft.target || 'all').trim() || 'all';
  const actionType: InAppNotificationActionType =
    draft.actionType === 'onesignal_subscribe' || draft.actionType === 'link'
      ? draft.actionType
      : 'none';
  const displayMode: InAppNotificationDisplayMode =
    draft.displayMode === 'inbox' ? 'inbox' : 'banner';
  const actionLabel = String(draft.actionLabel || '').trim();
  const actionUrl = String(draft.actionUrl || '').trim();
  const skipIfPushSubscribed =
    actionType === 'onesignal_subscribe' ? Boolean(draft.skipIfPushSubscribed ?? true) : false;

  if (!title) {
    return { valid: false, error: 'يرجى كتابة عنوان الإشعار' };
  }
  if (title.length > 200) {
    return { valid: false, error: 'عنوان الإشعار يجب ألا يتجاوز 200 حرف' };
  }
  if (!body) {
    return { valid: false, error: 'يرجى كتابة نص الإشعار' };
  }
  if (body.length > 2000) {
    return { valid: false, error: 'نص الإشعار يجب ألا يتجاوز 2000 حرف' };
  }
  if (target.length > 128) {
    return { valid: false, error: 'معرف المستهدف غير صالح' };
  }
  if (actionType === 'link' && !isSafeActionUrl(actionUrl)) {
    return {
      valid: false,
      error: 'يرجى إدخال مسار صحيح داخل التطبيق (مثل /live) أو رابط يبدأ بـ https://',
    };
  }
  if (actionLabel.length > 100) {
    return { valid: false, error: 'نص الزر يجب ألا يتجاوز 100 حرف' };
  }
  if (actionUrl.length > 500) {
    return { valid: false, error: 'الرابط طويل جداً' };
  }

  return {
    valid: true,
    normalized: {
      title,
      body,
      target,
      actionType,
      actionLabel:
        actionLabel ||
        (actionType === 'onesignal_subscribe'
          ? 'اشترك في الإشعارات الآن'
          : actionType === 'link'
            ? 'عرض التفاصيل'
            : ''),
      actionUrl: actionType === 'link' ? actionUrl : '',
      displayMode,
      skipIfPushSubscribed,
    },
  };
}

export function formatNotificationRelativeTime(createdAt?: string): string {
  const ts = getNotificationTimestamp(createdAt);
  if (!ts) return 'الآن';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `منذ ${diffMin} د`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `منذ ${diffHour} س`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `منذ ${diffDay} يوم`;
  try {
    return new Date(ts).toLocaleDateString('ar-EG', {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}
