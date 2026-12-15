import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from 'firebase/firestore';
import {
  ArrowUpLeft,
  Bell,
  BellRing,
  CheckCircle2,
  Eye,
  EyeOff,
  Link2,
  Loader2,
  Megaphone,
  Send,
  Sparkles,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  useAppStore,
  type AppNotification,
  type InAppNotificationActionType,
  type InAppNotificationDisplayMode,
} from '../../store';
import {
  formatNotificationRelativeTime,
  INAPP_NOTIFICATION_TEMPLATES,
  QUICK_INAPP_ROUTES,
  validateNotificationDraft,
} from '../../lib/inAppNotifications';
import { logAdminActivity } from '../../lib/auditLogger';

const AdminNotificationsManager: React.FC = () => {
  const { profile, users } = useAppStore();

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [targetType, setTargetType] = useState<'all' | 'user'>('all');
  const [targetUid, setTargetUid] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [displayMode, setDisplayMode] = useState<InAppNotificationDisplayMode>('banner');
  const [actionType, setActionType] = useState<InAppNotificationActionType>('onesignal_subscribe');
  const [actionLabel, setActionLabel] = useState('اشترك في إشعارات OneSignal الآن');
  const [actionUrl, setActionUrl] = useState('');
  const [skipIfPushSubscribed, setSkipIfPushSubscribed] = useState(true);

  const [sending, setSending] = useState(false);
  const [sentNotifications, setSentNotifications] = useState<AppNotification[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  useEffect(() => {
    const q = query(
      collection(db, 'notifications'),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as any),
        })) as AppNotification[];
        setSentNotifications(items);
        setLoadingList(false);
      },
      (err) => {
        setLoadingList(false);
        if (err?.code !== 'permission-denied') {
          handleFirestoreError(err, OperationType.LIST, 'notifications');
        }
      }
    );
    return () => unsub();
  }, []);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users.slice(0, 12);
    return users
      .filter((u) => {
        const hay = `${u.name || ''} ${u.email || ''} ${u.uid || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 12);
  }, [users, userSearch]);

  const applyTemplate = (templateId: string) => {
    const tpl = INAPP_NOTIFICATION_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    setTitle(tpl.draft.title);
    setBody(tpl.draft.body);
    setTargetType(tpl.draft.target === 'all' ? 'all' : 'user');
    setActionType(tpl.draft.actionType);
    setActionLabel(tpl.draft.actionLabel || '');
    setActionUrl(tpl.draft.actionUrl || '');
    setDisplayMode(tpl.draft.displayMode);
    setSkipIfPushSubscribed(tpl.draft.skipIfPushSubscribed);
    toast.success(`تم تطبيق قالب: ${tpl.label}`);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;

    const resolvedTarget = targetType === 'all' ? 'all' : targetUid.trim();
    if (targetType === 'user' && !resolvedTarget) {
      toast.error('يرجى اختيار العضو أو إدخال معرف العضو (UID)');
      return;
    }

    const validation = validateNotificationDraft({
      title,
      body,
      target: resolvedTarget,
      actionType,
      actionLabel,
      actionUrl,
      displayMode,
      skipIfPushSubscribed,
    });

    if (!validation.valid || !validation.normalized) {
      toast.error(validation.error || 'بيانات الإشعار غير مكتملة');
      return;
    }

    setSending(true);
    try {
      const payload = {
        title: validation.normalized.title,
        body: validation.normalized.body,
        target: validation.normalized.target,
        actionType: validation.normalized.actionType,
        actionLabel: validation.normalized.actionLabel || '',
        actionUrl: validation.normalized.actionUrl || '',
        displayMode: validation.normalized.displayMode,
        skipIfPushSubscribed: validation.normalized.skipIfPushSubscribed,
        active: true,
        createdAt: new Date().toISOString(),
        createdBy: profile.uid || '',
        createdByName: profile.name || 'الإدارة',
        readBy: [],
      };

      const docRef = await addDoc(collection(db, 'notifications'), payload);

      await logAdminActivity({
        action: 'create',
        collectionName: 'notifications',
        collectionLabel: 'إشعارات التطبيق الداخلية',
        itemId: docRef.id,
        itemTitle: payload.title,
        itemData: payload,
      });

      toast.success('تم إرسال الإشعار الداخلي للمستخدمين فوراً 🔔');
      setTitle('');
      setBody('');
      if (actionType === 'link') setActionUrl('');
    } catch (err) {
      toast.error('حدث خطأ أثناء إرسال الإشعار الداخلي');
      handleFirestoreError(err, OperationType.CREATE, 'notifications');
    } finally {
      setSending(false);
    }
  };

  const handleToggleActive = async (item: AppNotification) => {
    const nextActive = item.active === false;
    try {
      await updateDoc(doc(db, 'notifications', item.id), {
        active: nextActive,
      });
      toast.success(nextActive ? 'تم إعادة تفعيل الإشعار' : 'تم إيقاف ظهور الإشعار');
    } catch (err) {
      toast.error('تعذر تحديث حالة الإشعار');
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${item.id}`);
    }
  };

  const handleDelete = async (item: AppNotification) => {
    if (!window.confirm(`هل تريد حذف الإشعار "${item.title}" نهائياً؟`)) return;
    try {
      await deleteDoc(doc(db, 'notifications', item.id));
      await logAdminActivity({
        action: 'delete',
        collectionName: 'notifications',
        collectionLabel: 'إشعارات التطبيق الداخلية',
        itemId: item.id,
        itemTitle: item.title,
        itemData: item,
      });
      toast.success('تم حذف الإشعار');
    } catch (err) {
      toast.error('تعذر حذف الإشعار');
      handleFirestoreError(err, OperationType.DELETE, `notifications/${item.id}`);
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* Header Banner */}
      <div className="ds-content-card bg-white dark:bg-card-dark rounded-2xl border border-border-light dark:border-border-dark p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Bell size={22} />
            </div>
            <div>
              <h2 className="ds-content-heading text-base font-black text-slate-900 dark:text-white">
                إشعارات التطبيق الداخلية (مستقلة عن OneSignal)
              </h2>
              <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400 leading-relaxed">
                أرسل إشعارات وتنبيهات مباشرة داخل التطبيق لكل الزوار والأعضاء دون استخدام OneSignal. يمكنك إضافة زر تفاعلي في الإشعار لدعوة المستخدمين للاشتراك في OneSignal بضغطة واحدة.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 self-start rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-1.5 text-[11px] font-black text-emerald-700 dark:text-emerald-300 shrink-0">
            <CheckCircle2 size={14} />
            يعمل داخلياً 100%
          </span>
        </div>

        {/* Preset Templates */}
        <div className="mt-5 pt-5 border-t border-slate-100 dark:border-white/10">
          <p className="text-xs font-black text-slate-700 dark:text-slate-200 mb-3 flex items-center gap-1.5">
            <Sparkles size={14} className="text-amber-500" />
            قوالب جاهزة بضغطة واحدة:
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {INAPP_NOTIFICATION_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => applyTemplate(tpl.id)}
                className="ds-content-card text-right rounded-xl border border-slate-200 dark:border-white/10 hover:border-primary/60 bg-slate-50/70 dark:bg-white/5 p-3.5 transition-all hover:shadow-md"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-slate-900 dark:text-white">
                    {tpl.label}
                  </span>
                  <ArrowUpLeft size={14} className="text-primary shrink-0" />
                </div>
                <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-relaxed">
                  {tpl.description}
                </p>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Compose + Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form
          onSubmit={handleSend}
          className="lg:col-span-2 ds-content-card bg-white dark:bg-card-dark rounded-2xl border border-border-light dark:border-border-dark p-5 sm:p-6 shadow-sm space-y-4"
        >
          <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Send size={16} className="text-primary" />
            إنشاء إشعار داخلي جديد
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                عنوان الإشعار *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
                placeholder="مثال: فعّل إشعارات الأهداف والأخبار العاجلة 🔔"
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:border-primary"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                نص الرسالة *
              </label>
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="اكتب الرسالة التي ستظهر للمستخدمين داخل التطبيق..."
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:border-primary"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                طريقة العرض داخل التطبيق
              </label>
              <select
                value={displayMode}
                onChange={(e) =>
                  setDisplayMode(e.target.value as InAppNotificationDisplayMode)
                }
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-primary"
              >
                <option value="banner">
                  إشعار منبثق أعلى الشاشة + سجل الجرس (موصى به)
                </option>
                <option value="inbox">يظهر في جرس الإشعارات فقط</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                الجمهور المستهدف
              </label>
              <select
                value={targetType}
                onChange={(e) => setTargetType(e.target.value as 'all' | 'user')}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-primary"
              >
                <option value="all">كل الزوار والأعضاء داخل التطبيق</option>
                <option value="user">عضو محدد (UID)</option>
              </select>
            </div>

            {targetType === 'user' && (
              <div className="sm:col-span-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/5 p-3.5 space-y-2.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  اختر العضو أو أدخل الـ UID الخاص به
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="ابحث بالاسم أو البريد..."
                    className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-card-dark px-3 py-2 text-xs font-bold"
                  />
                  <input
                    type="text"
                    value={targetUid}
                    onChange={(e) => setTargetUid(e.target.value)}
                    placeholder="معرف العضو (UID)"
                    className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-card-dark px-3 py-2 text-xs font-mono"
                  />
                </div>
                {filteredUsers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-1">
                    {filteredUsers.map((u) => (
                      <button
                        key={u.uid}
                        type="button"
                        onClick={() => setTargetUid(u.uid || '')}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold border transition-colors ${
                          targetUid === u.uid
                            ? 'bg-primary text-white border-primary'
                            : 'bg-white dark:bg-card-dark text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10 hover:border-primary'
                        }`}
                      >
                        <User size={11} />
                        <span>{u.name || u.email || u.uid}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                الإجراء التفاعلي عند ضغط المستخدم
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setActionType('onesignal_subscribe');
                    if (!actionLabel.trim()) {
                      setActionLabel('اشترك في إشعارات OneSignal الآن');
                    }
                  }}
                  className={`rounded-xl border p-3 text-right transition-all ${
                    actionType === 'onesignal_subscribe'
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-black">
                    <BellRing size={15} />
                    <span>اشتراك OneSignal</span>
                  </div>
                  <p className="mt-1 text-[10px] opacity-80">
                    يفتح نافذة الاشتراك في OneSignal مباشرة
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActionType('link');
                    if (
                      !actionLabel.trim() ||
                      actionLabel === 'اشترك في إشعارات OneSignal الآن'
                    ) {
                      setActionLabel('فتح الصفحة الآن');
                    }
                  }}
                  className={`rounded-xl border p-3 text-right transition-all ${
                    actionType === 'link'
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-black">
                    <Link2 size={15} />
                    <span>رابط أو صفحة</span>
                  </div>
                  <p className="mt-1 text-[10px] opacity-80">
                    ينقل الزائر إلى أي صفحة في التطبيق أو رابط
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActionType('none')}
                  className={`rounded-xl border p-3 text-right transition-all ${
                    actionType === 'none'
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-black">
                    <Megaphone size={15} />
                    <span>تنبيه نصي فقط</span>
                  </div>
                  <p className="mt-1 text-[10px] opacity-80">
                    عرض الرسالة مع زر إغلاق / تمت القراءة
                  </p>
                </button>
              </div>
            </div>

            {actionType !== 'none' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  نص زر الإجراء
                </label>
                <input
                  type="text"
                  value={actionLabel}
                  onChange={(e) => setActionLabel(e.target.value)}
                  maxLength={100}
                  placeholder={
                    actionType === 'onesignal_subscribe'
                      ? 'اشترك في إشعارات OneSignal الآن'
                      : 'عرض التفاصيل'
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-primary"
                />
              </div>
            )}

            {actionType === 'link' && (
              <div className="sm:col-span-2 space-y-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  رابط التوجيه (داخلي مثل /live أو خارجي https://...)
                </label>
                <input
                  type="text"
                  value={actionUrl}
                  onChange={(e) => setActionUrl(e.target.value)}
                  maxLength={500}
                  placeholder="/live"
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3.5 py-2.5 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-primary"
                />
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_INAPP_ROUTES.map((route) => (
                    <button
                      key={route.path}
                      type="button"
                      onClick={() => setActionUrl(route.path)}
                      className="rounded-lg bg-slate-100 dark:bg-white/10 hover:bg-primary/15 hover:text-primary px-2.5 py-1 text-[11px] font-bold transition-colors"
                    >
                      {route.label} ({route.path})
                    </button>
                  ))}
                </div>
              </div>
            )}

            {actionType === 'onesignal_subscribe' && (
              <div className="sm:col-span-2">
                <label className="flex items-center gap-2.5 cursor-pointer rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
                  <input
                    type="checkbox"
                    checked={skipIfPushSubscribed}
                    onChange={(e) => setSkipIfPushSubscribed(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 rounded"
                  />
                  <div>
                    <span className="block text-xs font-black text-slate-900 dark:text-white">
                      إخفاء تلقائياً عن المشتركين بالفعل في OneSignal
                    </span>
                    <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      يظهر الإشعار فقط لمن لم يشترك بعد في إشعارات OneSignal على جهازه.
                    </span>
                  </div>
                </label>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={sending}
            className="ds-control w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary-dark text-white px-6 py-3 text-sm font-black shadow-lg shadow-primary/25 transition-all disabled:opacity-60"
          >
            {sending ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}
            <span>إرسال الإشعار الداخلي الآن</span>
          </button>
        </form>

        {/* Live Preview Card */}
        <div className="ds-content-card bg-white dark:bg-card-dark rounded-2xl border border-border-light dark:border-border-dark p-5 shadow-sm flex flex-col justify-between gap-4">
          <div>
            <h3 className="text-xs font-black text-slate-500 dark:text-slate-400 mb-3">
              معاينة ظهور الإشعار للجمهور
            </h3>
            <div className="rounded-2xl bg-slate-50 dark:bg-[#072418] border-2 border-emerald-500/40 p-4 shadow-lg">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 shrink-0 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  {actionType === 'onesignal_subscribe' ? (
                    <BellRing size={19} />
                  ) : (
                    <Megaphone size={19} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    <span>إشعار داخلي • الآن</span>
                  </div>
                  <h4 className="mt-1 text-sm font-black text-slate-900 dark:text-white leading-snug">
                    {title.trim() || 'عنوان الإشعار يظهر هنا'}
                  </h4>
                  <p className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                    {body.trim() || 'نص الإشعار الذي سيشاهده الزوار داخل التطبيق...'}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex items-center gap-2">
                {actionType === 'onesignal_subscribe' ? (
                  <div className="flex-1 rounded-xl bg-primary text-white py-2 px-3 text-center text-xs font-black flex items-center justify-center gap-1.5">
                    <BellRing size={14} />
                    <span>{actionLabel.trim() || 'اشترك في إشعارات OneSignal'}</span>
                  </div>
                ) : actionType === 'link' ? (
                  <div className="flex-1 rounded-xl bg-primary text-white py-2 px-3 text-center text-xs font-black flex items-center justify-center gap-1.5">
                    <ArrowUpLeft size={14} />
                    <span>{actionLabel.trim() || 'عرض التفاصيل'}</span>
                  </div>
                ) : (
                  <div className="flex-1 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 py-2 px-3 text-center text-xs font-bold">
                    تمت القراءة
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 p-3 text-[11px] font-medium text-slate-600 dark:text-slate-300 leading-relaxed">
            هذا الإشعار يصل فوراً لكل من يفتح التطبيق في الوقت الفعلي ولا يعتمد على أذونات المتصفح أو خادم OneSignal.
          </div>
        </div>
      </div>

      {/* Sent Notifications List */}
      <div className="ds-content-card bg-white dark:bg-card-dark rounded-2xl border border-border-light dark:border-border-dark p-5 sm:p-6 shadow-sm">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h3 className="text-sm font-black text-slate-900 dark:text-white">
            سجل الإشعارات الداخلية المرسلة ({sentNotifications.length})
          </h3>
        </div>

        {loadingList ? (
          <div className="py-10 flex items-center justify-center text-slate-400">
            <Loader2 size={22} className="animate-spin" />
          </div>
        ) : sentNotifications.length === 0 ? (
          <div className="py-10 text-center rounded-xl border border-dashed border-slate-200 dark:border-white/10 text-xs font-bold text-slate-400">
            لم يتم إرسال أي إشعارات داخلية بعد.
          </div>
        ) : (
          <div className="space-y-3">
            {sentNotifications.map((item) => {
              const isActive = item.active !== false;
              const readCount = Array.isArray(item.readBy) ? item.readBy.length : 0;
              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-4 transition-colors ${
                    isActive
                      ? 'bg-slate-50/70 dark:bg-white/5 border-slate-200 dark:border-white/10'
                      : 'bg-slate-100/60 dark:bg-white/[0.02] border-slate-200/60 dark:border-white/5 opacity-65'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                          {item.title}
                        </h4>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-black ${
                            isActive
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-200 dark:bg-white/10 text-slate-500'
                          }`}
                        >
                          {isActive ? 'نشط' : 'متوقف'}
                        </span>
                        <span className="rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-300 px-2 py-0.5 text-[10px] font-bold inline-flex items-center gap-1">
                          {item.target === 'all' ? (
                            <>
                              <Users size={11} />
                              <span>الجميع</span>
                            </>
                          ) : (
                            <>
                              <User size={11} />
                              <span>عضو محدد</span>
                            </>
                          )}
                        </span>
                        {item.actionType === 'onesignal_subscribe' && (
                          <span className="rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 px-2 py-0.5 text-[10px] font-bold inline-flex items-center gap-1">
                            <BellRing size={11} />
                            <span>دعوة اشتراك OneSignal</span>
                          </span>
                        )}
                        {item.actionType === 'link' && item.actionUrl && (
                          <span className="rounded-md bg-purple-500/15 text-purple-700 dark:text-purple-300 px-2 py-0.5 text-[10px] font-bold inline-flex items-center gap-1">
                            <Link2 size={11} />
                            <span dir="ltr">{item.actionUrl}</span>
                          </span>
                        )}
                      </div>

                      <p className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-pre-line">
                        {item.body}
                      </p>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-slate-400">
                        <span>{formatNotificationRelativeTime(item.createdAt)}</span>
                        <span>•</span>
                        <span>طريقة العرض: {item.displayMode === 'inbox' ? 'الجرس فقط' : 'منبثق + الجرس'}</span>
                        <span>•</span>
                        <span>قرأه (أعضاء): {readCount}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(item)}
                        title={isActive ? 'إيقاف ظهور الإشعار' : 'إعادة تفعيل الإشعار'}
                        className="ds-control inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-card-dark px-2.5 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-primary"
                      >
                        {isActive ? <EyeOff size={14} /> : <Eye size={14} />}
                        <span>{isActive ? 'إيقاف' : 'تفعيل'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(item)}
                        title="حذف الإشعار"
                        className="ds-control inline-flex items-center gap-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 px-2.5 py-1.5 text-[11px] font-bold"
                      >
                        <Trash2 size={14} />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminNotificationsManager;
