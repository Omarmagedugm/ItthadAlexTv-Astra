import type { MediaItem, MediaPlaylist } from '../store';

export type PublicVideoSectionKey =
  | 'football'
  | 'basketball'
  | 'fans'
  | 'full_matches'
  | 'programs'
  | 'history';

export interface PublicVideoSection {
  key: PublicVideoSectionKey;
  title: string;
  playlistIds: Set<string>;
  matchedPlaylists: MediaPlaylist[];
  videos: MediaItem[];
  count: number;
  coverUrl: string;
}

const HISTORY_FALLBACK_PLAYLIST_ID = 'pl_history';

export function normalizeMediaTitle(value?: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\s+/g, ' ');
}

export function isVideoMediaItem(item?: Partial<MediaItem> | null): boolean {
  if (!item) return false;
  const rawType = String((item as { type?: unknown }).type || '').trim().toLowerCase();
  if (rawType === 'video' || rawType === 'videos') return true;
  if (rawType === 'photo' || rawType === 'image' || rawType === 'photos') return false;
  return typeof item.videoUrl === 'string' && item.videoUrl.trim().length > 0;
}

export function isPhotoMediaItem(item?: Partial<MediaItem> | null): boolean {
  if (!item) return false;
  return !isVideoMediaItem(item);
}

export function isMediaInPlaylistIds(item: MediaItem, playlistIds: Set<string>): boolean {
  if (playlistIds.size === 0) return false;
  if (item.playlistId && playlistIds.has(item.playlistId)) return true;
  const maybeMulti = (item as MediaItem & { playlistIds?: unknown }).playlistIds;
  if (Array.isArray(maybeMulti)) {
    return maybeMulti.some((pid) => typeof pid === 'string' && playlistIds.has(pid));
  }
  return false;
}

interface SectionDefinition {
  key: PublicVideoSectionKey;
  title: string;
  onlyIfHasVideos?: boolean;
  matchesPlaylist: (playlist: MediaPlaylist, normalizedTitle: string) => boolean;
}

const SECTION_DEFINITIONS: SectionDefinition[] = [
  {
    key: 'football',
    title: 'كرة قدم',
    matchesPlaylist: (_p, title) => title === 'كرة قدم' || title === 'كرة القدم',
  },
  {
    key: 'basketball',
    title: 'كرة سلة',
    matchesPlaylist: (_p, title) => title === 'كرة سلة' || title === 'كرة السلة',
  },
  {
    key: 'fans',
    title: 'جماهير',
    matchesPlaylist: (_p, title) => title === 'جماهير' || title === 'الجماهير',
  },
  {
    key: 'full_matches',
    title: 'مباريات كاملة',
    matchesPlaylist: (_p, title) => title === 'مباريات كاملة' || title === 'المباريات الكاملة',
  },
  {
    key: 'programs',
    title: 'برامج',
    matchesPlaylist: (_p, title) =>
      title === 'برنامج باب 1' ||
      title === 'باب 1' ||
      title === 'برنامج ابن الشاطبي' ||
      title === 'ابن الشاطبي' ||
      title === 'بودكاست اتحاداوي' ||
      title === 'برامج' ||
      title === 'البرامج',
  },
  {
    key: 'history',
    title: 'تاريخ النادي',
    onlyIfHasVideos: true,
    matchesPlaylist: (p, title) =>
      p.id === HISTORY_FALLBACK_PLAYLIST_ID || title.includes('تاريخ النادي'),
  },
];

export function buildPublicVideoSections(
  media: MediaItem[],
  mediaPlaylists: MediaPlaylist[]
): PublicVideoSection[] {
  const videoItems = (media || []).filter(isVideoMediaItem);
  const playlists = mediaPlaylists || [];

  const sections: PublicVideoSection[] = [];

  for (const def of SECTION_DEFINITIONS) {
    const matchedPlaylists = playlists.filter((playlist) =>
      def.matchesPlaylist(playlist, normalizeMediaTitle(playlist?.title))
    );
    const playlistIds = new Set<string>(
      matchedPlaylists.map((p) => p.id).filter((id): id is string => typeof id === 'string' && id.length > 0)
    );
    if (def.key === 'history' && playlistIds.size === 0) {
      playlistIds.add(HISTORY_FALLBACK_PLAYLIST_ID);
    }

    const seenVideoIds = new Set<string>();
    const sectionVideos = videoItems.filter((item) => {
      if (!isMediaInPlaylistIds(item, playlistIds)) return false;
      if (item.id && seenVideoIds.has(item.id)) return false;
      if (item.id) seenVideoIds.add(item.id);
      return true;
    });

    if (def.onlyIfHasVideos && sectionVideos.length === 0) {
      continue;
    }

    const coverUrl =
      matchedPlaylists.find((p) => p.coverUrl?.trim())?.coverUrl?.trim() ||
      sectionVideos.find((v) => v.thumbnailUrl?.trim())?.thumbnailUrl?.trim() ||
      '';

    sections.push({
      key: def.key,
      title: def.title,
      playlistIds,
      matchedPlaylists,
      videos: sectionVideos,
      count: sectionVideos.length,
      coverUrl,
    });
  }

  return sections;
}

export function resolveSelectedVideoSectionKey(
  selectedPlaylistParam: string | null,
  sections: PublicVideoSection[]
): PublicVideoSectionKey | null {
  if (!selectedPlaylistParam) return null;
  const directMatch = sections.find((section) => section.key === selectedPlaylistParam);
  if (directMatch) return directMatch.key;

  const byPlaylistId = sections.find((section) =>
    section.playlistIds.has(selectedPlaylistParam)
  );
  if (byPlaylistId) return byPlaylistId.key;

  const normalizedParam = normalizeMediaTitle(selectedPlaylistParam);
  const byTitle = sections.find(
    (section) => normalizeMediaTitle(section.title) === normalizedParam
  );
  return byTitle ? byTitle.key : null;
}

export function filterVideosForPublicSection(
  videoItems: MediaItem[],
  selectedPlaylistParam: string | null,
  sections: PublicVideoSection[],
  searchQuery = ''
): MediaItem[] {
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const resolvedKey = resolveSelectedVideoSectionKey(selectedPlaylistParam, sections);
  const activeSection = resolvedKey
    ? sections.find((section) => section.key === resolvedKey) || null
    : null;

  return videoItems.filter((item) => {
    if (activeSection) {
      if (!isMediaInPlaylistIds(item, activeSection.playlistIds)) return false;
    } else if (selectedPlaylistParam) {
      if (item.playlistId !== selectedPlaylistParam) return false;
    }

    if (normalizedQuery) {
      return Boolean(item.title?.toLowerCase().includes(normalizedQuery));
    }
    return true;
  });
}
