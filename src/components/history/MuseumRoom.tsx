import { useEffect, useRef, useState } from 'react';
import { ArrowUpLeft, ChevronLeft, ChevronRight, Hand, Landmark, Lightbulb, Shirt } from 'lucide-react';
import type { MuseumExhibit } from '../../lib/museumExhibits';
import { getOptimizedImage } from '../../lib/cloudinary';

interface Props {
  exhibits: MuseumExhibit[];
  reducedMotion: boolean;
  onOpen: (exhibit: MuseumExhibit) => void;
}

export default function MuseumRoom({ exhibits, reducedMotion, onOpen }: Props) {
  const [index, setIndex] = useState(0);
  const [warmLight, setWarmLight] = useState(true);
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const roomRef = useRef<HTMLDivElement>(null);
  const touchRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickUntil = useRef(0);
  const stripRef = useRef<HTMLDivElement>(null);
  const safeIndex = Math.min(index, Math.max(0, exhibits.length - 1));
  const active = exhibits[safeIndex];
  const step = (delta: number) => setIndex((current) => Math.max(0, Math.min(exhibits.length - 1, Math.min(current, exhibits.length - 1) + delta)));

  useEffect(() => {
    const strip = stripRef.current;
    const item = strip?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!strip || !item) return;
    const box = strip.getBoundingClientRect();
    const thumb = item.getBoundingClientRect();
    strip.scrollBy({ left: thumb.left - box.left - (box.width - thumb.width) / 2, behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [safeIndex, reducedMotion]);

  if (!active) return null;

  const framedPiece = (exhibit: MuseumExhibit, placement: 'center' | 'left' | 'right', targetIndex: number) => (
    <button type="button" key={placement} className={'museum-room-art is-' + placement}
      aria-label={placement === 'center' ? 'استكشف ' + exhibit.title : 'انتقل إلى ' + exhibit.title}
      onClick={() => placement === 'center' ? onOpen(exhibit) : setIndex(targetIndex)}>
      <span className="museum-room-lamp" aria-hidden="true" />
      <span className="museum-room-frame">
        {exhibit.coverUrl && !broken[exhibit.coverUrl] ? <img key={exhibit.coverUrl}
          src={getOptimizedImage(exhibit.coverUrl, placement === 'center' ? 800 : 400)} alt={exhibit.title}
          decoding="async" draggable={false} onError={() => setBroken((prev) => ({ ...prev, [exhibit.coverUrl]: true }))} />
          : <Shirt size={64} strokeWidth={1} aria-hidden="true" />}
        {placement === 'center' && <span className="museum-room-inspect"><ArrowUpLeft size={16} /> اقترب من القطعة</span>}
      </span>
      <span className="museum-room-label"><small>{exhibit.season || exhibit.eraLabel || 'من ذاكرة النادي'}</small><strong>{exhibit.title}</strong></span>
    </button>
  );

  return (
    <div className={'museum-room-experience' + (warmLight ? ' is-warm' : '')}>
      <div className="museum-room-topline"><span><Landmark size={15} /> قاعة ذاكرة الاتحاد</span>
        <button type="button" aria-pressed={warmLight} onClick={() => setWarmLight((value) => !value)}><Lightbulb size={16} /> {warmLight ? 'إضاءة دافئة' : 'إضاءة نهارية'}</button>
      </div>
      <div className="museum-room" ref={roomRef} role="region" aria-label="غرفة المتحف التفاعلية" tabIndex={0}
        onClickCapture={(event) => {
          if (Date.now() < suppressClickUntil.current) { event.preventDefault(); event.stopPropagation(); }
        }}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === 'ArrowLeft') { event.preventDefault(); step(1); }
          if (event.key === 'ArrowRight') { event.preventDefault(); step(-1); }
        }}
        onPointerMove={(event) => {
          if (reducedMotion || event.pointerType !== 'mouse') return;
          const bounds = event.currentTarget.getBoundingClientRect();
          event.currentTarget.style.setProperty('--room-look', `${((event.clientX - bounds.left) / bounds.width - 0.5) * 8}px`);
        }}
        onPointerLeave={(event) => event.currentTarget.style.setProperty('--room-look', '0px')}
        onTouchStart={(event) => { if (event.touches.length === 1) touchRef.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }; }}
        onTouchEnd={(event) => {
          const start = touchRef.current; touchRef.current = null;
          if (!start || !event.changedTouches.length) return;
          const dx = event.changedTouches[0].clientX - start.x;
          const dy = event.changedTouches[0].clientY - start.y;
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            suppressClickUntil.current = Date.now() + 400;
            step(dx > 0 ? 1 : -1);
          }
        }} onTouchCancel={() => { touchRef.current = null; }}>
        <div className="museum-room-architecture" aria-hidden="true">
          <div className="museum-room-ceiling" /><div className="museum-room-backwall" />
          <div className="museum-room-leftwall" /><div className="museum-room-rightwall" />
          <div className="museum-room-cornice" /><div className="museum-room-floor" />
          <div className="museum-room-wordmark"><span>الاتحاد السكندري</span><small>ذاكرة مدينة · حكاية أجيال</small></div>
          <div className="museum-room-bench" /><div className="museum-room-rope" />
        </div>
        <div className="museum-room-artworks">
          {safeIndex > 0 && framedPiece(exhibits[safeIndex - 1], 'right', safeIndex - 1)}
          {framedPiece(active, 'center', safeIndex)}
          {safeIndex < exhibits.length - 1 && framedPiece(exhibits[safeIndex + 1], 'left', safeIndex + 1)}
        </div>
        <span className="museum-room-position" dir="ltr">{String(safeIndex + 1).padStart(2, '0')} / {String(exhibits.length).padStart(2, '0')}</span>
        <p className="museum-room-hint"><Hand size={15} /> اسحب للتنقل · اضغط على القطعة للاقتراب</p>
      </div>
      <div className="museum-room-console">
        <button type="button" className="museum-room-step" onClick={() => step(-1)} disabled={safeIndex === 0} aria-label="المقتنى السابق"><ChevronRight size={22} /></button>
        <div aria-live="polite"><small>{active.eraLabel || 'من مجموعة النادي'}{active.season ? ' · ' + active.season : ''}</small><h3>{active.title}</h3></div>
        <button type="button" className="museum-room-step" onClick={() => step(1)} disabled={safeIndex === exhibits.length - 1} aria-label="المقتنى التالي"><ChevronLeft size={22} /></button>
        <button type="button" className="museum-room-open" onClick={() => onOpen(active)}>اكتشف الحكاية <ArrowUpLeft size={17} /></button>
      </div>
      <div className="museum-room-map" ref={stripRef} aria-label="مقتنيات الجولة">
        {exhibits.map((exhibit, itemIndex) => <button type="button" key={exhibit.id} aria-current={itemIndex === safeIndex ? 'true' : undefined}
          onClick={() => setIndex(itemIndex)} aria-label={'انتقل إلى ' + exhibit.title}>
          <span aria-hidden="true" />{String(itemIndex + 1).padStart(2, '0')}
        </button>)}
      </div>
    </div>
  );
}
