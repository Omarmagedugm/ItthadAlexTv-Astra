import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AppNotification } from '../src/store';
import {
  getActiveBannerNotification,
  getEligibleNotifications,
  INAPP_NOTIFICATION_TEMPLATES,
  isNotificationEligibleForUser,
  isNotificationRead,
  isSafeActionUrl,
  mergeNotifications,
  validateNotificationDraft,
} from '../src/lib/inAppNotifications';

const sampleBroadcastOneSignal: AppNotification = {
  id: 'notif-onesignal-1',
  title: 'فعّل إشعارات OneSignal',
  body: 'اشترك لتصلك الأهداف والأخبار العاجلة',
  target: 'all',
  actionType: 'onesignal_subscribe',
  actionLabel: 'اشترك الآن',
  displayMode: 'banner',
  skipIfPushSubscribed: true,
  active: true,
  createdAt: '2026-12-15T12:00:00.000Z',
  readBy: [],
};

const samplePersonalBusiness: AppNotification = {
  id: 'notif-business-1',
  title: 'تم قبول مشروعك في اتحاداوي بيزنس',
  body: 'مبروك! مشروعك متاح الآن',
  target: 'user-123',
  createdAt: '2026-12-15T13:00:00.000Z',
  readBy: [],
};

const sampleInboxOnly: AppNotification = {
  id: 'notif-inbox-1',
  title: 'تحديث الجدول',
  body: 'تم تحديث جدول مباريات السلة',
  target: 'all',
  actionType: 'link',
  actionUrl: '/matches',
  displayMode: 'inbox',
  active: true,
  createdAt: '2026-12-15T14:00:00.000Z',
  readBy: [],
};

test('mergeNotifications deduplicates by id and sorts newest first', () => {
  const merged = mergeNotifications(
    [sampleBroadcastOneSignal, sampleInboxOnly],
    [samplePersonalBusiness, { ...sampleBroadcastOneSignal, title: 'محدث' }]
  );
  assert.equal(merged.length, 3);
  assert.equal(merged[0].id, 'notif-inbox-1');
  assert.equal(merged[1].id, 'notif-business-1');
  assert.equal(merged[2].id, 'notif-onesignal-1');
  assert.equal(merged[2].title, 'محدث');
});

test('isNotificationEligibleForUser enforces audience, active flag, and OneSignal subscription skip', () => {
  // Guest (unsubscribed) sees broadcast OneSignal invite
  assert.equal(
    isNotificationEligibleForUser(sampleBroadcastOneSignal, {
      uid: undefined,
      isPushSubscribed: false,
    }),
    true
  );

  // User already subscribed to OneSignal does NOT see invite when skipIfPushSubscribed=true
  assert.equal(
    isNotificationEligibleForUser(sampleBroadcastOneSignal, {
      uid: 'user-123',
      isPushSubscribed: true,
    }),
    false
  );

  // Personal notification only visible to matching uid
  assert.equal(
    isNotificationEligibleForUser(samplePersonalBusiness, {
      uid: undefined,
      isPushSubscribed: false,
    }),
    false
  );
  assert.equal(
    isNotificationEligibleForUser(samplePersonalBusiness, {
      uid: 'other-user',
      isPushSubscribed: false,
    }),
    false
  );
  assert.equal(
    isNotificationEligibleForUser(samplePersonalBusiness, {
      uid: 'user-123',
      isPushSubscribed: true,
    }),
    true
  );

  // Inactive notifications are hidden
  assert.equal(
    isNotificationEligibleForUser({ ...sampleBroadcastOneSignal, active: false }, {
      uid: undefined,
      isPushSubscribed: false,
    }),
    false
  );
});

test('getActiveBannerNotification selects newest unread banner and respects inbox mode & dismissals', () => {
  const list = [sampleInboxOnly, samplePersonalBusiness, sampleBroadcastOneSignal];

  // Unread personal notification (default banner mode) comes before older broadcast
  const banner1 = getActiveBannerNotification(list, {
    uid: 'user-123',
    isPushSubscribed: false,
    localReadIds: [],
    sessionDismissedIds: [],
  });
  assert.equal(banner1?.id, 'notif-business-1');

  // Once personal is dismissed, broadcast OneSignal invite banner becomes active
  const banner2 = getActiveBannerNotification(list, {
    uid: 'user-123',
    isPushSubscribed: false,
    localReadIds: [],
    sessionDismissedIds: ['notif-business-1'],
  });
  assert.equal(banner2?.id, 'notif-onesignal-1');

  // Inbox-only notifications do NOT pop up as floating banners
  const banner3 = getActiveBannerNotification([sampleInboxOnly], {
    uid: undefined,
    isPushSubscribed: false,
    localReadIds: [],
    sessionDismissedIds: [],
  });
  assert.equal(banner3, null);

  // Eligible inbox list still includes inbox-only notifications
  const eligible = getEligibleNotifications([sampleInboxOnly], {
    uid: undefined,
    isPushSubscribed: false,
  });
  assert.equal(eligible.length, 1);
});

test('isNotificationRead detects both Firestore readBy and localReadIds', () => {
  assert.equal(isNotificationRead(sampleBroadcastOneSignal, 'u1', []), false);
  assert.equal(isNotificationRead(sampleBroadcastOneSignal, 'u1', ['notif-onesignal-1']), true);
  assert.equal(
    isNotificationRead({ ...sampleBroadcastOneSignal, readBy: ['u1'] }, 'u1', []),
    true
  );
});

test('validateNotificationDraft and isSafeActionUrl validate inputs safely', () => {
  assert.equal(isSafeActionUrl('/live'), true);
  assert.equal(isSafeActionUrl('https://itthadalextv.com/live'), true);
  assert.equal(isSafeActionUrl('//evil.com'), false);
  assert.equal(isSafeActionUrl('javascript:alert(1)'), false);

  const missingTitle = validateNotificationDraft({ title: '', body: 'نص' });
  assert.equal(missingTitle.valid, false);

  const badLink = validateNotificationDraft({
    title: 'عنوان',
    body: 'محتوى',
    actionType: 'link',
    actionUrl: 'javascript:alert(1)',
  });
  assert.equal(badLink.valid, false);

  const validOneSignal = validateNotificationDraft({
    title: 'اشترك الآن',
    body: 'لا تفوت الأهداف',
    target: 'all',
    actionType: 'onesignal_subscribe',
    displayMode: 'banner',
    skipIfPushSubscribed: true,
  });
  assert.equal(validOneSignal.valid, true);
  assert.equal(validOneSignal.normalized?.actionLabel, 'اشترك في الإشعارات الآن');
});

test('OneSignal invite template is configured as independent in-app notification', () => {
  const tpl = INAPP_NOTIFICATION_TEMPLATES.find((t) => t.id === 'onesignal-invite');
  assert(tpl, 'onesignal-invite template must exist');
  assert.equal(tpl.draft.actionType, 'onesignal_subscribe');
  assert.equal(tpl.draft.target, 'all');
  assert.equal(tpl.draft.skipIfPushSubscribed, true);
});

test('firestore.rules supports guest reads for broadcast notifications and validates schema', () => {
  const rules = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8');
  assert(rules.includes('function isValidNotification(data)'), 'isValidNotification helper missing');
  assert(rules.includes("resource.data.target == 'all'"), 'broadcast target read rule missing');
});
