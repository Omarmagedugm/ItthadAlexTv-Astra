import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Crown,
  ExternalLink,
  Film,
  History as HistoryIcon,
  Image as ImageIcon,
  Landmark,
  Layers,
  MapPin,
  Play,
  Rows3,
  Search,
  Shield,
  Shirt,
  Sparkles,
  Star,
  Trophy,
  User,
  X,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { getIdbItem, setIdbItem } from '../lib/idbCache';
import {
  useAppStore,
  type ClubPresident,
  type ClubPresidentTerm,
  type ClubStat,
  type ClubTitle,
  type StadiumItem,
} from '../store';
import { getOptimizedImage } from '../lib/cloudinary';
import { fetchVideoThumbnail } from '../lib/videoUtils';
import {
  buildHistoryTimelineEntries,
  buildMemoryArchiveEntries,
  buildScrubberAnchors,
  computeHistoryStatsSummary,
  dedupeClubTitles,
  DEFAULT_HISTORY_SECTION_LABELS,
  HISTORY_ERAS,
  type EraId,
  filterHistoryEntries,
  pickOldestVisualCandidateUrls,
  resolveHistorySectionLabels,
  resolveHistoryVideoPlayback,
  type HistoryArchiveCategoryFilter,
  type HistoryMediaFilter,
  type HistorySectionLabels,
  type HistoryTimelineEntry,
} from '../lib/historyTimeline';
import { ITTIHAD_JERSEYS_CATEGORY_TITLE, resolveRtlSliderDelta } from '../lib/mediaGallery';
import MuseumHall from '../components/history/MuseumHall';
import { useDialogFocus } from '../hooks/useDialogFocus';
import './History.css';
import { MUSEUM_CATEGORY_TITLE, buildMuseumExhibits } from '../lib/museumExhibits';

type PrimarySectionTab = 'timeline' | 'museum' | 'archive' | 'titles' | 'presidents' | 'stadiums';
type TimelineLayoutMode = 'zigzag' | 'horizontal';

interface LightboxItem {
  uid: string;
  title: string;
  description: string;
  displayYear: string;
  badgeLabel: string;
  kind: 'milestone' | 'photo' | 'video' | 'stadium' | 'president';
  imageUrl: string;
  images?: string[];
  terms?: ClubPresidentTerm[];
  mediaUrl: string;
  videoUrl: string;
  mediaSource?: string;
}

function resolveStatIcon(iconName?: string) {
  switch (iconName) {
    case 'trophy':
      return <Trophy aria-hidden="true" size={20} />;
    case 'star':
      return <Star aria-hidden="true" size={20} />;
    case 'calendar':
      return <Calendar aria-hidden="true" size={20} />;
    case 'award':
      return <Award aria-hidden="true" size={20} />;
    default:
      return <Shield aria-hidden="true" size={20} />;
  }
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return reduced;
}

function AnimatedCounter({
  value,
  reducedMotion,
}: {
  value: number;
  reducedMotion: boolean;
}) {
  const [displayValue, setDisplayValue] = useState(reducedMotion ? value : 0);
  const elRef = useRef<HTMLSpanElement | null>(null);
  const hasAnimatedRef = useRef(false);

  useEffect(() => {
    if (reducedMotion || value <= 0) {
      setDisplayValue(value);
      return;
    }

    const startAnimation = () => {
      if (hasAnimatedRef.current) {
        setDisplayValue(value);
        return;
      }
      hasAnimatedRef.current = true;
      let rafId = 0;
      const durationMs = 950;
      const startTs = performance.now();

      const step = (now: number) => {
        const elapsed = now - startTs;
        const progress = Math.min(elapsed / durationMs, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplayValue(Math.round(eased * value));
        if (progress < 1) {
          rafId = window.requestAnimationFrame(step);
        }
      };

      rafId = window.requestAnimationFrame(step);
      return () => window.cancelAnimationFrame(rafId);
    };

    const node = elRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      return startAnimation();
    }

    let cleanupRaf: (() => void) | undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          cleanupRaf = startAnimation();
          observer.disconnect();
        }
      },
      { threshold: 0.15 }
    );
    observer.observe(node);

    return () => {
      observer.disconnect();
      cleanupRaf?.();
    };
  }, [value, reducedMotion]);

  return (
    <span ref={elRef} dir="ltr" className="history-counter-num">
      {displayValue.toLocaleString('en-US')}
    </span>
  );
}

function TimelineRevealCard({
  index,
  children,
  className = '',
  reducedMotion,
}: {
  index: number;
  children: React.ReactNode;
  className?: string;
  reducedMotion: boolean;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  // First 2 items paint immediately to protect LCP; deeper items reveal on scroll
  const [visible, setVisible] = useState(reducedMotion || index < 2);

  useEffect(() => {
    if (visible || reducedMotion) {
      setVisible(true);
      return;
    }
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.04, rootMargin: '220px 0px 220px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible, reducedMotion]);

  return (
    <div
      ref={ref}
      className={`history-reveal ${visible ? 'is-visible' : ''} ${className}`}
    >
      {children}
    </div>
  );
}

function entryToLightboxItem(entry: HistoryTimelineEntry): LightboxItem {
  const images =
    Array.isArray(entry.images) && entry.images.length > 0
      ? entry.images
      : entry.imageUrl
        ? [entry.imageUrl]
        : [];
  return {
    uid: entry.uid,
    title: entry.title,
    description: entry.description,
    displayYear: entry.displayYear,
    badgeLabel: entry.archiveCategoryLabel || entry.eraLabel,
    kind: entry.kind,
    imageUrl: images[0] || entry.imageUrl,
    images,
    mediaUrl: images[0] || entry.mediaUrl,
    videoUrl: entry.videoUrl,
    mediaSource: entry.mediaSource,
  };
}

function parsePresidentBioTerms(
  bio: string,
  fallbackPeriod: string
): ClubPresidentTerm[] {
  const cleanBio = String(bio || '').trim();
  if (!cleanBio) {
    return fallbackPeriod ? [{ period: fallbackPeriod, titles: '', notes: '' }] : [];
  }
  const hasExplicitTerms = /الفترة\s+\S+\s*:|[—\-–]?\s*البطولات\s*:/.test(cleanBio);
  if (!hasExplicitTerms) {
    return fallbackPeriod ? [{ period: fallbackPeriod, titles: '', notes: '' }] : [];
  }
  const chunks = cleanBio
    .split(/(?=الفترة\s+[^\n:—\-]+\s*:)/)
    .map((c) => c.trim())
    .filter(Boolean);
  return chunks.map((chunk) => {
    const [headPart, ...restParts] = chunk.split(/\s*[—\-–]+\s*البطولات\s*:\s*|\s*البطولات\s*:\s*/);
    const titlesRaw = restParts.join('؛ ').replace(/\.\s*$/, '').trim();
    const headClean = String(headPart || '').trim();
    if (titlesRaw) {
      return {
        period: headClean || fallbackPeriod,
        titles: titlesRaw,
        notes: '',
      };
    }
    return {
      period: fallbackPeriod,
      titles: '',
      notes: headClean,
    };
  });
}

function presidentToLightboxItem(
  president: ClubPresident,
  sectionTitle: string
): LightboxItem {
  const allImages = Array.from(
    new Set(
      [president.imageUrl, ...(president.images || [])]
        .map((u) => String(u || '').trim())
        .filter(Boolean)
    )
  );
  const primaryImage = allImages[0] || '';
  const bioText = String(president.bio || '').trim();
  const bioParsedIntoTermTitles =
    /الفترة\s+\S+\s*:|[—\-–]?\s*البطولات\s*:/.test(bioText) &&
    Array.isArray(president.terms) &&
    president.terms.some((t) => Boolean(t.titles?.trim()));
  return {
    uid: `president:${president.id}`,
    title: president.name,
    description: bioParsedIntoTermTitles ? '' : bioText,
    displayYear: president.period || 'رئيس نادي الاتحاد السكندري',
    badgeLabel: sectionTitle,
    kind: 'president',
    imageUrl: primaryImage,
    images: allImages,
    terms: president.terms,
    mediaUrl: primaryImage,
    videoUrl: '',
  };
}

function stadiumToLightboxItem(stadium: StadiumItem): LightboxItem {
  return {
    uid: `stadium:${stadium.id}`,
    title: stadium.name,
    description: stadium.desc || '',
    displayYear: stadium.type || 'ملعب تاريخي',
    badgeLabel: 'الملاعب التاريخية',
    kind: 'stadium',
    imageUrl: stadium.imageUrl || '',
    mediaUrl: stadium.imageUrl || '',
    videoUrl: '',
  };
}

function sortByOrder<T extends { order?: number }>(
  list: T[],
  fallback?: (a: T, b: T) => number
): T[] {
  return [...list].sort((a, b) => {
    const hasA = typeof a.order === 'number';
    const hasB = typeof b.order === 'number';
    if (hasA && hasB && a.order !== b.order) return (a.order ?? 0) - (b.order ?? 0);
    if (hasA && !hasB) return -1;
    if (!hasA && hasB) return 1;
    return fallback ? fallback(a, b) : 0;
  });
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

export default function History() {
  const {
    clubStats,
    clubTitles,
    historyEvents,
    clubPresidents,
    setClubPresidents,
    stadiums,
    media,
    mediaPlaylists,
  } = useAppStore();

  const [searchParams, setSearchParams] = useSearchParams();
  const reducedMotion = usePrefersReducedMotion();

  const initialTabParam = searchParams.get('tab');
  const resolvedInitialTab: PrimarySectionTab =
    initialTabParam === 'museum' ||
    initialTabParam === 'archive' ||
    initialTabParam === 'titles' ||
    initialTabParam === 'presidents' ||
    initialTabParam === 'stadiums'
      ? initialTabParam
      : 'timeline';

  const [activeTab, setActiveTab] = useState<PrimarySectionTab>(resolvedInitialTab);
  const [eraFilter, setEraFilter] = useState<EraId | 'all'>('all');
  const sectionNavRef = useRef<HTMLDivElement>(null);
  const [mediaFilter, setMediaFilter] = useState<HistoryMediaFilter>('all');
  const [archiveMediaFilter, setArchiveMediaFilter] = useState<HistoryMediaFilter>('all');
  const [archiveCategoryFilter, setArchiveCategoryFilter] = useState<HistoryArchiveCategoryFilter>(() =>
    searchParams.get('category') === 'jerseys' ? 'jerseys' : 'all'
  );
  const [archiveSearchQuery, setArchiveSearchQuery] = useState('');
  const [presidentSearchQuery, setPresidentSearchQuery] = useState('');
  const [trophyFilter, setTrophyFilter] = useState<'all' | 'football' | 'basketball'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [layoutMode, setLayoutMode] = useState<TimelineLayoutMode>('zigzag');
  const [activeAnchorUid, setActiveAnchorUid] = useState<string>('');
  const [sectionLabels, setSectionLabels] = useState<HistorySectionLabels>(
    DEFAULT_HISTORY_SECTION_LABELS
  );
  const [heroImgIdx, setHeroImgIdx] = useState(0);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [refreshedThumbs, setRefreshedThumbs] = useState<Record<string, string>>({});
  const refreshAttemptedRef = useRef<Set<string>>(new Set());
  const [lightboxState, setLightboxState] = useState<{
    items: LightboxItem[];
    index: number;
  } | null>(null);
  const [lightboxSlideIndex, setLightboxSlideIndex] = useState(0);
  const [lightboxSlideDragX, setLightboxSlideDragX] = useState(0);

  useEffect(() => {
    setLightboxSlideIndex(0);
    setLightboxSlideDragX(0);
    const activeItem = lightboxState ? lightboxState.items[lightboxState.index] : null;
    const totalSlides = activeItem?.images?.length || 0;
    // Keep manual-only slide control for multi-photo gallery albums (e.g. jerseys)
    if (reducedMotion || activeItem?.kind !== 'president' || totalSlides <= 1) return;
    const timer = window.setInterval(() => {
      setLightboxSlideIndex((prev) => (prev + 1) % totalSlides);
    }, 3500);
    return () => window.clearInterval(timer);
  }, [lightboxState, reducedMotion]);
  const [lightboxVideoFallback, setLightboxVideoFallback] = useState(false);

  const timelineSectionRef = useRef<HTMLDivElement | null>(null);
  const scrubberScrollRef = useRef<HTMLDivElement | null>(null);
  const horizontalTrackRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (
      paramTab === 'timeline' ||
      paramTab === 'museum' ||
      paramTab === 'archive' ||
      paramTab === 'titles' ||
      paramTab === 'presidents' ||
      paramTab === 'stadiums'
    ) {
      setActiveTab(paramTab);
    } else {
      setActiveTab('timeline');
    }
    const categoryParam = searchParams.get('category');
    if (categoryParam === 'jerseys') {
      setArchiveCategoryFilter('jerseys');
    } else if (categoryParam === 'history') {
      setArchiveCategoryFilter('history');
    } else {
      setArchiveCategoryFilter('all');
    }
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    void getIdbItem<ClubPresident[]>('clubPresidents').then((cached) => {
      if (active && Array.isArray(cached) && cached.length > 0) {
        setClubPresidents(cached);
      }
    });
    const unsub = onSnapshot(
      doc(db, 'settings', 'club_presidents'),
      (snap) => {
        if (!active) return;
        const fromCache = snap.metadata.fromCache;
        if (snap.exists()) {
          const data = snap.data() as { items?: ClubPresident[] };
          const items = Array.isArray(data?.items) ? data.items : [];
          setClubPresidents(items);
          void setIdbItem('clubPresidents', items);
        } else if (!fromCache) {
          setClubPresidents([]);
          void setIdbItem('clubPresidents', []);
        }
      },
      () => {}
    );
    return () => {
      active = false;
      unsub();
    };
  }, [setClubPresidents]);

  useEffect(() => {
    let active = true;
    void getIdbItem<Partial<HistorySectionLabels>>('historySectionLabels').then((cached) => {
      if (active && cached) {
        setSectionLabels(resolveHistorySectionLabels(cached));
      }
    });
    const unsub = onSnapshot(
      doc(db, 'settings', 'history_sections'),
      (snap) => {
        if (!active) return;
        if (snap.exists()) {
          const resolved = resolveHistorySectionLabels(snap.data() as Partial<HistorySectionLabels>);
          setSectionLabels(resolved);
          void setIdbItem('historySectionLabels', resolved);
        }
      },
      () => {}
    );
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const handleTabSwitch = (nextTab: PrimarySectionTab) => {
    setActiveTab(nextTab);
    if (nextTab === 'timeline') {
      setSearchParams({});
    } else {
      setSearchParams({ tab: nextTab });
    }
    window.requestAnimationFrame(() => {
      sectionNavRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    });
  };

  // Deduplicated visible records from existing Firestore collections (zero loss, zero duplicates)
  const visibleStats = useMemo<ClubStat[]>(
    () => sortByOrder(dedupeById((clubStats || []).filter((s) => !s.hidden))),
    [clubStats]
  );

  const visibleTitles = useMemo<ClubTitle[]>(
    () => sortByOrder(dedupeClubTitles(clubTitles || []), (a, b) => b.count - a.count),
    [clubTitles]
  );

  const footballTitles = useMemo(() => {
    const items = visibleTitles.filter((t) => t.category === 'football');
    const detailed = items.filter(
      (t) => !/^بطول(?:ة|ه|ات)\s*(?:كرة\s*)?(?:ال)?قدم$/.test(String(t.name || '').trim())
    );
    return detailed.length > 0 ? detailed : items;
  }, [visibleTitles]);

  const basketballTitles = useMemo(() => {
    const items = visibleTitles.filter((t) => t.category === 'basketball');
    const detailed = items.filter(
      (t) => !/^بطول(?:ة|ه|ات)\s*(?:كرة\s*)?(?:ال)?سلة$/.test(String(t.name || '').trim())
    );
    return detailed.length > 0 ? detailed : items;
  }, [visibleTitles]);

  const visibleStadiums = useMemo<StadiumItem[]>(
    () => sortByOrder(dedupeById((stadiums || []).filter((s) => !s.hidden))),
    [stadiums]
  );

  // Chronological timeline strictly for "التأسيس والبدايات" (from `club_timeline`)
  const allTimelineEntries = useMemo(
    () => buildHistoryTimelineEntries(historyEvents || []),
    [historyEvents]
  );

  // Separate standalone section for "أرشيف الذاكرة والنجوم" & "تيشيرتات الاتحاد"
  const allArchiveEntries = useMemo(
    () => buildMemoryArchiveEntries(media || [], mediaPlaylists || []),
    [media, mediaPlaylists]
  );

  // Interactive Museum Exhibits ("متحف الاتحاد")
  const museumExhibits = useMemo(
    () => buildMuseumExhibits(media || [], mediaPlaylists || []),
    [media, mediaPlaylists]
  );

  const archiveCategoryCounts = useMemo(() => {
    let historyCount = 0;
    let jerseysCount = 0;
    for (const entry of allArchiveEntries) {
      if (entry.archiveCategory === 'jerseys') jerseysCount += 1;
      else historyCount += 1;
    }
    return {
      all: allArchiveEntries.length,
      history: historyCount,
      jerseys: jerseysCount,
    };
  }, [allArchiveEntries]);

  const handleArchiveCategorySwitch = (nextCategory: HistoryArchiveCategoryFilter) => {
    setArchiveCategoryFilter(nextCategory);
    if (nextCategory === 'jerseys') {
      setArchiveMediaFilter('all');
      setSearchParams({ tab: 'archive', category: 'jerseys' }, { replace: true });
    } else if (nextCategory === 'history') {
      setSearchParams({ tab: 'archive', category: 'history' }, { replace: true });
    } else {
      setSearchParams({ tab: 'archive' }, { replace: true });
    }
  };

  const filteredArchiveEntries = useMemo(
    () =>
      filterHistoryEntries(allArchiveEntries, {
        mediaFilter: archiveMediaFilter,
        eraFilter: 'all',
        searchQuery: archiveSearchQuery,
        archiveCategoryFilter,
      }),
    [allArchiveEntries, archiveMediaFilter, archiveSearchQuery, archiveCategoryFilter]
  );

  // Club Presidents strictly from Firestore (`settings/club_presidents`),
  // merging multiple terms for the same president into a single unified profile.
  const visiblePresidents = useMemo<ClubPresident[]>(() => {
    const raw = sortByOrder(dedupeById((clubPresidents || []).filter((p) => !p.hidden)));
    const byName = new Map<string, ClubPresident>();
    for (const p of raw) {
      const key = String(p.name || '').trim().toLowerCase();
      if (!key) continue;
      const pImages = Array.from(
        new Set([p.imageUrl, ...(p.images || [])].map((u) => String(u || '').trim()).filter(Boolean))
      );
      const pTerms: ClubPresidentTerm[] =
        Array.isArray(p.terms) && p.terms.length > 0
          ? p.terms
          : parsePresidentBioTerms(p.bio || '', p.period || '');
      const existing = byName.get(key);
      if (!existing) {
        byName.set(key, {
          ...p,
          imageUrl: pImages[0] || '',
          images: pImages,
          terms: pTerms,
        });
      } else {
        const mergedImages = Array.from(
          new Set([...(existing.images || []), ...pImages].filter(Boolean))
        );
        const mergedTerms = [...(existing.terms || []), ...pTerms];
        const mergedPeriods = Array.from(
          new Set(
            [existing.period, p.period, ...mergedTerms.map((t) => t.period)]
              .map((s) => String(s || '').trim())
              .filter(Boolean)
          )
        );
        const mergedBios = Array.from(
          new Set([existing.bio, p.bio].map((s) => String(s || '').trim()).filter(Boolean))
        );
        byName.set(key, {
          ...existing,
          period: mergedPeriods.join(' • '),
          bio: mergedBios.join('\n\n'),
          imageUrl: mergedImages[0] || '',
          images: mergedImages,
          terms: mergedTerms,
        });
      }
    }
    return Array.from(byName.values());
  }, [clubPresidents]);

  const filteredPresidents = useMemo(() => {
    const q = presidentSearchQuery.trim().toLowerCase();
    if (!q) return visiblePresidents;
    return visiblePresidents.filter((p) =>
      `${p.name} ${p.period} ${p.bio}`.toLowerCase().includes(q)
    );
  }, [visiblePresidents, presidentSearchQuery]);

  const statsSummary = useMemo(
    () => computeHistoryStatsSummary(allTimelineEntries),
    [allTimelineEntries]
  );

  const filteredEntries = useMemo(
    () =>
      filterHistoryEntries(allTimelineEntries, {
        mediaFilter,
        eraFilter,
        searchQuery,
      }),
    [allTimelineEntries, mediaFilter, eraFilter, searchQuery]
  );

  const scrubberAnchors = useMemo(
    () => buildScrubberAnchors(filteredEntries),
    [filteredEntries]
  );

  const handleEntryThumbError = useCallback((entry: HistoryTimelineEntry) => {
    setBrokenImages((prev) => ({ ...prev, [entry.uid]: true }));
    if (
      entry.hasVideo &&
      entry.videoUrl &&
      !refreshAttemptedRef.current.has(entry.uid)
    ) {
      refreshAttemptedRef.current.add(entry.uid);
      void fetchVideoThumbnail(entry.videoUrl).then((res) => {
        if (res?.thumbnailUrl) {
          setRefreshedThumbs((prev) => ({ ...prev, [entry.uid]: res.thumbnailUrl }));
          setBrokenImages((prev) => {
            const copy = { ...prev };
            delete copy[entry.uid];
            return copy;
          });
        }
      });
    }
  }, []);

  const autoHeroCandidateUrls = useMemo(
    () =>
      pickOldestVisualCandidateUrls(
        allTimelineEntries,
        visibleStadiums,
        allArchiveEntries,
        mediaPlaylists || []
      ),
    [allTimelineEntries, visibleStadiums, allArchiveEntries, mediaPlaylists]
  );
  const heroCandidateUrls = useMemo(() => {
    const customHero = String(sectionLabels.heroImageUrl || '').trim();
    if (!customHero) return autoHeroCandidateUrls;
    return [customHero, ...autoHeroCandidateUrls.filter((u) => u !== customHero)];
  }, [sectionLabels.heroImageUrl, autoHeroCandidateUrls]);
  const heroImageUrl = heroCandidateUrls[heroImgIdx] || '';

  useEffect(() => {
    setHeroImgIdx(0);
  }, [heroCandidateUrls.length]);

  // Keep active scrubber anchor synchronized with visible timeline cards while scrolling
  useEffect(() => {
    if (activeTab !== 'timeline' || layoutMode !== 'zigzag' || scrubberAnchors.length === 0) {
      return;
    }

    const targets = scrubberAnchors
      .map((anchor) => document.getElementById(`history-card-${anchor.targetUid}`))
      .filter((el): el is HTMLElement => Boolean(el));

    if (targets.length === 0 || typeof IntersectionObserver === 'undefined') {
      setActiveAnchorUid(scrubberAnchors[0]?.targetUid || '');
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          const uid = visible[0].target.getAttribute('data-history-uid') || '';
          if (uid) setActiveAnchorUid(uid);
        }
      },
      { rootMargin: '-22% 0px -62% 0px', threshold: 0.05 }
    );

    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [activeTab, layoutMode, scrubberAnchors]);

  // Center active pill inside sticky horizontal scrubber without scrolling main window
  useEffect(() => {
    if (!activeAnchorUid || !scrubberScrollRef.current) return;
    const activeBtn = scrubberScrollRef.current.querySelector<HTMLButtonElement>(
      `[data-scrubber-uid="${CSS.escape(activeAnchorUid)}"]`
    );
    if (!activeBtn) return;
    const container = scrubberScrollRef.current;
    const targetLeft =
      activeBtn.offsetLeft - container.clientWidth / 2 + activeBtn.clientWidth / 2;
    container.scrollTo({
      left: targetLeft,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  }, [activeAnchorUid, reducedMotion]);

  const scrollToTimelineCard = (uid: string) => {
    setActiveAnchorUid(uid);
    const el = document.getElementById(`history-card-${uid}`);
    if (!el) return;
    el.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: layoutMode === 'horizontal' ? 'nearest' : 'center',
      inline: 'center',
    });
  };

  const scrollHeroToTimeline = () => {
    if (activeTab !== 'timeline') {
      handleTabSwitch('timeline');
      window.setTimeout(() => {
        timelineSectionRef.current?.scrollIntoView({
          behavior: reducedMotion ? 'auto' : 'smooth',
          block: 'start',
        });
      }, 60);
      return;
    }
    timelineSectionRef.current?.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  const openEntryLightbox = useCallback(
    (entryUid: string) => {
      const idx = filteredEntries.findIndex((e) => e.uid === entryUid);
      if (idx === -1) return;
      setLightboxVideoFallback(false);
      setLightboxState({
        items: filteredEntries.map(entryToLightboxItem),
        index: idx,
      });
    },
    [filteredEntries]
  );

  const openArchiveLightbox = useCallback(
    (entryUid: string) => {
      const idx = filteredArchiveEntries.findIndex((e) => e.uid === entryUid);
      if (idx === -1) return;
      setLightboxVideoFallback(false);
      setLightboxState({
        items: filteredArchiveEntries.map(entryToLightboxItem),
        index: idx,
      });
    },
    [filteredArchiveEntries]
  );

  const openPresidentLightbox = useCallback(
    (presidentId: string) => {
      const idx = filteredPresidents.findIndex((p) => p.id === presidentId);
      if (idx === -1) return;
      setLightboxVideoFallback(false);
      setLightboxState({
        items: filteredPresidents.map((p) =>
          presidentToLightboxItem(p, sectionLabels.presidentsTabTitle)
        ),
        index: idx,
      });
    },
    [filteredPresidents, sectionLabels.presidentsTabTitle]
  );

  const openStadiumLightbox = useCallback(
    (stadiumId: string) => {
      const idx = visibleStadiums.findIndex((s) => s.id === stadiumId);
      if (idx === -1) return;
      setLightboxVideoFallback(false);
      setLightboxState({
        items: visibleStadiums.map(stadiumToLightboxItem),
        index: idx,
      });
    },
    [visibleStadiums]
  );

  const closeLightbox = useCallback(() => {
    setLightboxState(null);
    setLightboxSlideDragX(0);
    setLightboxVideoFallback(false);
  }, []);

  const stepLightbox = useCallback((delta: number) => {
    setLightboxVideoFallback(false);
    setLightboxSlideDragX(0);
    setLightboxState((prev) => {
      if (!prev || prev.items.length === 0) return prev;
      const nextIdx = prev.index + delta;
      if (nextIdx < 0 || nextIdx >= prev.items.length) return prev;
      return { ...prev, index: nextIdx };
    });
  }, []);

  const currentLightboxItem = lightboxState
    ? lightboxState.items[lightboxState.index] || null
    : null;
  const dialogRef = useDialogFocus(Boolean(currentLightboxItem));

  const currentLightboxSlides = useMemo(
    () => (Array.isArray(currentLightboxItem?.images) ? currentLightboxItem.images.filter(Boolean) : []),
    [currentLightboxItem]
  );

  const isMultiPhotoAlbum = Boolean(
    currentLightboxItem &&
      currentLightboxItem.kind === 'photo' &&
      currentLightboxSlides.length > 1
  );

  const stepLightboxOrSlide = useCallback(
    (delta: number) => {
      if (isMultiPhotoAlbum) {
        setLightboxSlideDragX(0);
        setLightboxSlideIndex((prev) => {
          const next = prev + delta;
          if (next < 0 || next >= currentLightboxSlides.length) return prev;
          return next;
        });
        return;
      }
      stepLightbox(delta);
    },
    [isMultiPhotoAlbum, currentLightboxSlides.length, stepLightbox]
  );

  // Lightbox keyboard shortcuts & body scroll lock
  useEffect(() => {
    if (!lightboxState) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeLightbox();
      } else if (e.key === 'ArrowRight') {
        // In RTL reading flow, right arrow goes back to previous slide/item
        e.preventDefault();
        stepLightboxOrSlide(-1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepLightboxOrSlide(1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [lightboxState, closeLightbox, stepLightboxOrSlide]);

  const currentVideoPlayback = useMemo(() => {
    if (!currentLightboxItem || !currentLightboxItem.videoUrl) {
      return null;
    }
    return resolveHistoryVideoPlayback(
      currentLightboxItem.videoUrl,
      currentLightboxItem.mediaSource as any
    );
  }, [currentLightboxItem]);

  const scrollHorizontalTrack = (dir: 'prev' | 'next') => {
    const el = horizontalTrackRef.current;
    if (!el) return;
    const distance = Math.min(el.clientWidth * 0.72, 420);
    // RTL containers scroll negative along X when moving forward (left)
    el.scrollBy({
      left: dir === 'next' ? -distance : distance,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  };

  const resetFilters = () => {
    setMediaFilter('all');
    setEraFilter('all');
    setSearchQuery('');
  };

  const sections = [
    { id: 'timeline', title: sectionLabels.timelineTabTitle, short: 'الحكاية', Icon: HistoryIcon, count: allTimelineEntries.length },
    { id: 'museum', title: MUSEUM_CATEGORY_TITLE, short: 'المتحف', Icon: Landmark, count: museumExhibits.length },
    { id: 'archive', title: sectionLabels.archiveTabTitle, short: 'الأرشيف', Icon: ImageIcon, count: allArchiveEntries.length },
    { id: 'titles', title: sectionLabels.titlesTabTitle, short: 'البطولات', Icon: Trophy, count: visibleTitles.length },
    { id: 'presidents', title: sectionLabels.presidentsTabTitle, short: 'الرؤساء', Icon: Crown, count: visiblePresidents.length },
    { id: 'stadiums', title: sectionLabels.stadiumsTabTitle, short: 'الملاعب', Icon: MapPin, count: visibleStadiums.length },
  ] as const;
  const sectionIndex = sections.findIndex((section) => section.id === activeTab);
  const nextSection = sections[(sectionIndex + 1) % sections.length];

  useEffect(() => {
    const nav = sectionNavRef.current;
    const selected = nav?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!nav || !selected) return;
    const rail = nav.getBoundingClientRect();
    const item = selected.getBoundingClientRect();
    nav.scrollBy({ left: item.left - rail.left - (rail.width - item.width) / 2, behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [activeTab, reducedMotion]);

  return (
    <div dir="rtl" className="history-page-modern history-redesign history-experience">
      {/* 1. Hero Section: تاريخ سيد البلد */}
      <section className="history-hero-v2" aria-labelledby="history-hero-heading">
        <div className="history-hero-grid">
          <div className="history-hero-copy-v2">
            <span className="history-eyebrow-v2">
              <Sparkles size={14} aria-hidden="true" />
              منذ {statsSummary.oldestYear ?? 1906} • ذاكرة زعيم الثغر
            </span>
            <h2 id="history-hero-heading">{sectionLabels.heroTitle}</h2>
            <p>
              نادٍ، مدينة، وأجيال من الحكايات. اكتشف البدايات، اقترب من المقتنيات، واستعد لحظات صنعت ذاكرة سيد البلد.
            </p>

            <div className="history-hero-actions">
              <button
                type="button"
                onClick={scrollHeroToTimeline}
                className="history-hero-primary-btn"
              >
                <HistoryIcon size={17} aria-hidden="true" />
                <span>ابدأ الرحلة</span>
              </button>
              <button
                type="button"
                onClick={() => handleTabSwitch('museum')}
                className="history-hero-museum-btn"
              >
                <Landmark size={16} aria-hidden="true" />
                <span>{MUSEUM_CATEGORY_TITLE}</span>
              </button>
              <button
                type="button"
                onClick={() => handleTabSwitch('titles')}
                className="history-hero-secondary-btn"
              >
                <Trophy size={16} aria-hidden="true" />
                <span>{sectionLabels.titlesTabTitle}</span>
              </button>
            </div>
          </div>

          <div className="history-hero-visual">
            {heroImageUrl ? (
              <div className="history-hero-frame">
                <img
                  src={getOptimizedImage(heroImageUrl, 900)}
                  alt="صورة تاريخية من أرشيف نادي الاتحاد السكندري"
                  className="history-hero-img"
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => {
                    setHeroImgIdx((idx) => idx + 1);
                  }}
                />
                <div className="history-hero-frame-badge">
                  <span>{statsSummary.oldestYear ?? 1906}</span>
                  <small>الإسكندرية</small>
                </div>
              </div>
            ) : (
              <div className="history-hero-mark" aria-hidden="true">
                <span dir="ltr">{statsSummary.oldestYear ?? 1906}</span>
                <small>تأسيس نادي الاتحاد السكندري</small>
                <div>
                  <span />
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Preserve club_stats collection cards when available */}
      {visibleStats.length > 0 && (
        <section className="history-club-stats-row" aria-label="أرقام النادي">
          {visibleStats.map((stat) => (
            <div key={stat.id} className="history-club-stat-chip">
              <span className="history-club-stat-icon">{resolveStatIcon(stat.icon)}</span>
              <div>
                <strong>
                  <AnimatedCounter value={Number(stat.value) || 0} reducedMotion={reducedMotion} />
                </strong>
                <small>{stat.label}</small>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="heritage-explore-heading">
        <div><span>فصول الحكاية</span><h2>كل زاوية فيها ذكرى</h2></div><small>اختر فصلًا واستكشفه</small>
      </div>
      <div ref={sectionNavRef} className="heritage-section-nav" role="tablist" aria-label="أقسام تاريخ النادي"
        onKeyDown={(event) => {
          const direction = event.key === 'ArrowLeft' ? 1 : event.key === 'ArrowRight' ? -1 : 0;
          if (!direction && event.key !== 'Home' && event.key !== 'End') return;
          event.preventDefault();
          const index = event.key === 'Home' ? 0 : event.key === 'End' ? sections.length - 1 : (sectionIndex + direction + sections.length) % sections.length;
          handleTabSwitch(sections[index].id);
          document.getElementById('heritage-tab-' + sections[index].id)?.focus({ preventScroll: true });
        }}>
        {sections.map(({ id, title, short, Icon, count }) => (
          <button key={id} id={'heritage-tab-' + id} type="button" role="tab" aria-selected={activeTab === id} aria-controls="heritage-panel" aria-label={title}
            tabIndex={activeTab === id ? 0 : -1} onClick={() => handleTabSwitch(id)} className={activeTab === id ? 'is-active' : ''}>
            <Icon size={19} aria-hidden="true" /><span>{short}</span><small>{count}</small>
          </button>
        ))}
      </div>
      <div id="heritage-panel" role="tabpanel" aria-labelledby={'heritage-tab-' + activeTab} tabIndex={0}>

      {/* 3B. متحف الاتحاد (Al Ittihad Interactive Club Museum) */}
      {activeTab === 'museum' && (
        <MuseumHall exhibits={museumExhibits} reducedMotion={reducedMotion} />
      )}

      {/* 4. Interactive Timeline Panel */}
      {activeTab === 'timeline' && (
        <section ref={timelineSectionRef} className="history-panel history-timeline-panel" aria-label="الخط الزمني لتاريخ نادي الاتحاد السكندري">
          <div className="heritage-timeline-heading">
            <div><span className="history-section-kicker">من البدايات إلى اليوم</span><h2>رحلة عبر الزمن</h2><p>اختر حقبة، أو افتح محطة لتقرأ حكايتها.</p></div>
            <span className="heritage-result-count" role="status">{filteredEntries.length} محطة</span>
          </div>
          <div className="heritage-era-rail" role="group" aria-label="اختر حقبة تاريخية">
            <button type="button" aria-pressed={eraFilter === 'all'} className={eraFilter === 'all' ? 'is-active' : ''} onClick={() => setEraFilter('all')}>
              <HistoryIcon size={20} aria-hidden="true" /><strong>كل العصور</strong><small>الحكاية كاملة</small>
            </button>
            {HISTORY_ERAS.filter((era) => era.id !== 'archive' || allTimelineEntries.some((entry) => entry.eraId === 'archive')).map((era) => (
              <button type="button" key={era.id} aria-pressed={eraFilter === era.id} className={eraFilter === era.id ? 'is-active' : ''} onClick={() => setEraFilter(era.id)}>
                <small dir="auto">{era.rangeLabel}</small><strong>{era.label}</strong><span>{allTimelineEntries.filter((entry) => entry.eraId === era.id).length} محطة</span>
              </button>
            ))}
          </div>
          {/* Top Controls */}
          <div className="history-controls-bar">
            <div className="history-controls-top">
              <label className="history-search">
                <Search size={18} aria-hidden="true" />
                <input type="search" aria-label="ابحث في الخط الزمني" placeholder="ابحث عن حدث أو سنة…" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} />
                {searchQuery && <button type="button" aria-label="مسح بحث الخط الزمني" onClick={() => setSearchQuery('')}><X size={16} /></button>}
              </label>
              <div className="history-controls-right">
                <div className="history-media-filter" role="group" aria-label="نوع المحتوى التاريخي">
                  {([{ id: 'all', label: 'الكل' }, { id: 'photo', label: 'صور' }, { id: 'video', label: 'فيديو' }] as const).map((filter) => (
                    <button type="button" key={filter.id} aria-pressed={mediaFilter === filter.id} className={'history-filter-pill ' + (mediaFilter === filter.id ? 'is-active' : '')} onClick={() => setMediaFilter(filter.id)}>{filter.label}</button>
                  ))}
                </div>
                {/* Desktop Layout Mode Switcher (Zigzag / Horizontal) */}
                <div className="history-layout-switch" role="group" aria-label="طريقة العرض على الشاشات الكبيرة">
                  <button
                    type="button"
                    aria-pressed={layoutMode === 'zigzag'} onClick={() => setLayoutMode('zigzag')}
                    className={layoutMode === 'zigzag' ? 'is-active' : ''}
                    title="عرض متعرج عمودي"
                    aria-label="عرض متعرج عمودي"
                  >
                    <Rows3 size={15} aria-hidden="true" />
                    <span>قائمة</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={layoutMode === 'horizontal'} onClick={() => setLayoutMode('horizontal')}
                    className={layoutMode === 'horizontal' ? 'is-active' : ''}
                    title="عرض أفقي"
                    aria-label="عرض أفقي"
                  >
                    <Columns2 size={15} aria-hidden="true" />
                    <span>أفقي</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Sticky Year Scrubber */}
          {scrubberAnchors.length > 0 && (
            <nav className="history-scrubber-sticky" aria-label="شريط التنقل السريع عبر السنوات">
              <span className="history-scrubber-label">
                <Calendar size={14} aria-hidden="true" />
                <span>الانتقال السريع</span>
              </span>
              <div ref={scrubberScrollRef} className="history-scrubber-track">
                {scrubberAnchors.map((anchor) => (
                  <button
                    key={anchor.key}
                    type="button"
                    data-scrubber-uid={anchor.targetUid}
                    onClick={() => scrollToTimelineCard(anchor.targetUid)}
                    className={`history-scrubber-pill ${
                      activeAnchorUid === anchor.targetUid ? 'is-active' : ''
                    } ${anchor.isYear ? 'is-year' : 'is-era'}`}
                  >
                    {anchor.label}
                  </button>
                ))}
              </div>
            </nav>
          )}

          {/* Empty state when filters return 0 */}
          {filteredEntries.length === 0 ? (
            <div className="history-empty">
              <HistoryIcon aria-hidden="true" />
              <h3>{allTimelineEntries.length ? 'لا توجد محطات مطابقة' : 'الحكايات التاريخية ستظهر هنا'}</h3>
              <p>{allTimelineEntries.length ? 'جرّب حقبة أخرى أو امسح البحث لاستكشاف بقية الحكاية.' : 'يمكنك الآن استكشاف المتحف والأرشيف وبقية فصول النادي.'}</p>
              {(mediaFilter !== 'all' || eraFilter !== 'all' || searchQuery) && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="history-reset-btn"
                >
                  إعادة ضبط الفلاتر
                </button>
              )}
            </div>
          ) : layoutMode === 'horizontal' ? (
            /* Horizontal Desktop Timeline Rail */
            <div className="history-horizontal-shell">
              <div className="history-horizontal-header">
                <div>
                  <strong>الشريط الزمني الأفقي</strong>
                  <span>الأحداث التاريخية مرتبة زمنيًا</span>
                </div>
                <div className="history-horizontal-nav">
                  <button
                    type="button"
                    onClick={() => scrollHorizontalTrack('prev')}
                    aria-label="التمرير لليمين"
                    className="history-hnav-btn"
                  >
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollHorizontalTrack('next')}
                    aria-label="التمرير لليسار"
                    className="history-hnav-btn"
                  >
                    <ChevronLeft size={18} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div ref={horizontalTrackRef} className="history-horizontal-track">
                {filteredEntries.map((entry) => {
                  const thumbSrc = refreshedThumbs[entry.uid] || entry.imageUrl;
                  const hasValidThumb = Boolean(thumbSrc) && !brokenImages[entry.uid];
                  return (
                    <article
                      key={entry.uid}
                      id={`history-card-${entry.uid}`}
                      data-history-uid={entry.uid}
                      className="history-hcard"
                    >
                      <div className="history-hcard-node">
                        <span className="history-hcard-year" dir="auto">
                          {entry.displayYear}
                        </span>
                        <span className="history-node-dot" aria-hidden="true" />
                      </div>
                      <button
                        type="button"
                        onClick={() => openEntryLightbox(entry.uid)}
                        className="history-card-button history-card-inner"
                      >
                        {hasValidThumb ? (
                          <div className="history-card-thumb">
                            <img
                              src={getOptimizedImage(thumbSrc, 560)}
                              alt={entry.title}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={() => handleEntryThumbError(entry)}
                            />
                            {entry.hasVideo && (
                              <span className="history-play-badge" aria-label="فيديو">
                                <Play size={16} fill="currentColor" aria-hidden="true" />
                              </span>
                            )}
                          </div>
                        ) : entry.hasVideo ? (
                          <div className="history-card-thumb history-video-poster">
                            <span className="history-play-badge" aria-label="فيديو">
                              <Play size={18} fill="currentColor" aria-hidden="true" />
                            </span>
                            <span className="history-era-tag">{entry.displayYear}</span>
                          </div>
                        ) : (
                          <div className="history-milestone-banner">
                            <span className="history-milestone-year">{entry.displayYear}</span>
                            <small>{sectionLabels.timelineTabTitle}</small>
                          </div>
                        )}

                        <div className="history-card-body">
                          <div className="history-card-meta">
                            <span className={`history-type-chip is-${entry.kind}`}>
                              {entry.kind === 'video'
                                ? 'فيديو تاريخي'
                                : entry.kind === 'photo'
                                  ? 'صورة أرشيفية'
                                  : 'محطة تاريخية'}
                            </span>
                            <span className="history-gold-year">{entry.displayYear}</span>
                          </div>
                          <h3>{entry.title}</h3>
                          {entry.shortDescription ? (
                            <p>{entry.shortDescription}</p>
                          ) : (
                            <p className="is-subtle">اضغط لعرض التفاصيل الكاملة بالحجم الكامل</p>
                          )}
                        </div>
                      </button>
                    </article>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Unified Chronological Timeline (Vertical on Mobile, Zigzag on Desktop) */
            <div className="history-zigzag-list">
              <div className="history-spine-line" aria-hidden="true" />
              {filteredEntries.map((entry, idx) => {
                const sideClass = idx % 2 === 0 ? 'is-right' : 'is-left';
                const thumbSrc = refreshedThumbs[entry.uid] || entry.imageUrl;
                const hasValidThumb = Boolean(thumbSrc) && !brokenImages[entry.uid];
                return (
                  <TimelineRevealCard
                    key={entry.uid}
                    index={idx}
                    reducedMotion={reducedMotion}
                    className={`history-zigzag-row ${sideClass}`}
                  >
                    <div
                      id={`history-card-${entry.uid}`}
                      data-history-uid={entry.uid}
                      className="history-zigzag-slot"
                    >
                      <div className="history-spine-node" aria-hidden="true">
                        <span />
                      </div>
                      <button
                        type="button"
                        onClick={() => openEntryLightbox(entry.uid)}
                        className={`history-card-button history-card-inner ${
                          entry.source === 'timeline' ? 'is-landmark' : ''
                        }`}
                      >
                        {hasValidThumb ? (
                          <div className="history-card-thumb">
                            <img
                              src={getOptimizedImage(thumbSrc, 640)}
                              alt={entry.title}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={() => handleEntryThumbError(entry)}
                            />
                            {entry.hasVideo && (
                              <span className="history-play-badge" aria-label="فيديو">
                                <Play size={16} fill="currentColor" aria-hidden="true" />
                              </span>
                            )}
                          </div>
                        ) : entry.hasVideo ? (
                          <div className="history-card-thumb history-video-poster">
                            <span className="history-play-badge" aria-label="فيديو">
                              <Play size={18} fill="currentColor" aria-hidden="true" />
                            </span>
                            <span className="history-era-tag">{entry.displayYear}</span>
                          </div>
                        ) : (
                          <div className="history-milestone-banner">
                            <span className="history-milestone-year">{entry.displayYear}</span>
                            <small>{sectionLabels.timelineTabTitle}</small>
                          </div>
                        )}

                        <div className="history-card-body">
                          <div className="history-card-meta">
                            <span className="history-gold-year">{entry.displayYear}</span>
                            <span className={`history-type-chip is-${entry.kind}`}>
                              {entry.kind === 'video'
                                ? 'فيديو'
                                : entry.kind === 'photo'
                                  ? 'صورة'
                                  : 'محطة تاريخية'}
                            </span>
                          </div>
                          <h3>{entry.title}</h3>
                          {entry.shortDescription ? (
                            <p>{entry.shortDescription}</p>
                          ) : (
                            <p className="is-subtle">
                              اضغط لفتح البطاقة وعرض التفاصيل في ملء الشاشة
                            </p>
                          )}
                        </div>
                      </button>
                    </div>
                  </TimelineRevealCard>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 4B. Separate Section: أرشيف الذاكرة والنجوم */}
      {activeTab === 'archive' && (
        <section className="history-panel history-archive-panel" aria-label={sectionLabels.archiveTabTitle}>
          <button
            type="button"
            onClick={() => handleTabSwitch('museum')}
            className="history-museum-banner-cta"
          >
            <div className="history-museum-banner-lead">
              <span className="history-museum-banner-icon">
                <Landmark size={22} aria-hidden="true" />
              </span>
              <div className="history-museum-banner-copy">
                <small>تجربة عرض متحفي بإضاءة خاصة</small>
                <strong>دخول قاعة «{MUSEUM_CATEGORY_TITLE}»</strong>
                <p>استعرض قمصان الاتحاد والمقتنيات التاريخية مرتبة حسب الحقبة الزمنية مع بطاقة كل مقتنى.</p>
              </div>
            </div>
            <span className="history-museum-banner-action">
              <span>زيارة المتحف</span>
              <ChevronLeft size={16} aria-hidden="true" />
            </span>
          </button>

          <div className="history-controls-bar">
            <div className="history-controls-top">
              <div>
                <span className="history-section-kicker">صور نادرة وفيديوهات وثائقية من ذاكرة النادي</span>
                <h2 className="history-archive-heading">{sectionLabels.archiveTabTitle}</h2>
              </div>

              <div className="history-controls-right">
                <div className="history-media-filter" role="group" aria-label="تصفية أرشيف الذاكرة">
                  <button
                    type="button"
                    onClick={() => setArchiveMediaFilter('all')}
                    className={`history-filter-pill ${archiveMediaFilter === 'all' ? 'is-active' : ''}`}
                  >
                    <Layers size={14} aria-hidden="true" />
                    <span>الكل</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setArchiveMediaFilter('photo')}
                    className={`history-filter-pill ${archiveMediaFilter === 'photo' ? 'is-active' : ''}`}
                  >
                    <ImageIcon size={14} aria-hidden="true" />
                    <span>صور</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setArchiveMediaFilter('video')}
                    className={`history-filter-pill ${archiveMediaFilter === 'video' ? 'is-active' : ''}`}
                  >
                    <Film size={14} aria-hidden="true" />
                    <span>فيديوهات</span>
                  </button>
                </div>

                <label className="history-search" aria-label="ابحث في أرشيف الذاكرة والنجوم">
                  <Search size={15} aria-hidden="true" />
                  <input
                    type="search"
                    value={archiveSearchQuery}
                    onChange={(e) => setArchiveSearchQuery(e.target.value)}
                    placeholder="ابحث بالاسم أو السنة أو النجم…"
                  />
                  {archiveSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setArchiveSearchQuery('')}
                      aria-label="مسح البحث"
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}
                </label>
              </div>
            </div>

            {/* Archive Categories (including تيشيرتات الاتحاد) */}
            <div className="history-archive-categories" role="tablist" aria-label="تصنيفات معرض الصور">
              <button
                type="button"
                role="tab"
                aria-selected={archiveCategoryFilter === 'all'}
                onClick={() => handleArchiveCategorySwitch('all')}
                className={`history-filter-pill ${archiveCategoryFilter === 'all' ? 'is-active' : ''}`}
              >
                <Layers size={14} aria-hidden="true" />
                <span>الكل</span>
                <span className="history-archive-cat-count" dir="ltr">
                  {archiveCategoryCounts.all}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={archiveCategoryFilter === 'history'}
                onClick={() => handleArchiveCategorySwitch('history')}
                className={`history-filter-pill ${archiveCategoryFilter === 'history' ? 'is-active' : ''}`}
              >
                <ImageIcon size={14} aria-hidden="true" />
                <span>{sectionLabels.archiveTabTitle}</span>
                <span className="history-archive-cat-count" dir="ltr">
                  {archiveCategoryCounts.history}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={archiveCategoryFilter === 'jerseys'}
                onClick={() => handleArchiveCategorySwitch('jerseys')}
                className={`history-filter-pill ${archiveCategoryFilter === 'jerseys' ? 'is-active' : ''}`}
              >
                <Shirt size={14} aria-hidden="true" />
                <span>{ITTIHAD_JERSEYS_CATEGORY_TITLE}</span>
                {archiveCategoryCounts.jerseys > 0 && (
                  <span className="history-archive-cat-count" dir="ltr">
                    {archiveCategoryCounts.jerseys}
                  </span>
                )}
              </button>
            </div>
          </div>

          {filteredArchiveEntries.length === 0 ? (
            <div className="history-empty">
              {archiveCategoryFilter === 'jerseys' ? (
                <Shirt aria-hidden="true" />
              ) : (
                <ImageIcon aria-hidden="true" />
              )}
              <h3>
                {archiveCategoryFilter === 'jerseys'
                  ? `لا توجد عناصر في ${ITTIHAD_JERSEYS_CATEGORY_TITLE} بعد`
                  : `لا توجد عناصر مطابقة في ${sectionLabels.archiveTabTitle}`}
              </h3>
              <p>
                {archiveCategoryFilter === 'jerseys'
                  ? 'ستظهر تيشيرتات نادي الاتحاد السكندري وألبوماتها هنا فور إضافتها من لوحة التحكم.'
                  : 'جرّب تغيير نوع المحتوى أو مسح كلمة البحث لعرض جميع الصور والفيديوهات التاريخية.'}
              </p>
              {(archiveMediaFilter !== 'all' || archiveSearchQuery || archiveCategoryFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setArchiveMediaFilter('all');
                    setArchiveSearchQuery('');
                    handleArchiveCategorySwitch('all');
                  }}
                  className="history-reset-btn"
                >
                  عرض جميع التصنيفات
                </button>
              )}
            </div>
          ) : (
            <div className="history-archive-grid">
              {filteredArchiveEntries.map((entry, idx) => {
                const thumbSrc = refreshedThumbs[entry.uid] || entry.images?.[0] || entry.imageUrl;
                const hasValidThumb = Boolean(thumbSrc) && !brokenImages[entry.uid];
                const photoCount = Array.isArray(entry.images) ? entry.images.length : 0;
                return (
                  <TimelineRevealCard
                    key={entry.uid}
                    index={idx}
                    reducedMotion={reducedMotion}
                    className="history-archive-cell"
                  >
                    <button
                      type="button"
                      onClick={() => openArchiveLightbox(entry.uid)}
                      className="history-card-button history-card-inner"
                    >
                      {hasValidThumb ? (
                        <div className="history-card-thumb">
                          <img
                            src={getOptimizedImage(thumbSrc, 640)}
                            alt={entry.title}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={() => handleEntryThumbError(entry)}
                          />
                          {entry.hasVideo && (
                            <span className="history-play-badge" aria-label="فيديو">
                              <Play size={16} fill="currentColor" aria-hidden="true" />
                            </span>
                          )}
                          {!entry.hasVideo && photoCount > 1 && (
                            <span
                              className="history-album-count-badge"
                              aria-label={`${photoCount} صور`}
                            >
                              <Layers size={12} aria-hidden="true" />
                              <span dir="ltr">{photoCount}</span>
                            </span>
                          )}
                          <span className="history-era-tag">{entry.displayYear}</span>
                        </div>
                      ) : entry.hasVideo ? (
                        <div className="history-card-thumb history-video-poster">
                          <span className="history-play-badge" aria-label="فيديو">
                            <Play size={18} fill="currentColor" aria-hidden="true" />
                          </span>
                          <span className="history-era-tag">{entry.displayYear}</span>
                        </div>
                      ) : (
                        <div className="history-milestone-banner">
                          <span className="history-milestone-year">{entry.displayYear}</span>
                          <small>{entry.archiveCategoryLabel || sectionLabels.archiveTabTitle}</small>
                        </div>
                      )}

                      <div className="history-card-body">
                        <div className="history-card-meta">
                          <span className="history-gold-year">{entry.displayYear}</span>
                          <span className={`history-type-chip is-${entry.kind}`}>
                            {entry.hasVideo
                              ? 'فيديو'
                              : entry.archiveCategory === 'jerseys'
                                ? ITTIHAD_JERSEYS_CATEGORY_TITLE
                                : 'صورة'}
                          </span>
                        </div>
                        <h3>{entry.title}</h3>
                        {entry.shortDescription ? (
                          <p>{entry.shortDescription}</p>
                        ) : null}
                      </div>
                    </button>
                  </TimelineRevealCard>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 5. Redesigned Compact Rectangular Trophies Tab (club_titles) */}
      {activeTab === 'titles' && (
        <section className="history-panel history-titles-panel" aria-label="سجل البطولات">
          {footballTitles.length === 0 && basketballTitles.length === 0 ? (
            <div className="history-empty">
              <Trophy aria-hidden="true" />
              <h3>لا توجد بطولات مسجلة بعد</h3>
              <p>تُعرض ألقاب كرة القدم وكرة السلة هنا فور إضافتها من لوحة التحكم.</p>
            </div>
          ) : (
            <>
              <div className="history-titles-toolbar">
                <div className="history-titles-headline">
                  <span className="history-section-kicker">خزانة بطولات زعيم الثغر</span>
                  <h2>{sectionLabels.titlesTabTitle}</h2>
                </div>

                <div className="history-titles-filter" role="group" aria-label="تصفية البطولات حسب اللعبة">
                  <button
                    type="button"
                    onClick={() => setTrophyFilter('all')}
                    className={`history-filter-pill ${trophyFilter === 'all' ? 'is-active' : ''}`}
                  >
                    <Layers size={14} aria-hidden="true" />
                    <span>الكل</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrophyFilter('football')}
                    className={`history-filter-pill ${trophyFilter === 'football' ? 'is-active' : ''}`}
                  >
                    <Trophy size={14} aria-hidden="true" />
                    <span>{sectionLabels.titlesFootballTitle}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrophyFilter('basketball')}
                    className={`history-filter-pill ${trophyFilter === 'basketball' ? 'is-active' : ''}`}
                  >
                    <Award size={14} aria-hidden="true" />
                    <span>{sectionLabels.titlesBasketballTitle}</span>
                  </button>
                </div>
              </div>

              <div className={`history-title-groups ${trophyFilter !== 'all' ? 'is-single' : ''}`}>
                {(trophyFilter === 'all' || trophyFilter === 'football') && (
                  <section className="history-trophy-section-v2" aria-label={sectionLabels.titlesFootballTitle}>
                    <header className="history-trophy-banner is-football">
                      <div className="history-trophy-banner-copy">
                        <span className="history-trophy-banner-badge">
                          <Trophy size={16} aria-hidden="true" />
                        </span>
                        <div>
                          <small>ألعاب القدم</small>
                          <h3>{sectionLabels.titlesFootballTitle}</h3>
                        </div>
                      </div>
                      <div className="history-trophy-banner-total">
                        <strong>{footballTitles.reduce((acc, item) => acc + item.count, 0)}</strong>
                        <span>لقب</span>
                      </div>
                    </header>

                    <div className={`history-trophy-rect-grid ${trophyFilter === 'football' ? 'is-wide' : ''}`}>
                      {footballTitles.map((title) => (
                        <article key={title.id} className="history-trophy-rect is-football">
                          <span className="history-trophy-rect-icon">
                            <Trophy size={16} aria-hidden="true" />
                          </span>
                          <h4 className="history-trophy-rect-name">{title.name}</h4>
                          <div className="history-trophy-rect-count">
                            <strong>{title.count}</strong>
                            <span>لقب</span>
                          </div>
                        </article>
                      ))}
                    </div>
                  </section>
                )}

                {(trophyFilter === 'all' || trophyFilter === 'basketball') && (
                  <section className="history-trophy-section-v2" aria-label={sectionLabels.titlesBasketballTitle}>
                    <header className="history-trophy-banner is-basketball">
                      <div className="history-trophy-banner-copy">
                        <span className="history-trophy-banner-badge is-gold">
                          <Award size={16} aria-hidden="true" />
                        </span>
                        <div>
                          <small>ملوك السلة</small>
                          <h3>{sectionLabels.titlesBasketballTitle}</h3>
                        </div>
                      </div>
                      <div className="history-trophy-banner-total">
                        <strong>{basketballTitles.reduce((acc, item) => acc + item.count, 0)}</strong>
                        <span>لقب</span>
                      </div>
                    </header>

                    <div className={`history-trophy-rect-grid ${trophyFilter === 'basketball' ? 'is-wide' : ''}`}>
                      {basketballTitles.map((title) => (
                        <article key={title.id} className="history-trophy-rect is-basketball">
                          <span className="history-trophy-rect-icon is-gold">
                            <Award size={16} aria-hidden="true" />
                          </span>
                          <h4 className="history-trophy-rect-name">{title.name}</h4>
                          <div className="history-trophy-rect-count is-gold">
                            <strong>{title.count}</strong>
                            <span>لقب</span>
                          </div>
                        </article>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {/* 5B. Dedicated Section: رؤساء النادي */}
      {activeTab === 'presidents' && (
        <section className="history-panel history-presidents-shell" aria-label={sectionLabels.presidentsTabTitle}>
          <div className="history-controls-top history-presidents-bar">
            <div>
              <span className="history-section-kicker">قيادات صنعت تاريخ زعيم الثغر</span>
              <h2 className="history-archive-heading">{sectionLabels.presidentsTabTitle}</h2>
            </div>

            <div className="history-controls-right">
              {visiblePresidents.length > 0 && (
                <label className="history-search" aria-label="ابحث في رؤساء النادي">
                  <Search size={15} aria-hidden="true" />
                  <input
                    type="search"
                    value={presidentSearchQuery}
                    onChange={(e) => setPresidentSearchQuery(e.target.value)}
                    placeholder="ابحث بالاسم أو الفترة…"
                  />
                  {presidentSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setPresidentSearchQuery('')}
                      aria-label="مسح البحث"
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}
                </label>
              )}
            </div>
          </div>

          {filteredPresidents.length === 0 ? (
            <div className="history-empty">
              <Crown aria-hidden="true" />
              <h3>
                {visiblePresidents.length === 0
                  ? 'لم تُضف بيانات رؤساء النادي بعد'
                  : 'لا توجد نتائج مطابقة للبحث'}
              </h3>
              <p>
                {visiblePresidents.length === 0
                  ? 'يمكن إضافة رؤساء نادي الاتحاد السكندري وصورهم وفترات رئاستهم من لوحة التحكم ← إدارة البيانات التاريخية ← رؤساء النادي.'
                  : 'جرّب مسح كلمة البحث لعرض جميع الرؤساء المسجلين.'}
              </p>
              {presidentSearchQuery && (
                <button
                  type="button"
                  onClick={() => setPresidentSearchQuery('')}
                  className="history-reset-btn"
                >
                  عرض الكل
                </button>
              )}
            </div>
          ) : (
            <div className="history-presidents-grid">
              {filteredPresidents.map((president, idx) => {
                const hasImg = Boolean(president.imageUrl) && !brokenImages[`pres:${president.id}`];
                return (
                  <TimelineRevealCard
                    key={president.id}
                    index={idx}
                    reducedMotion={reducedMotion}
                    className="history-president-cell"
                  >
                    <article className="history-president-card">
                      <button
                        type="button"
                        onClick={() => openPresidentLightbox(president.id)}
                        className="history-president-trigger"
                      >
                        <div className="history-president-portrait">
                          {hasImg ? (
                            <img
                              src={getOptimizedImage(president.imageUrl, 520)}
                              alt={president.name}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenImages((prev) => ({
                                  ...prev,
                                  [`pres:${president.id}`]: true,
                                }))
                              }
                            />
                          ) : (
                            <div className="history-president-fallback">
                              <User size={36} aria-hidden="true" />
                            </div>
                          )}
                          <span className="history-president-order" dir="ltr">
                            #{idx + 1}
                          </span>
                          {(() => {
                            const rawPeriods =
                              Array.isArray(president.terms) && president.terms.length > 0
                                ? president.terms
                                    .map((t) =>
                                      String(t.period || '')
                                        .replace(/^الفترة\s+\S+\s*:\s*/, '')
                                        .trim()
                                    )
                                    .filter(Boolean)
                                : [String(president.period || '').trim()].filter(Boolean);
                            const termBadges = Array.from(
                              new Set(
                                rawPeriods.flatMap((p) =>
                                  p
                                    .split(/(?:[،,•]+|\s+و\s*)/)
                                    .map((s) => s.trim())
                                    .filter(Boolean)
                                )
                              )
                            );
                            if (termBadges.length === 0) return null;
                            if (termBadges.length === 1) {
                              return <span className="history-president-period">{termBadges[0]}</span>;
                            }
                            return (
                              <div className="absolute bottom-2.5 right-2.5 left-2.5 flex flex-wrap gap-1.5 justify-end pointer-events-none">
                                {termBadges.map((badge, bIdx) => (
                                  <span
                                    key={bIdx}
                                    className="history-president-period !static !m-0"
                                  >
                                    {badge}
                                  </span>
                                ))}
                              </div>
                            );
                          })()}
                        </div>
                        <div className="history-president-copy">
                          <h3>{president.name}</h3>
                          {president.bio ? (
                            <p>{president.bio}</p>
                          ) : (
                            <p className="is-subtle">رئيس نادي الاتحاد السكندري</p>
                          )}
                        </div>
                      </button>
                    </article>
                  </TimelineRevealCard>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 6. Preserved Stadiums Tab (club_stadiums) */}
      {activeTab === 'stadiums' && (
        <section className="history-panel history-stadiums-shell" aria-label={sectionLabels.stadiumsTabTitle}>
          <div className="history-section-heading">
            <div>
              <span className="history-section-kicker">الشاطبي والمنشية والحضرة وسموحة</span>
              <h2>{sectionLabels.stadiumsTabTitle}</h2>
            </div>
          </div>

          {visibleStadiums.length === 0 ? (
            <div className="history-empty">
              <Building2 aria-hidden="true" />
              <h3>لا توجد ملاعب أو فروع مسجلة</h3>
              <p>الملاعب والفروع التاريخية ستظهر هنا بمجرد إضافتها.</p>
            </div>
          ) : (
            <div className="history-stadium-grid">
              {visibleStadiums.map((stadium) => {
                const hasImg = Boolean(stadium.imageUrl) && !brokenImages[`stadium:${stadium.id}`];
                return (
                  <article key={stadium.id} className="history-stadium-card">
                    <button
                      type="button"
                      onClick={() => openStadiumLightbox(stadium.id)}
                      className="history-stadium-trigger"
                    >
                      <div className="history-stadium-image">
                        {hasImg ? (
                          <img
                            src={getOptimizedImage(stadium.imageUrl, 720)}
                            alt={stadium.name}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImages((prev) => ({
                                ...prev,
                                [`stadium:${stadium.id}`]: true,
                              }))
                            }
                          />
                        ) : (
                          <Building2 size={34} aria-hidden="true" />
                        )}
                        <span>{stadium.type || 'ملعب تاريخي'}</span>
                      </div>
                      <div className="history-stadium-copy">
                        <h3>{stadium.name}</h3>
                        <p>{stadium.desc}</p>
                      </div>
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      </div>
      <div className="heritage-next-chapter">
        <div><small>الحكاية لسه مكملة</small><p>استكشف فصلًا آخر من ذاكرة النادي</p></div>
        <button type="button" onClick={() => {
          handleTabSwitch(nextSection.id);
          sectionNavRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
        }}><nextSection.Icon size={20} aria-hidden="true" /><span>{nextSection.title}</span><ChevronLeft size={18} aria-hidden="true" /></button>
      </div>

      {/* 7. Fullscreen Lightbox Modal & Multi-Photo RTL Slider */}
      {lightboxState &&
        currentLightboxItem &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="history-lightbox-title"
            className="history-lightbox-backdrop heritage-dialog" ref={dialogRef} tabIndex={-1} dir="rtl"
            onClick={closeLightbox}
            onTouchStart={(e) => {
              if (e.touches.length === 1) {
                touchStartRef.current = {
                  x: e.touches[0].clientX,
                  y: e.touches[0].clientY,
                };
              }
            }}
            onTouchMove={(e) => {
              const start = touchStartRef.current;
              if (!start || !isMultiPhotoAlbum || e.touches.length !== 1) return;
              const dx = e.touches[0].clientX - start.x;
              const dy = e.touches[0].clientY - start.y;
              if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
                setLightboxSlideDragX(Math.max(-140, Math.min(140, dx)));
              }
            }}
            onTouchEnd={(e) => {
              const start = touchStartRef.current;
              touchStartRef.current = null;
              setLightboxSlideDragX(0);
              if (!start || e.changedTouches.length === 0) return;
              const dx = e.changedTouches[0].clientX - start.x;
              const dy = e.changedTouches[0].clientY - start.y;
              if (Math.abs(dx) > Math.abs(dy)) {
                const delta = resolveRtlSliderDelta(dx, 42);
                if (delta !== 0) {
                  stepLightboxOrSlide(delta);
                }
              }
            }}
            onTouchCancel={() => {
              touchStartRef.current = null;
              setLightboxSlideDragX(0);
            }}
          >
            <div
              className={`history-lightbox-shell${currentLightboxItem.kind === 'president' ? ' is-president' : ''}${currentLightboxItem.kind === 'photo' ? ' is-photo-album' : ''}`}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header Bar */}
              <header className="history-lightbox-header">
                <div className="history-lightbox-badges">
                  <span className="history-lightbox-year">{currentLightboxItem.displayYear}</span>
                  <span className="history-lightbox-era">{currentLightboxItem.badgeLabel}</span>
                  <span className="history-lightbox-counter" dir="ltr">
                    {isMultiPhotoAlbum
                      ? `${(lightboxSlideIndex % currentLightboxSlides.length) + 1} / ${currentLightboxSlides.length}`
                      : `${lightboxState.index + 1} / ${lightboxState.items.length}`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={closeLightbox}
                  className="history-lightbox-close"
                  aria-label="إغلاق العرض"
                >
                  <X size={20} aria-hidden="true" />
                </button>
              </header>

              {/* Media / Visual Stage */}
              <div className="history-lightbox-stage">
                <button
                  type="button"
                  onClick={() => stepLightboxOrSlide(-1)}
                  disabled={
                    isMultiPhotoAlbum
                      ? lightboxSlideIndex <= 0
                      : lightboxState.index <= 0
                  }
                  className="history-lightbox-nav is-prev"
                  aria-label={isMultiPhotoAlbum ? 'الصورة السابقة' : 'العنصر السابق'}
                >
                  <ChevronRight size={24} aria-hidden="true" />
                </button>

                <div className="history-lightbox-media">
                  {currentLightboxItem.kind === 'video' &&
                  currentVideoPlayback &&
                  !lightboxVideoFallback ? (
                    currentVideoPlayback.mode === 'iframe' ? (
                      <div className="history-lightbox-video-box">
                        <iframe
                          src={currentVideoPlayback.src}
                          title={currentLightboxItem.title}
                          allow="autoplay; encrypted-media; picture-in-picture"
                          allowFullScreen
                          onError={() => setLightboxVideoFallback(true)}
                        />
                      </div>
                    ) : currentVideoPlayback.mode === 'video' ? (
                      <video
                        key={currentLightboxItem.uid}
                        src={currentVideoPlayback.src}
                        poster={currentLightboxItem.imageUrl || undefined}
                        controls
                        autoPlay
                        playsInline
                        className="history-lightbox-video-el"
                        onError={() => setLightboxVideoFallback(true)}
                      />
                    ) : null
                  ) : currentLightboxSlides.length > 1 ? (
                    <div
                      className="relative w-full h-full flex items-center justify-center transition-transform duration-100 ease-out"
                      style={
                        lightboxSlideDragX !== 0
                          ? { transform: `translate3d(${lightboxSlideDragX}px, 0, 0)` }
                          : undefined
                      }
                    >
                      {(() => {
                        const safeIdx = Math.max(0, Math.min(lightboxSlideIndex, currentLightboxSlides.length - 1));
                        const slideSrc = currentLightboxSlides[safeIdx] || currentLightboxItem.imageUrl;
                        const slideKey = `lb:${currentLightboxItem.uid}:slide:${safeIdx}`;
                        return !brokenImages[slideKey] ? (
                          <img
                            key={slideKey}
                            src={getOptimizedImage(slideSrc, 1400)}
                            alt={`${currentLightboxItem.title} - صورة ${safeIdx + 1}`}
                            className="history-lightbox-img transition-opacity duration-300"
                            loading={safeIdx === 0 ? 'eager' : 'lazy'}
                            decoding="async"
                            referrerPolicy="no-referrer"
                            draggable={false}
                            onError={() =>
                              setBrokenImages((prev) => ({
                                ...prev,
                                [slideKey]: true,
                              }))
                            }
                          />
                        ) : (
                          <div className="history-lightbox-landmark-card">
                            <span>{currentLightboxItem.displayYear}</span>
                            <small>{currentLightboxItem.badgeLabel}</small>
                          </div>
                        );
                      })()}
                      <div
                        className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/65 backdrop-blur-sm z-10 max-w-[90%] overflow-x-auto no-scrollbar"
                        role="tablist"
                        aria-label="صور العنصر"
                      >
                        {currentLightboxSlides.map((_, sIdx) => {
                          const safeIdx = Math.max(0, Math.min(lightboxSlideIndex, currentLightboxSlides.length - 1));
                          const isActive = safeIdx === sIdx;
                          return (
                            <button
                              key={sIdx}
                              type="button"
                              role="tab"
                              aria-selected={isActive}
                              aria-label={`صورة ${sIdx + 1}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setLightboxSlideIndex(sIdx);
                              }}
                              className={`h-2 rounded-full transition-all shrink-0 ${
                                isActive ? 'w-6 bg-emerald-400' : 'w-2 bg-white/50 hover:bg-white/80'
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  ) : currentLightboxItem.imageUrl &&
                    !brokenImages[`lb:${currentLightboxItem.uid}`] ? (
                    <img
                      key={currentLightboxItem.uid}
                      src={getOptimizedImage(
                        currentLightboxItem.mediaUrl || currentLightboxItem.imageUrl,
                        1400
                      )}
                      alt={currentLightboxItem.title}
                      className="history-lightbox-img"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenImages((prev) => ({
                          ...prev,
                          [`lb:${currentLightboxItem.uid}`]: true,
                        }))
                      }
                    />
                  ) : (
                    <div className="history-lightbox-landmark-card">
                      <span>{currentLightboxItem.displayYear}</span>
                      <small>{currentLightboxItem.badgeLabel}</small>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => stepLightboxOrSlide(1)}
                  disabled={
                    isMultiPhotoAlbum
                      ? lightboxSlideIndex >= currentLightboxSlides.length - 1
                      : lightboxState.index >= lightboxState.items.length - 1
                  }
                  className="history-lightbox-nav is-next"
                  aria-label={isMultiPhotoAlbum ? 'الصورة التالية' : 'العنصر التالي'}
                >
                  <ChevronLeft size={24} aria-hidden="true" />
                </button>
              </div>

            {/* Caption & Full Details */}
            <footer className="history-lightbox-caption">
              <div className="history-lightbox-caption-text">
                <h3 id="history-lightbox-title">{currentLightboxItem.title}</h3>
                {currentLightboxItem.description ? (
                  <p>{currentLightboxItem.description}</p>
                ) : null}
                {currentLightboxItem.terms && currentLightboxItem.terms.length > 0 && (
                  <div className="mt-3 space-y-2 text-right">
                    {currentLightboxItem.terms.map((term, tIdx) => (
                      <div
                        key={tIdx}
                        className="p-2.5 rounded-xl bg-white/5 border border-white/10"
                      >
                        {term.period && (
                          <div className="text-xs font-extrabold text-emerald-400 mb-1">
                            {term.period}
                          </div>
                        )}
                        {term.titles && (
                          <div className="flex flex-wrap gap-1.5 mt-1">
                            {term.titles
                              .split(/[،,;؛\n•|]+/)
                              .map((t) => t.replace(/\.\s*$/, '').trim())
                              .filter(Boolean)
                              .map((titleItem, titleIdx) => {
                                const lower = titleItem.toLowerCase();
                                const isCup = /كأس|كاس|cup/.test(lower);
                                const isLeague = /دوري|league|ممتاز|منطقة/.test(lower);
                                return (
                                  <div
                                    key={titleIdx}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-400/20 text-xs font-semibold text-amber-200"
                                  >
                                    {isCup ? (
                                      <Trophy size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
                                    ) : isLeague ? (
                                      <Crown size={14} className="text-emerald-400 shrink-0" aria-hidden="true" />
                                    ) : (
                                      <Award size={14} className="text-amber-300 shrink-0" aria-hidden="true" />
                                    )}
                                    <span>{titleItem}</span>
                                  </div>
                                );
                              })}
                          </div>
                        )}
                        {term.notes &&
                          term.notes.trim() !== String(currentLightboxItem.description || '').trim() && (
                          <div className="text-xs text-slate-300 leading-relaxed mt-1">
                            {term.notes}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="history-lightbox-footer-actions">
                {currentVideoPlayback?.externalUrl && (
                  <a
                    href={currentVideoPlayback.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="history-lightbox-ext"
                  >
                    <ExternalLink size={15} aria-hidden="true" />
                    <span>فتح المصدر الأصلي</span>
                  </a>
                )}
                <div className="history-lightbox-mobile-nav">
                  <button
                    type="button"
                    onClick={() => stepLightboxOrSlide(-1)}
                    disabled={
                      isMultiPhotoAlbum
                        ? lightboxSlideIndex <= 0
                        : lightboxState.index <= 0
                    }
                  >
                    <ChevronRight size={17} aria-hidden="true" />
                    <span>السابق</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => stepLightboxOrSlide(1)}
                    disabled={
                      isMultiPhotoAlbum
                        ? lightboxSlideIndex >= currentLightboxSlides.length - 1
                        : lightboxState.index >= lightboxState.items.length - 1
                    }
                  >
                    <span>التالي</span>
                    <ChevronLeft size={17} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </footer>
          </div>
        </div>,
          document.body
        )}
    </div>
  );
}
