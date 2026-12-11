import type { MediaItem, MediaPlaylist } from '../store';
import {
  ITTIHAD_JERSEYS_CATEGORY_TITLE,
  normalizeGalleryCategoryTitle,
  resolveJerseysPlaylistIds,
  resolveMediaItemImages,
} from './mediaGallery';

export const MUSEUM_PLAYLIST_ID = 'pl_ittihad_museum';
export const MUSEUM_CATEGORY_TITLE = 'متحف الاتحاد';

export type MuseumEraId =
  | 'seventies'
  | 'eighties'
  | 'nineties'
  | 'twothousands'
  | 'modern';

export type MuseumEraFilter = 'all' | MuseumEraId;

export interface MuseumEraMeta {
  id: MuseumEraId;
  label: string;
  rangeLabel: string;
}

export const MUSEUM_ERAS: readonly MuseumEraMeta[] = [
  { id: 'seventies', label: 'السبعينات', rangeLabel: '1970 – 1979' },
  { id: 'eighties', label: 'الثمانينات', rangeLabel: '1980 – 1989' },
  { id: 'nineties', label: 'التسعينات', rangeLabel: '1990 – 1999' },
  { id: 'twothousands', label: 'الألفينات', rangeLabel: '2000 – 2015' },
  { id: 'modern', label: 'حديث', rangeLabel: '2016 – اليوم' },
] as const;

const ERA_ORDER: Record<MuseumEraId, number> = {
  seventies: 0,
  eighties: 1,
  nineties: 2,
  twothousands: 3,
  modern: 4,
};

export function normalizeMuseumEra(raw?: string | null): MuseumEraId | '' {
  const cleaned = normalizeGalleryCategoryTitle(raw);
  if (!cleaned) return '';

  if (
    cleaned === 'seventies' ||
    cleaned === '1970s' ||
    cleaned === '70s' ||
    cleaned === 'السبعينات' ||
    cleaned === 'السبعينيات' ||
    cleaned === 'سبعينات'
  ) {
    return 'seventies';
  }
  if (
    cleaned === 'eighties' ||
    cleaned === '1980s' ||
    cleaned === '80s' ||
    cleaned === 'الثمانينات' ||
    cleaned === 'الثمانينيات' ||
    cleaned === 'ثمانينات'
  ) {
    return 'eighties';
  }
  if (
    cleaned === 'nineties' ||
    cleaned === '1990s' ||
    cleaned === '90s' ||
    cleaned === 'التسعينات' ||
    cleaned === 'التسعينيات' ||
    cleaned === 'تسعينات'
  ) {
    return 'nineties';
  }
  if (
    cleaned === 'twothousands' ||
    cleaned === '2000s' ||
    cleaned === 'الالفينات' ||
    cleaned === 'الالفينيات' ||
    cleaned === 'الفينات'
  ) {
    return 'twothousands';
  }
  if (
    cleaned === 'modern' ||
    cleaned === 'حديث' ||
    cleaned === 'الحديث' ||
    cleaned === 'العصر الحديث' ||
    cleaned === 'معاصر'
  ) {
    return 'modern';
  }

  return '';
}

export function getMuseumEraLabel(eraId?: string | null): string {
  const normalized = normalizeMuseumEra(eraId);
  if (!normalized) return '';
  return MUSEUM_ERAS.find((e) => e.id === normalized)?.label || '';
}

export function isMuseumPlaylist(
  playlist?: { id?: string | null; title?: string | null } | null
): boolean {
  if (!playlist) return false;
  if (playlist.id === MUSEUM_PLAYLIST_ID) return true;
  const normalized = normalizeGalleryCategoryTitle(playlist.title);
  return (
    normalized === normalizeGalleryCategoryTitle(MUSEUM_CATEGORY_TITLE) ||
    normalized === 'متحف نادي الاتحاد' ||
    normalized === 'متحف زعيم الثغر'
  );
}

export function resolveMuseumPlaylistIds(playlists: MediaPlaylist[] = []): Set<string> {
  const ids = new Set<string>([MUSEUM_PLAYLIST_ID]);
  for (const playlist of playlists) {
    if (!playlist?.id) continue;
    if (isMuseumPlaylist(playlist)) {
      ids.add(playlist.id);
    }
  }
  return ids;
}

/**
 * Ensures both «متحف الاتحاد» and «تيشيرتات الاتحاد» exist in playlist options
 * without modifying or deleting any existing category.
 */
export function mergePlaylistsWithMuseum(
  playlists: MediaPlaylist[] = []
): MediaPlaylist[] {
  const existing = Array.isArray(playlists) ? [...playlists] : [];
  const hasMuseum = existing.some((p) => isMuseumPlaylist(p));
  if (!hasMuseum) {
    existing.push({
      id: MUSEUM_PLAYLIST_ID,
      title: MUSEUM_CATEGORY_TITLE,
      description: 'مقتنيات وتيشيرتات نادي الاتحاد السكندري عبر العصور',
      type: 'photo',
      createdAt: '',
    });
  }
  return existing;
}

export interface MuseumExhibit {
  id: string;
  title: string;
  images: string[];
  coverUrl: string;
  photoCount: number;
  season: string;
  eraId: MuseumEraId | '';
  eraLabel: string;
  story: string;
  categoryLabel: string;
  dateIso?: string;
  isJersey: boolean;
}

export function isMuseumExhibitItem(
  item: MediaItem,
  playlists: MediaPlaylist[] = []
): boolean {
  if (!item?.id) return false;
  const ext = item as MediaItem & { hidden?: boolean };
  if (ext.hidden) return false;

  const isVideo = item.type === 'video' || (Boolean(item.videoUrl) && item.type !== 'photo');
  if (isVideo) return false;

  const museumIds = resolveMuseumPlaylistIds(playlists);
  const jerseysIds = resolveJerseysPlaylistIds(playlists);
  const pid = item.playlistId || '';

  return Boolean(item.isMuseumExhibit) || museumIds.has(pid) || jerseysIds.has(pid);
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

export function buildMuseumExhibits(
  media: MediaItem[] = [],
  playlists: MediaPlaylist[] = []
): MuseumExhibit[] {
  const jerseysIds = resolveJerseysPlaylistIds(playlists);
  const playlistMap = new Map<string, MediaPlaylist>();
  for (const p of playlists || []) {
    if (p?.id) playlistMap.set(p.id, p);
  }

  const seen = new Set<string>();
  const exhibits: MuseumExhibit[] = [];

  for (const item of media || []) {
    if (!isMuseumExhibitItem(item, playlists)) continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);

    const images = resolveMediaItemImages(item);
    const coverUrl = images[0] || '';
    const eraId = normalizeMuseumEra(item.era);
    const eraLabel = getMuseumEraLabel(eraId);
    const season = typeof item.season === 'string' ? item.season.trim() : '';
    const story =
      (typeof item.story === 'string' ? item.story.trim() : '') ||
      (typeof item.description === 'string' ? item.description.trim() : '');
    const isJersey = Boolean(item.playlistId && jerseysIds.has(item.playlistId));
    const matchedPlaylist = item.playlistId ? playlistMap.get(item.playlistId) : undefined;
    const categoryLabel = isJersey
      ? ITTIHAD_JERSEYS_CATEGORY_TITLE
      : matchedPlaylist?.title || MUSEUM_CATEGORY_TITLE;

    exhibits.push({
      id: item.id,
      title: (item.title || '').trim() || MUSEUM_CATEGORY_TITLE,
      images,
      coverUrl,
      photoCount: images.length,
      season,
      eraId,
      eraLabel,
      story,
      categoryLabel,
      dateIso: item.date || item.createdAt,
      isJersey,
    });
  }

  exhibits.sort((a, b) => {
    const hasEraA = Boolean(a.eraId);
    const hasEraB = Boolean(b.eraId);
    if (hasEraA && !hasEraB) return -1;
    if (!hasEraA && hasEraB) return 1;
    if (a.eraId && b.eraId && a.eraId !== b.eraId) {
      return ERA_ORDER[a.eraId] - ERA_ORDER[b.eraId];
    }
    const tsA = toTimestamp(a.dateIso);
    const tsB = toTimestamp(b.dateIso);
    if (tsA !== tsB) return tsB - tsA;
    return a.title.localeCompare(b.title, 'ar');
  });

  return exhibits;
}

export function filterMuseumExhibits(
  exhibits: MuseumExhibit[],
  options: { era?: MuseumEraFilter; searchQuery?: string } = {}
): MuseumExhibit[] {
  const era = options.era || 'all';
  const q = String(options.searchQuery || '').trim().toLowerCase();

  return exhibits.filter((exhibit) => {
    if (era !== 'all' && exhibit.eraId !== era) return false;
    if (q) {
      const haystack = `${exhibit.title} ${exhibit.season} ${exhibit.eraLabel} ${exhibit.story} ${exhibit.categoryLabel}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}
