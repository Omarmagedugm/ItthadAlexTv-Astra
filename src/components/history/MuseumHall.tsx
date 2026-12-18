import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import MuseumRoom from './MuseumRoom';
import {
  ChevronLeft,
  ChevronRight,
  Landmark,
  Layers,
  Search,
  Shirt,
  X,
} from 'lucide-react';
import { getOptimizedImage } from '../../lib/cloudinary';
import { resolveRtlSliderDelta } from '../../lib/mediaGallery';
import {
  MUSEUM_CATEGORY_TITLE,
  collectMuseumTimelineEras,
  filterMuseumExhibits,
  type MuseumEraFilter,
  type MuseumExhibit,
} from '../../lib/museumExhibits';
import { normalizeGalleryCategoryTitle } from '../../lib/mediaGallery';

interface MuseumHallProps {
  exhibits: MuseumExhibit[];
  reducedMotion: boolean;
}

export default function MuseumHall({ exhibits, reducedMotion }: MuseumHallProps) {
  const [selectedEra, setSelectedEra] = useState<MuseumEraFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeExhibit, setActiveExhibit] = useState<MuseumExhibit | null>(null);
  const dialogRef = useDialogFocus(Boolean(activeExhibit));
  const [viewMode, setViewMode] = useState<'room' | 'grid'>('room');
  const [slideIndex, setSlideIndex] = useState(0);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});
  const swipeStartRef = useRef<{ x: number; y: number; isTouch: boolean; lockedHorizontal: boolean } | null>(null);
  const thumbStripRef = useRef<HTMLDivElement | null>(null);

  const timelineEras = useMemo(() => collectMuseumTimelineEras(exhibits), [exhibits]);

  const eraCounts = useMemo(() => {
    const counts: Record<string, number> = { all: exhibits.length };
    for (const era of timelineEras) counts[era.id] = 0;
    for (const ex of exhibits) {
      if (!ex.eraId) continue;
      if (counts[ex.eraId] !== undefined) {
        counts[ex.eraId] += 1;
      } else {
        const exKey = normalizeGalleryCategoryTitle(ex.eraId);
        const match = timelineEras.find(
          (e) => (normalizeGalleryCategoryTitle(e.id) || e.id) === exKey
        );
        if (match) counts[match.id] = (counts[match.id] || 0) + 1;
      }
    }
    return counts;
  }, [exhibits, timelineEras]);

  const filteredExhibits = useMemo(
    () =>
      filterMuseumExhibits(exhibits, {
        era: selectedEra,
        searchQuery,
      }),
    [exhibits, selectedEra, searchQuery]
  );

  // Keep open exhibit synced if live Firestore data updates
  const syncedActiveExhibit = useMemo(() => {
    if (!activeExhibit) return null;
    return exhibits.find((e) => e.id === activeExhibit.id) || activeExhibit;
  }, [activeExhibit, exhibits]);

  const activeSlides = syncedActiveExhibit?.images || [];
  const hasMultipleSlides = activeSlides.length > 1;
  const safeSlideIndex =
    activeSlides.length > 0
      ? Math.max(0, Math.min(slideIndex, activeSlides.length - 1))
      : 0;

  const openExhibitModal = useCallback((exhibit: MuseumExhibit) => {
    setSlideIndex(0);
    setDragOffsetX(0);
    setActiveExhibit(exhibit);
  }, []);

  const closeExhibitModal = useCallback(() => {
    setActiveExhibit(null);
    setSlideIndex(0);
    setDragOffsetX(0);
  }, []);

  const stepSlide = useCallback(
    (delta: 1 | -1) => {
      if (!syncedActiveExhibit || activeSlides.length <= 1) return;
      setDragOffsetX(0);
      setSlideIndex((prev) => {
        const next = prev + delta;
        if (next < 0 || next >= activeSlides.length) return prev;
        return next;
      });
    },
    [syncedActiveExhibit, activeSlides.length]
  );

  // Keyboard navigation + body scroll lock for exhibit modal
  useEffect(() => {
    if (!syncedActiveExhibit) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeExhibitModal();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepSlide(1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepSlide(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [syncedActiveExhibit, closeExhibitModal, stepSlide]);

  // Center active thumbnail inside the strip without scrolling outer containers (RTL-safe)
  useEffect(() => {
    if (!syncedActiveExhibit || !hasMultipleSlides || !thumbStripRef.current) return;
    const strip = thumbStripRef.current;
    const activeThumb = strip.querySelector<HTMLElement>('[data-active-thumb="true"]');
    if (!activeThumb) return;
    const stripRect = strip.getBoundingClientRect();
    const thumbRect = activeThumb.getBoundingClientRect();
    const delta =
      thumbRect.left - stripRect.left - (stripRect.width - thumbRect.width) / 2;
    strip.scrollTo({
      left: strip.scrollLeft + delta,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  }, [syncedActiveExhibit?.id, hasMultipleSlides, safeSlideIndex, reducedMotion]);

  const activeSlideUrl = activeSlides[safeSlideIndex] || syncedActiveExhibit?.coverUrl || '';

  return (
    <section className="museum-hall-shell" aria-label={MUSEUM_CATEGORY_TITLE}>
      {/* Overhead architectural gallery illumination */}
      <div className="museum-hall-spotlight-wash" aria-hidden="true" />

      {/* Title Plaque & Search Bar */}
      <header className="museum-hall-plaque">
        <div className="museum-plaque-copy">
          <p className="museum-plaque-kicker">قاعة المقتنيات التاريخية · منذ 1906</p>
          <h2>{MUSEUM_CATEGORY_TITLE}</h2>
          <p className="museum-plaque-subtitle">
            ادخل غرفة الذكريات. تنقّل بين القطع، واقترب من كل مقتنى لتكتشف صوره وحكايته.
          </p>
        </div>

        <div className="museum-plaque-tools">
          <div className="museum-plaque-metric">
            <span className="tabular-nums">{exhibits.length}</span>
            <small>{exhibits.length === 1 ? 'مقتنى معروض' : 'مقتنيات معروضة'}</small>
          </div>

          <label className="museum-search-box" aria-label="ابحث في متحف الاتحاد">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالموسم أو القميص أو الحقبة…"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="مسح البحث"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </label>
        </div>
      </header>

      {/* Horizontal Eras Timeline Filter */}
      <nav className="museum-eras-timeline" aria-label="الخط الزمني لعصور متحف الاتحاد">
        <div className="museum-eras-rail" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={selectedEra === 'all'}
            onClick={() => setSelectedEra('all')}
            className={`museum-era-btn ${selectedEra === 'all' ? 'is-active' : ''}`}
          >
            <span className="museum-era-title">الكل</span>
            <span className="museum-era-meta tabular-nums" dir="ltr">
              {eraCounts.all}
            </span>
          </button>

          {timelineEras.map((era) => {
            const count = eraCounts[era.id] || 0;
            const isSelected = selectedEra === era.id;
            return (
              <button
                key={era.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelectedEra(era.id)}
                className={`museum-era-btn ${isSelected ? 'is-active' : ''}`}
              >
                <span className="museum-era-title">{era.label}</span>
                <span
                  className="museum-era-meta tabular-nums"
                  dir={era.rangeLabel ? 'ltr' : 'rtl'}
                >
                  {era.rangeLabel
                    ? count > 0
                      ? `${era.rangeLabel} · ${count}`
                      : era.rangeLabel
                    : count > 0
                      ? `${count} مقتنى`
                      : 'حقبة مضافة'}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <div className="museum-view-toolbar">
        <p role="status">{filteredExhibits.length} مقتنى في هذه الجولة</p>
        <div role="group" aria-label="طريقة استكشاف المتحف">
          <button type="button" aria-pressed={viewMode === 'room'} onClick={() => setViewMode('room')}>غرفة المتحف</button>
          <button type="button" aria-pressed={viewMode === 'grid'} onClick={() => setViewMode('grid')}>كل المقتنيات</button>
        </div>
      </div>
      {viewMode === 'room' && filteredExhibits.length > 0 && <MuseumRoom key={selectedEra + ':' + searchQuery} exhibits={filteredExhibits} reducedMotion={reducedMotion} onOpen={openExhibitModal} />}
      {/* Display Stands Grid / Empty Notice */}
      {filteredExhibits.length === 0 ? (
        <div className="museum-empty-hall">
          <div className="museum-empty-emblem" aria-hidden="true">
            <Landmark size={30} />
          </div>
          <h3>
            {exhibits.length === 0
              ? 'قاعة المتحف جاهزة لاستقبال المقتنيات'
              : 'لا توجد معروضات مطابقة في هذه الحقبة'}
          </h3>
          <p>
            {exhibits.length === 0
              ? 'عد قريبًا لاكتشاف قطع جديدة من ذاكرة النادي، واستكشف بقية فصول الحكاية.'
              : 'جرّب اختيار «الكل» من الخط الزمني لعرض جميع القطع بما فيها القطع غير المصنفة بحقبة محددة.'}
          </p>
          {(selectedEra !== 'all' || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setSelectedEra('all');
                setSearchQuery('');
              }}
              className="museum-reset-btn"
            >
              عرض جميع المقتنيات
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="museum-pedestals-grid">
          {filteredExhibits.map((exhibit) => {
            const hasValidCover = Boolean(exhibit.coverUrl) && !brokenUrls[`card:${exhibit.id}`];
            const metaParts = [exhibit.eraLabel, exhibit.season, exhibit.categoryLabel].filter(Boolean);

            return (
              <article key={exhibit.id} className="museum-pedestal-cell">
                <button
                  type="button"
                  onClick={() => openExhibitModal(exhibit)}
                  className="museum-pedestal-card"
                >
                  {/* Spotlight Vitrine Showcase */}
                  <div className="museum-vitrine">
                    <div className="museum-vitrine-beam" aria-hidden="true" />
                    {hasValidCover ? (
                      <img
                        src={getOptimizedImage(exhibit.coverUrl, 720) || exhibit.coverUrl}
                        alt={exhibit.title}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="museum-vitrine-img"
                        onError={() =>
                          setBrokenUrls((prev) => ({
                            ...prev,
                            [`card:${exhibit.id}`]: true,
                          }))
                        }
                      />
                    ) : (
                      <div className="museum-vitrine-fallback">
                        <Shirt size={36} aria-hidden="true" />
                        <span>{exhibit.title}</span>
                      </div>
                    )}

                    {exhibit.photoCount > 1 && (
                      <span
                        className="museum-photo-count"
                        aria-label={`${exhibit.photoCount} صور`}
                      >
                        <Layers size={12} aria-hidden="true" />
                        <span className="tabular-nums" dir="ltr">
                          {exhibit.photoCount}
                        </span>
                      </span>
                    )}

                    <div className="museum-pedestal-ledge" aria-hidden="true" />
                  </div>

                  {/* Display Stand Caption */}
                  <div className="museum-stand-plaque">
                    {metaParts.length > 0 && (
                      <p className="museum-stand-meta">
                        {metaParts.map((part, idx) => (
                          <React.Fragment key={`${part}-${idx}`}>
                            {idx > 0 && <span aria-hidden="true"> · </span>}
                            <span>{part}</span>
                          </React.Fragment>
                        ))}
                      </p>
                    )}
                    <h3 className="museum-stand-title">{exhibit.title}</h3>
                    {exhibit.story && (
                      <p className="museum-stand-story">{exhibit.story}</p>
                    )}
                  </div>
                </button>
              </article>
            );
          })}
        </div>
      ) : null}

      {/* Exhibit View Modal with Spotlight Slider & Label Plaque */}
      {syncedActiveExhibit &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="museum-exhibit-title"
            className="museum-modal-backdrop heritage-dialog" dir="rtl" ref={dialogRef} tabIndex={-1}
            onClick={closeExhibitModal}
          >
            <div
              className="museum-modal-shell"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Top Bar */}
              <div className="museum-modal-topbar">
                <div className="museum-modal-topbar-meta">
                  <span className="museum-modal-kicker">{MUSEUM_CATEGORY_TITLE}</span>
                  {hasMultipleSlides && (
                    <span className="museum-modal-counter tabular-nums" dir="ltr">
                      {safeSlideIndex + 1} / {activeSlides.length}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={closeExhibitModal}
                  className="museum-modal-close"
                  aria-label="إغلاق المعروض"
                >
                  <X size={20} aria-hidden="true" />
                </button>
              </div>

              {/* Main Exhibition Grid: Spotlight Vitrine + Label Plaque */}
              <div className="museum-exhibit-layout">
                {/* Spotlight Media Stage & Slider */}
                <div className="museum-exhibit-stage-col">
                  <div
                    className={`museum-exhibit-stage-outer${hasMultipleSlides ? ' has-arrows' : ''}`}
                  >
                    {hasMultipleSlides && (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            stepSlide(-1);
                          }}
                          disabled={safeSlideIndex <= 0}
                          className="museum-stage-arrow is-prev"
                          aria-label="الصورة السابقة"
                        >
                          <ChevronRight size={22} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            stepSlide(1);
                          }}
                          disabled={safeSlideIndex >= activeSlides.length - 1}
                          className="museum-stage-arrow is-next"
                          aria-label="الصورة التالية"
                        >
                          <ChevronLeft size={22} aria-hidden="true" />
                        </button>
                      </>
                    )}

                    <div
                      className={`museum-exhibit-stage${hasMultipleSlides ? ' is-draggable' : ' is-single-slide'}`}
                      onTouchStart={(e) => {
                        if (!hasMultipleSlides || e.touches.length !== 1) return;
                        swipeStartRef.current = {
                          x: e.touches[0].clientX,
                          y: e.touches[0].clientY,
                          isTouch: true,
                          lockedHorizontal: false,
                        };
                      }}
                      onTouchMove={(e) => {
                        const start = swipeStartRef.current;
                        if (!hasMultipleSlides || !start || !start.isTouch || e.touches.length !== 1) return;
                        const dx = e.touches[0].clientX - start.x;
                        const dy = e.touches[0].clientY - start.y;
                        if (!start.lockedHorizontal) {
                          if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
                            start.lockedHorizontal = true;
                          } else if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
                            swipeStartRef.current = null;
                            setDragOffsetX(0);
                            return;
                          }
                        }
                        if (start.lockedHorizontal) {
                          setDragOffsetX(Math.max(-140, Math.min(140, dx)));
                        }
                      }}
                      onTouchEnd={(e) => {
                        const start = swipeStartRef.current;
                        swipeStartRef.current = null;
                        setDragOffsetX(0);
                        if (!hasMultipleSlides || !start || !start.isTouch || e.changedTouches.length === 0) return;
                        const dx = e.changedTouches[0].clientX - start.x;
                        const dy = e.changedTouches[0].clientY - start.y;
                        if (Math.abs(dx) > Math.abs(dy)) {
                          const delta = resolveRtlSliderDelta(dx, 36);
                          if (delta !== 0) stepSlide(delta);
                        }
                      }}
                      onTouchCancel={() => {
                        swipeStartRef.current = null;
                        setDragOffsetX(0);
                      }}
                      onMouseDown={(e) => {
                        if (!hasMultipleSlides || e.button !== 0) return;
                        swipeStartRef.current = {
                          x: e.clientX,
                          y: e.clientY,
                          isTouch: false,
                          lockedHorizontal: true,
                        };
                      }}
                      onMouseMove={(e) => {
                        const start = swipeStartRef.current;
                        if (!hasMultipleSlides || !start || start.isTouch) return;
                        setDragOffsetX(Math.max(-140, Math.min(140, e.clientX - start.x)));
                      }}
                      onMouseUp={(e) => {
                        const start = swipeStartRef.current;
                        swipeStartRef.current = null;
                        setDragOffsetX(0);
                        if (!hasMultipleSlides || !start || start.isTouch) return;
                        const delta = resolveRtlSliderDelta(e.clientX - start.x, 36);
                        if (delta !== 0) stepSlide(delta);
                      }}
                      onMouseLeave={() => {
                        if (swipeStartRef.current && !swipeStartRef.current.isTouch) {
                          swipeStartRef.current = null;
                          setDragOffsetX(0);
                        }
                      }}
                    >
                      <div className="museum-stage-spotlight" aria-hidden="true" />

                      <div
                        className="museum-stage-frame"
                        style={
                          dragOffsetX !== 0
                            ? { transform: `translate3d(${dragOffsetX}px, 0, 0)` }
                            : undefined
                        }
                      >
                        {activeSlideUrl && !brokenUrls[`slide:${syncedActiveExhibit.id}:${safeSlideIndex}`] ? (
                          <img
                            key={`${syncedActiveExhibit.id}::${safeSlideIndex}`}
                            src={getOptimizedImage(activeSlideUrl, 1400) || activeSlideUrl}
                            alt={`${syncedActiveExhibit.title}${hasMultipleSlides ? ` - صورة ${safeSlideIndex + 1}` : ''}`}
                            loading={safeSlideIndex === 0 ? 'eager' : 'lazy'}
                            decoding="async"
                            draggable={false}
                            referrerPolicy="no-referrer"
                            className="museum-stage-img"
                            onError={() =>
                              setBrokenUrls((prev) => ({
                                ...prev,
                                [`slide:${syncedActiveExhibit.id}:${safeSlideIndex}`]: true,
                              }))
                            }
                          />
                        ) : (
                          <div className="museum-vitrine-fallback">
                            <Shirt size={44} aria-hidden="true" />
                            <span>{syncedActiveExhibit.title}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {hasMultipleSlides && (
                    <div
                      className="museum-stage-dots"
                      role="tablist"
                      aria-label="صور المقتنى"
                    >
                      {activeSlides.map((_, idx) => {
                        const isActiveDot = safeSlideIndex === idx;
                        return (
                          <button
                            key={idx}
                            type="button"
                            role="tab"
                            aria-selected={isActiveDot}
                            aria-label={`صورة ${idx + 1}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSlideIndex(idx);
                            }}
                            className={`museum-stage-dot ${isActiveDot ? 'is-active' : ''}`}
                          />
                        );
                      })}
                    </div>
                  )}

                  {/* Lazy-loaded Thumbnail Strip */}
                  {hasMultipleSlides && (
                    <div ref={thumbStripRef} className="museum-stage-thumbs">
                      {activeSlides.map((thumbUrl, idx) => {
                        const isActiveThumb = idx === safeSlideIndex;
                        return (
                          <button
                            key={`${thumbUrl}-${idx}`}
                            type="button"
                            data-active-thumb={isActiveThumb ? 'true' : 'false'}
                            onClick={() => setSlideIndex(idx)}
                            aria-label={`${syncedActiveExhibit.title} - صورة ${idx + 1}`}
                            className={`museum-stage-thumb ${isActiveThumb ? 'is-active' : ''}`}
                          >
                            <img
                              src={getOptimizedImage(thumbUrl, 180) || thumbUrl}
                              alt=""
                              loading="lazy"
                              draggable={false}
                              referrerPolicy="no-referrer"
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {hasMultipleSlides && (
                    <div className="museum-label-mobile-nav">
                      <button
                        type="button"
                        onClick={() => stepSlide(-1)}
                        disabled={safeSlideIndex <= 0}
                      >
                        <ChevronRight size={17} aria-hidden="true" />
                        <span>الصورة السابقة</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => stepSlide(1)}
                        disabled={safeSlideIndex >= activeSlides.length - 1}
                      >
                        <span>الصورة التالية</span>
                        <ChevronLeft size={17} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Museum Label Plaque */}
                <aside className="museum-label-plaque" aria-label="بطاقة المقتنى">
                  <div className="museum-label-plaque-head">
                    <span className="museum-label-eyebrow">بطاقة المقتنى المتحفي</span>
                    <h2 id="museum-exhibit-title">{syncedActiveExhibit.title}</h2>
                  </div>

                  <dl className="museum-label-facts">
                    {syncedActiveExhibit.season && (
                      <div className="museum-label-fact-row">
                        <dt>الموسم / السنة</dt>
                        <dd className="tabular-nums">{syncedActiveExhibit.season}</dd>
                      </div>
                    )}
                    {syncedActiveExhibit.eraLabel && (
                      <div className="museum-label-fact-row">
                        <dt>الحقبة الزمنية</dt>
                        <dd>{syncedActiveExhibit.eraLabel}</dd>
                      </div>
                    )}
                    <div className="museum-label-fact-row">
                      <dt>التصنيف</dt>
                      <dd>{syncedActiveExhibit.categoryLabel}</dd>
                    </div>
                    {hasMultipleSlides && (
                      <div className="museum-label-fact-row">
                        <dt>اللوحات المصورة</dt>
                        <dd className="tabular-nums" dir="ltr">
                          {safeSlideIndex + 1} / {activeSlides.length}
                        </dd>
                      </div>
                    )}
                  </dl>

                  {syncedActiveExhibit.story && (
                    <div className="museum-label-story">
                      <h3>التوثيق والقصة</h3>
                      <p>{syncedActiveExhibit.story}</p>
                    </div>
                  )}
                </aside>
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
