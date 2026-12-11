import type { ClubTitle, HistoryEvent, MediaItem, MediaPlaylist, StadiumItem } from '../store';
import {
  ITTIHAD_JERSEYS_CATEGORY_TITLE,
  resolveJerseysPlaylistIds,
  resolveMediaItemImages,
} from './mediaGallery';
import {
  extractEmbedSrc,
  extractYouTubeId,
  getFacebookEmbedUrl,
  getTikTokEmbedUrl,
  isFacebookUrl,
  isTikTokUrl,
  isYouTubeUrl,
} from './videoUtils';

export type EraId = 'founding' | 'golden' | 'championships' | 'modern' | 'archive';
export type HistoryMediaFilter = 'all' | 'photo' | 'video';
export type HistoryArchiveCategoryFilter = 'all' | 'history' | 'jerseys';

export interface HistorySectionLabels {
  heroTitle: string;
  heroImageUrl?: string;
  statsTabTitle: string;
  timelineTabTitle: string;
  archiveTabTitle: string;
  titlesTabTitle: string;
  presidentsTabTitle: string;
  titlesFootballTitle: string;
  titlesBasketballTitle: string;
  stadiumsTabTitle: string;
}

export const DEFAULT_HISTORY_SECTION_LABELS: HistorySectionLabels = {
  heroTitle: 'تاريخ سيد البلد',
  heroImageUrl: '',
  statsTabTitle: 'أرقام قياسية',
  timelineTabTitle: 'التأسيس والبدايات',
  archiveTabTitle: 'أرشيف الذاكرة والنجوم',
  titlesTabTitle: 'سنوات البطولات',
  presidentsTabTitle: 'رؤساء النادي',
  titlesFootballTitle: 'بطولات كرة القدم',
  titlesBasketballTitle: 'بطولات كرة السلة',
  stadiumsTabTitle: 'الملاعب والفروع التاريخية',
};

export function resolveHistorySectionLabels(
  partial?: Partial<HistorySectionLabels> | null
): HistorySectionLabels {
  const src = partial || {};
  const pick = (val: unknown, fallback: string) =>
    typeof val === 'string' && val.trim() !== '' ? val.trim() : fallback;

  return {
    heroTitle: pick(src.heroTitle, DEFAULT_HISTORY_SECTION_LABELS.heroTitle),
    heroImageUrl: typeof src.heroImageUrl === 'string' ? src.heroImageUrl.trim() : '',
    statsTabTitle: pick(src.statsTabTitle, DEFAULT_HISTORY_SECTION_LABELS.statsTabTitle),
    timelineTabTitle: pick(src.timelineTabTitle, DEFAULT_HISTORY_SECTION_LABELS.timelineTabTitle),
    archiveTabTitle: pick(src.archiveTabTitle, DEFAULT_HISTORY_SECTION_LABELS.archiveTabTitle),
    titlesTabTitle: pick(src.titlesTabTitle, DEFAULT_HISTORY_SECTION_LABELS.titlesTabTitle),
    presidentsTabTitle: pick(src.presidentsTabTitle, DEFAULT_HISTORY_SECTION_LABELS.presidentsTabTitle),
    titlesFootballTitle: pick(src.titlesFootballTitle, DEFAULT_HISTORY_SECTION_LABELS.titlesFootballTitle),
    titlesBasketballTitle: pick(src.titlesBasketballTitle, DEFAULT_HISTORY_SECTION_LABELS.titlesBasketballTitle),
    stadiumsTabTitle: pick(src.stadiumsTabTitle, DEFAULT_HISTORY_SECTION_LABELS.stadiumsTabTitle),
  };
}

export interface EraMeta {
  id: EraId;
  label: string;
  rangeLabel: string;
  subtitle: string;
  order: number;
}

export const HISTORY_ERAS: readonly EraMeta[] = [
  {
    id: 'founding',
    label: 'التأسيس والبدايات',
    rangeLabel: '1906 – 1949',
    subtitle: 'جذور زعيم الثغر، التأسيس الوطني الأول، ورفع العلم الأوليمبي وتوحيد الاسم',
    order: 0,
  },
  {
    id: 'golden',
    label: 'العصر الذهبي',
    rangeLabel: '1950 – 1979',
    subtitle: 'أجيال الزمن الجميل والانتصارات الخالدة في الإسكندرية والقاهرة',
    order: 1,
  },
  {
    id: 'championships',
    label: 'سنوات البطولات',
    rangeLabel: '1980 – 2009',
    subtitle: 'إنجازات البطولات الكبرى والمحافل القارية والمحلية',
    order: 2,
  },
  {
    id: 'modern',
    label: 'العصر الحديث',
    rangeLabel: '2010 – اليوم',
    subtitle: 'مئوية سيد البلد، المنشآت الحديثة، واستمرار المسيرة التاريخية',
    order: 3,
  },
  {
    id: 'archive',
    label: 'محطات موثقة',
    rangeLabel: 'توثيق تاريخي',
    subtitle: 'أحداث ومعالم تاريخية مسجلة في سجل نادي الاتحاد السكندري',
    order: 4,
  },
] as const;

export const FALLBACK_HISTORY_PLAYLIST_ID = 'tfJruSht8RnkcRRd3vuf';

export interface HistoryTimelineEntry {
  uid: string;
  sourceId: string;
  source: 'timeline' | 'media';
  kind: 'milestone' | 'photo' | 'video';
  hasPhoto: boolean;
  hasVideo: boolean;
  title: string;
  description: string;
  shortDescription: string;
  displayYear: string;
  parsedYear: number | null;
  isExactYear: boolean;
  eraId: EraId;
  eraLabel: string;
  imageUrl: string;
  images?: string[];
  mediaUrl: string;
  videoUrl: string;
  mediaSource?: MediaItem['source'];
  archiveCategory?: 'history' | 'jerseys';
  archiveCategoryLabel?: string;
  dateIso?: string;
  order?: number;
}

export interface TimelineEraGroup {
  era: EraMeta;
  items: HistoryTimelineEntry[];
}

export interface ScrubberAnchor {
  key: string;
  label: string;
  targetUid: string;
  eraId: EraId;
  isYear: boolean;
}

export interface HistoryStatsSummary {
  totalItems: number;
  milestonesCount: number;
  photosCount: number;
  videosCount: number;
  oldestYear: number | null;
  activeErasCount: number;
}

export function normalizeDigits(value: string): string {
  return String(value || '').replace(/[٠-٩۰-۹]/g, (ch) => {
    const code = ch.charCodeAt(0);
    if (code >= 0x0660 && code <= 0x0669) return String(code - 0x0660);
    if (code >= 0x06f0 && code <= 0x06f9) return String(code - 0x06f0);
    return ch;
  });
}

export interface ParsedHistoricalDate {
  parsedYear: number | null;
  displayYear: string;
  isExactYear: boolean;
}

/**
 * Extracts a genuine historical year or decade from Firestore text fields
 * without inventing dates for events that do not specify one.
 */
export function extractHistoricalDate(
  explicitYear?: string | null,
  ...texts: Array<string | undefined | null>
): ParsedHistoricalDate {
  const maxValidYear = Math.max(new Date().getFullYear(), 2026);
  const rawExplicit = (explicitYear || '').trim();
  const cleanedExplicit = normalizeDigits(rawExplicit);

  if (cleanedExplicit) {
    const fourDigitMatch = cleanedExplicit.match(/(?:^|[^\d])(19\d{2}|20[0-2]\d)(?:[^\d]|$)/);
    if (fourDigitMatch) {
      const year = Number(fourDigitMatch[1]);
      if (year >= 1900 && year <= maxValidYear) {
        return { parsedYear: year, displayYear: rawExplicit, isExactYear: true };
      }
    }
    const bareNumber = Number(cleanedExplicit);
    if (Number.isInteger(bareNumber) && bareNumber >= 1900 && bareNumber <= maxValidYear) {
      return { parsedYear: bareNumber, displayYear: rawExplicit, isExactYear: true };
    }
  }

  const combined = normalizeDigits(
    texts
      .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      .join(' ')
  );

  // Explicit 4-digit historical years
  const yearMatches = Array.from(combined.matchAll(/(?:^|[^\d])(19\d{2}|20[0-2]\d)(?:[^\d]|$)/g))
    .map((m) => Number(m[1]))
    .filter((y) => y >= 1900 && y <= maxValidYear);

  if (yearMatches.length > 0) {
    const firstYear = yearMatches[0];
    return {
      parsedYear: firstYear,
      displayYear: rawExplicit || String(firstYear),
      isExactYear: true,
    };
  }

  // Two-digit season format like "موسم 73/72"
  const seasonMatch = combined.match(/(?:موسم|عام|سنة|بطولة)\s*(\d{2})\s*[/\\-]\s*(\d{2})/);
  if (seasonMatch) {
    const a = Number(seasonMatch[1]);
    const b = Number(seasonMatch[2]);
    const olderTwoDigit = Math.min(a, b);
    const fullYear = olderTwoDigit >= 20 ? 1900 + olderTwoDigit : 2000 + olderTwoDigit;
    if (fullYear >= 1900 && fullYear <= maxValidYear) {
      return {
        parsedYear: fullYear,
        displayYear: rawExplicit || `${fullYear}/${Math.max(a, b)}`,
        isExactYear: true,
      };
    }
  }

  // Explicit Arabic decade names
  const decadeRules: Array<[RegExp, number, string]> = [
    [/الستين(?:ات|يات)/, 1960, 'الستينات'],
    [/السبعين(?:ات|يات)/, 1970, 'السبعينات'],
    [/الثمانين(?:ات|يات)/, 1980, 'الثمانينات'],
    [/التسعين(?:ات|يات)/, 1990, 'التسعينات'],
    [/الألفين(?:ات|يات)|الالفين(?:ات|يات)/, 2000, 'الألفينات'],
  ];

  for (const [pattern, year, label] of decadeRules) {
    if (pattern.test(combined)) {
      return { parsedYear: year, displayYear: rawExplicit || label, isExactYear: false };
    }
  }

  if (rawExplicit) {
    return { parsedYear: null, displayYear: rawExplicit, isExactYear: false };
  }

  return { parsedYear: null, displayYear: 'توثيق تاريخي', isExactYear: false };
}

export function getEraFromYear(year: number | null): EraMeta {
  if (year === null || Number.isNaN(year)) return HISTORY_ERAS[4];
  if (year <= 1949) return HISTORY_ERAS[0];
  if (year <= 1979) return HISTORY_ERAS[1];
  if (year <= 2009) return HISTORY_ERAS[2];
  return HISTORY_ERAS[3];
}

export function resolveHistoryPlaylistIds(playlists: MediaPlaylist[]): Set<string> {
  const ids = new Set<string>();
  for (const playlist of playlists || []) {
    if (!playlist?.id) continue;
    const title = (playlist.title || '').trim();
    if (playlist.id === FALLBACK_HISTORY_PLAYLIST_ID || title.includes('تاريخ النادي')) {
      ids.add(playlist.id);
    }
  }
  if (ids.size === 0) {
    ids.add(FALLBACK_HISTORY_PLAYLIST_ID);
  }
  return ids;
}

function isMediaInHistoryPlaylists(item: MediaItem, playlistIds: Set<string>): boolean {
  if (item.playlistId && playlistIds.has(item.playlistId)) return true;
  const maybeMulti = (item as MediaItem & { playlistIds?: unknown }).playlistIds;
  if (Array.isArray(maybeMulti)) {
    return maybeMulti.some((pid) => typeof pid === 'string' && playlistIds.has(pid));
  }
  return false;
}

function summarizeText(text: string, maxLength = 160): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength).trim()}…`;
}

function toTimestamp(dateVal: unknown): number {
  if (!dateVal) return 0;
  if (typeof dateVal === 'string' || typeof dateVal === 'number') {
    const t = new Date(dateVal).getTime();
    return Number.isNaN(t) ? 0 : t;
  }
  if (typeof dateVal === 'object' && dateVal !== null && 'seconds' in dateVal) {
    return Number((dateVal as { seconds: number }).seconds) * 1000;
  }
  return 0;
}

function sanitizeUrlCandidate(...urls: Array<string | undefined | null>): string {
  for (const raw of urls) {
    if (typeof raw === 'string' && raw.trim() !== '') {
      return raw.trim();
    }
  }
  return '';
}

/**
 * Builds chronological timeline entries strictly from `club_timeline` documents
 * ("التأسيس والبدايات" / الأحداث التاريخية), separated from media archives & trophies.
 */
export function buildHistoryTimelineEntries(
  historyEvents: HistoryEvent[]
): HistoryTimelineEntry[] {
  const seenIds = new Set<string>();
  const entries: HistoryTimelineEntry[] = [];

  for (const event of historyEvents || []) {
    if (!event?.id || event.hidden) continue;
    if (seenIds.has(event.id)) continue;
    seenIds.add(event.id);

    const ext = event as HistoryEvent & {
      thumbnailUrl?: string;
    };
    const imageUrl = sanitizeUrlCandidate(event.imageUrl, ext.thumbnailUrl);
    const videoUrl = sanitizeUrlCandidate(event.videoUrl);
    const parsed = extractHistoricalDate(event.year, event.title, event.desc);
    const era = getEraFromYear(parsed.parsedYear);
    const fullDesc = (event.desc || '').trim();

    entries.push({
      uid: event.id,
      sourceId: event.id,
      source: 'timeline',
      kind: videoUrl ? 'video' : imageUrl ? 'photo' : 'milestone',
      hasPhoto: Boolean(imageUrl),
      hasVideo: Boolean(videoUrl),
      title: (event.title || '').trim() || `حدث ${parsed.displayYear}`,
      description: fullDesc,
      shortDescription: summarizeText(fullDesc),
      displayYear: parsed.displayYear,
      parsedYear: parsed.parsedYear,
      isExactYear: parsed.isExactYear,
      eraId: era.id,
      eraLabel: era.label,
      imageUrl,
      mediaUrl: imageUrl || videoUrl,
      videoUrl,
      order: typeof event.order === 'number' ? event.order : undefined,
    });
  }

  entries.sort((a, b) => {
    const hasYearA = a.parsedYear !== null;
    const hasYearB = b.parsedYear !== null;
    if (hasYearA && !hasYearB) return -1;
    if (!hasYearA && hasYearB) return 1;

    if (a.parsedYear !== null && b.parsedYear !== null && a.parsedYear !== b.parsedYear) {
      return a.parsedYear - b.parsedYear;
    }

    if (a.order !== undefined && b.order !== undefined && a.order !== b.order) {
      return a.order - b.order;
    }
    if (a.order !== undefined && b.order === undefined) return -1;
    if (a.order === undefined && b.order !== undefined) return 1;

    return a.title.localeCompare(b.title, 'ar');
  });

  return entries;
}

/**
 * Builds the standalone "أرشيف الذاكرة والنجوم" gallery from `"تاريخ النادي"` and `"تيشيرتات الاتحاد"` media items.
 */
export function buildMemoryArchiveEntries(
  media: MediaItem[],
  mediaPlaylists: MediaPlaylist[]
): HistoryTimelineEntry[] {
  const seenIds = new Set<string>();
  const entries: HistoryTimelineEntry[] = [];
  const historyPlaylistIds = resolveHistoryPlaylistIds(mediaPlaylists);
  const jerseysPlaylistIds = resolveJerseysPlaylistIds(mediaPlaylists);

  for (const item of media || []) {
    if (!item?.id) continue;
    const inJerseys = isMediaInHistoryPlaylists(item, jerseysPlaylistIds);
    const inHistory = isMediaInHistoryPlaylists(item, historyPlaylistIds);
    if (!inHistory && !inJerseys) continue;

    const ext = item as MediaItem & {
      hidden?: boolean;
      description?: string;
      desc?: string;
      imageUrl?: string;
      image?: string;
    };
    if (ext.hidden) continue;
    if (seenIds.has(item.id)) continue;
    seenIds.add(item.id);

    const isVideo = item.type === 'video' || (Boolean(item.videoUrl) && !item.type);
    const orderedImages = isVideo ? [] : resolveMediaItemImages(ext);
    const imageUrl = sanitizeUrlCandidate(
      isVideo ? item.thumbnailUrl : orderedImages[0] || item.url,
      item.thumbnailUrl,
      item.url,
      ext.imageUrl,
      ext.image
    );
    const videoUrl = isVideo ? sanitizeUrlCandidate(item.videoUrl, item.url) : '';
    const fullDesc = (ext.description || ext.desc || '').trim();
    const parsed = extractHistoricalDate(null, item.title, fullDesc);
    const era = getEraFromYear(parsed.parsedYear);
    const archiveCategory: 'history' | 'jerseys' = inJerseys ? 'jerseys' : 'history';
    const archiveCategoryLabel = inJerseys ? ITTIHAD_JERSEYS_CATEGORY_TITLE : 'أرشيف الذاكرة والنجوم';

    entries.push({
      uid: `media:${item.id}`,
      sourceId: item.id,
      source: 'media',
      kind: isVideo ? 'video' : 'photo',
      hasPhoto: !isVideo && Boolean(imageUrl),
      hasVideo: isVideo,
      title: (item.title || '').trim() || (inJerseys ? 'تيشيرت نادي الاتحاد السكندري' : 'من ذاكرة نادي الاتحاد السكندري'),
      description: fullDesc,
      shortDescription: summarizeText(fullDesc),
      displayYear: parsed.parsedYear
        ? parsed.displayYear
        : inJerseys
          ? ITTIHAD_JERSEYS_CATEGORY_TITLE
          : 'أرشيف الذاكرة',
      parsedYear: parsed.parsedYear,
      isExactYear: parsed.isExactYear,
      eraId: era.id,
      eraLabel: inJerseys
        ? ITTIHAD_JERSEYS_CATEGORY_TITLE
        : era.id === 'archive'
          ? 'أرشيف الذاكرة والنجوم'
          : era.label,
      imageUrl,
      images: orderedImages,
      mediaUrl: imageUrl || sanitizeUrlCandidate(item.url, item.thumbnailUrl, ext.imageUrl),
      videoUrl,
      mediaSource: item.source,
      archiveCategory,
      archiveCategoryLabel,
      dateIso: item.date,
    });
  }

  entries.sort((a, b) => {
    const hasYearA = a.parsedYear !== null;
    const hasYearB = b.parsedYear !== null;
    if (hasYearA && !hasYearB) return -1;
    if (!hasYearA && hasYearB) return 1;
    if (a.parsedYear !== null && b.parsedYear !== null && a.parsedYear !== b.parsedYear) {
      return a.parsedYear - b.parsedYear;
    }
    const timeA = toTimestamp(a.dateIso);
    const timeB = toTimestamp(b.dateIso);
    if (timeA !== timeB) return timeB - timeA;
    return a.title.localeCompare(b.title, 'ar');
  });

  return entries;
}

export function filterHistoryEntries(
  entries: HistoryTimelineEntry[],
  options: {
    mediaFilter: HistoryMediaFilter;
    eraFilter: EraId | 'all';
    searchQuery: string;
    archiveCategoryFilter?: HistoryArchiveCategoryFilter;
  }
): HistoryTimelineEntry[] {
  const q = normalizeDigits(options.searchQuery || '').trim().toLowerCase();
  const categoryFilter = options.archiveCategoryFilter || 'all';

  return entries.filter((entry) => {
    if (options.mediaFilter === 'photo' && !entry.hasPhoto) return false;
    if (options.mediaFilter === 'video' && !entry.hasVideo) return false;
    if (options.eraFilter !== 'all' && entry.eraId !== options.eraFilter) return false;
    if (categoryFilter !== 'all' && entry.archiveCategory !== categoryFilter) return false;
    if (q) {
      const haystack = normalizeDigits(
        `${entry.displayYear} ${entry.title} ${entry.description} ${entry.eraLabel} ${entry.archiveCategoryLabel || ''}`
      ).toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function groupEntriesByEra(entries: HistoryTimelineEntry[]): TimelineEraGroup[] {
  const byEra = new Map<EraId, HistoryTimelineEntry[]>();
  for (const era of HISTORY_ERAS) {
    byEra.set(era.id, []);
  }
  for (const entry of entries) {
    const bucket = byEra.get(entry.eraId);
    if (bucket) {
      bucket.push(entry);
    }
  }
  return HISTORY_ERAS
    .map((era) => ({ era, items: byEra.get(era.id) || [] }))
    .filter((group) => group.items.length > 0);
}

export function buildScrubberAnchors(entries: HistoryTimelineEntry[]): ScrubberAnchor[] {
  const anchors: ScrubberAnchor[] = [];
  const seenKeys = new Set<string>();

  for (const entry of entries) {
    if (entry.parsedYear !== null) {
      const key = `year:${entry.displayYear}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        anchors.push({
          key,
          label: entry.displayYear,
          targetUid: entry.uid,
          eraId: entry.eraId,
          isYear: true,
        });
      }
    } else {
      const key = `era:${entry.eraId}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        anchors.push({
          key,
          label: entry.eraLabel,
          targetUid: entry.uid,
          eraId: entry.eraId,
          isYear: false,
        });
      }
    }
  }

  return anchors;
}

export function computeHistoryStatsSummary(entries: HistoryTimelineEntry[]): HistoryStatsSummary {
  const eraSet = new Set<EraId>();
  let photosCount = 0;
  let videosCount = 0;
  let oldestYear: number | null = null;

  for (const entry of entries) {
    eraSet.add(entry.eraId);
    if (entry.hasPhoto) photosCount += 1;
    if (entry.hasVideo) videosCount += 1;
    if (entry.parsedYear !== null && (oldestYear === null || entry.parsedYear < oldestYear)) {
      oldestYear = entry.parsedYear;
    }
  }

  return {
    totalItems: entries.length,
    milestonesCount: entries.length,
    photosCount,
    videosCount,
    oldestYear,
    activeErasCount: eraSet.size,
  };
}

export function pickOldestVisualCandidateUrls(
  timelineEntries: HistoryTimelineEntry[],
  stadiums: StadiumItem[],
  archiveEntries: HistoryTimelineEntry[] = [],
  playlists: MediaPlaylist[] = []
): string[] {
  const candidates: string[] = [];
  const pushUnique = (url?: string | null) => {
    const clean = typeof url === 'string' ? url.trim() : '';
    if (clean && !candidates.includes(clean)) {
      candidates.push(clean);
    }
  };

  for (const entry of timelineEntries) {
    if (entry.parsedYear !== null && entry.imageUrl) {
      pushUnique(entry.imageUrl);
    }
  }
  for (const entry of archiveEntries) {
    if (entry.parsedYear !== null && entry.imageUrl) {
      pushUnique(entry.imageUrl);
    }
  }
  for (const entry of timelineEntries) {
    if (entry.imageUrl) pushUnique(entry.imageUrl);
  }

  const visibleStadiums = [...(stadiums || [])]
    .filter((s) => !s.hidden && s.imageUrl)
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
  for (const stadium of visibleStadiums) {
    pushUnique(stadium.imageUrl);
  }

  for (const entry of archiveEntries) {
    if (entry.imageUrl) pushUnique(entry.imageUrl);
  }

  const historyPlaylistIds = resolveHistoryPlaylistIds(playlists);
  for (const pl of playlists || []) {
    if (pl?.id && historyPlaylistIds.has(pl.id)) {
      pushUnique(pl.coverUrl);
    }
  }

  return candidates;
}

export interface VideoPlaybackSpec {
  mode: 'iframe' | 'video' | 'external';
  src: string;
  externalUrl: string;
}

export function resolveHistoryVideoPlayback(
  videoUrl: string,
  source?: MediaItem['source']
): VideoPlaybackSpec {
  const cleaned = extractEmbedSrc(videoUrl).trim();
  if (!cleaned) {
    return { mode: 'external', src: '', externalUrl: '' };
  }

  if (isYouTubeUrl(cleaned)) {
    if (/^https?:\/\/(?:www\.|m\.)?youtube\.com\/embed\//i.test(cleaned)) {
      try {
        const parsed = new URL(cleaned);
        parsed.searchParams.set('autoplay', '1');
        return { mode: 'iframe', src: parsed.href, externalUrl: cleaned };
      } catch {
        // Fallback below
      }
    }
    const id = extractYouTubeId(cleaned);
    if (id) {
      return {
        mode: 'iframe',
        src: `https://www.youtube.com/embed/${id}?autoplay=1&playsinline=1`,
        externalUrl: cleaned,
      };
    }
  }

  if (isFacebookUrl(cleaned)) {
    return {
      mode: 'iframe',
      src: getFacebookEmbedUrl(cleaned, true),
      externalUrl: cleaned,
    };
  }

  if (isTikTokUrl(cleaned)) {
    const embedUrl = getTikTokEmbedUrl(cleaned);
    if (embedUrl.startsWith('https://www.tiktok.com/embed/v2/')) {
      return { mode: 'iframe', src: embedUrl, externalUrl: cleaned };
    }
  }

  if (source === 'embed') {
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return { mode: 'iframe', src: parsed.href, externalUrl: parsed.href };
      }
    } catch {
      return { mode: 'external', src: '', externalUrl: cleaned };
    }
  }

  return { mode: 'video', src: cleaned, externalUrl: cleaned };
}

/**
 * Canonicalizes Arabic/Latin championship names so spelling variants
 * (e.g. كأس مصر vs كاس مصر، البطولة العربية vs البطوله العربيه، extra spaces/diacritics)
 * resolve to the same deduplication key.
 */
export function normalizeClubTitleName(name: string): string {
  return normalizeDigits(name || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // strip tashkeel + tatweel
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\u0621-\u064Aa-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function getClubTitleDedupeKey(title: Pick<ClubTitle, 'name' | 'category'>): string {
  const normalizedName = normalizeClubTitleName(title.name || '');
  const category = (title.category || 'football').trim().toLowerCase();
  return `${category}::${normalizedName}`;
}

function sortTitlesForCanonicalKeep(titles: ClubTitle[]): ClubTitle[] {
  return [...titles].sort((a, b) => {
    // Prefer visible records over hidden ones
    const hiddenDiff = Number(Boolean(a.hidden)) - Number(Boolean(b.hidden));
    if (hiddenDiff !== 0) return hiddenDiff;
    // Prefer higher trophy count
    const countDiff = (Number(b.count) || 0) - (Number(a.count) || 0);
    if (countDiff !== 0) return countDiff;
    // Prefer explicit lower order
    const hasA = typeof a.order === 'number';
    const hasB = typeof b.order === 'number';
    if (hasA && hasB && a.order !== b.order) return (a.order ?? 0) - (b.order ?? 0);
    if (hasA && !hasB) return -1;
    if (!hasA && hasB) return 1;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
}

/**
 * Returns the Firestore document IDs of duplicate `club_titles` records
 * (keeping the best canonical record per normalized category + Arabic name).
 */
export function findDuplicateClubTitleIds(titles: ClubTitle[]): string[] {
  const ordered = sortTitlesForCanonicalKeep((titles || []).filter((t) => Boolean(t?.id)));
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const duplicateIds: string[] = [];

  for (const title of ordered) {
    if (seenIds.has(title.id)) continue;
    seenIds.add(title.id);

    const normalizedName = normalizeClubTitleName(title.name || '');
    if (!normalizedName) continue;

    const key = getClubTitleDedupeKey(title);
    if (seenKeys.has(key)) {
      duplicateIds.push(title.id);
    } else {
      seenKeys.add(key);
    }
  }

  return duplicateIds;
}

/**
 * Deduplicates visible `club_titles` records that share the same normalized sport category + name
 * (e.g. accidental duplicate rows for the same championship), preserving the entry with highest count / lowest order.
 */
export function dedupeClubTitles(titles: ClubTitle[]): ClubTitle[] {
  const visible = (titles || []).filter((t) => Boolean(t?.id) && !t.hidden);
  const ordered = sortTitlesForCanonicalKeep(visible);

  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const deduped: ClubTitle[] = [];

  for (const title of ordered) {
    if (seenIds.has(title.id)) continue;
    seenIds.add(title.id);

    const normalizedName = normalizeClubTitleName(title.name || '');
    const key = getClubTitleDedupeKey(title);
    if (normalizedName && seenKeys.has(key)) continue;
    if (normalizedName) seenKeys.add(key);

    deduped.push(title);
  }

  return deduped;
}
