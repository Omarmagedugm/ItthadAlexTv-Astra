import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Megaphone, X } from 'lucide-react';

interface AnnouncementWidgetProps {
  sectionId?: string;
  title?: string;
  subtitle?: string;
  buttonText?: string;
  link?: string;
  dismissible?: boolean;
  className?: string;
}

const GREEN = '#0B3D2E';

/**
 * Admin-controllable announcement banner for the homepage.
 * Config comes from the home section itself (title/subtitle/buttonText/link),
 * edited in Admin → إدارة وترتيب ويدجات الصفحة الرئيسية.
 * Visitors can dismiss it; the dismissal is remembered per announcement
 * content, so editing the title in admin makes it show again.
 */
export default function AnnouncementWidget({
  sectionId = 'announcement',
  title,
  subtitle,
  buttonText,
  link,
  dismissible = true,
  className = '',
}: AnnouncementWidgetProps) {
  const heading = title?.trim() || 'قسم جديد: صفحة الفريق 🟢';
  const storageKey = `announcement-dismissed:${sectionId}:${heading}`;
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(storageKey) === '1';
    } catch {
      return false;
    }
  });

  if (dismissed) return null;

  const target = link?.trim() || '/team';
  const isExternal = /^https?:\/\//i.test(target);
  const cta = buttonText?.trim() || 'اكتشف الآن';

  const handleDismiss = () => {
    try {
      window.localStorage.setItem(storageKey, '1');
    } catch {
      // storage unavailable: still hide for this session
    }
    setDismissed(true);
  };

  const ctaClassName =
    'inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-extrabold text-[#0B3D2E] shadow-sm transition hover:bg-emerald-50';

  return (
    <section
      dir="rtl"
      aria-label={heading}
      className={`relative overflow-hidden rounded-2xl border border-emerald-400/30 text-white shadow-md ${className}`}
      style={{ background: `linear-gradient(135deg, ${GREEN}, #0e5a41 60%, #12805c)` }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -left-8 -top-10 h-32 w-32 rounded-full bg-white/10 blur-2xl"
      />
      {dismissible && (
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="إخفاء الإعلان"
          className="absolute left-2.5 top-2.5 z-10 rounded-full bg-white/10 p-1.5 text-emerald-50/90 transition hover:bg-white/20 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
      <div className="relative flex flex-wrap items-center gap-3 px-4 py-4 sm:px-5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-emerald-50">
          <Megaphone className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-extrabold leading-snug sm:text-lg">{heading}</h2>
          {subtitle?.trim() && (
            <p className="mt-0.5 text-xs font-bold leading-relaxed text-emerald-50/85 sm:text-sm">
              {subtitle.trim()}
            </p>
          )}
        </div>
        {isExternal ? (
          <a href={target} target="_blank" rel="noopener noreferrer" className={ctaClassName}>
            {cta}
            <ArrowLeft className="h-3.5 w-3.5" />
          </a>
        ) : (
          <Link to={target} className={ctaClassName}>
            {cta}
            <ArrowLeft className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
    </section>
  );
}
