import type { MediaItem, MediaPlaylist } from '../store';

export const ITTIHAD_JERSEYS_PLAYLIST_ID = 'pl_ittihad_jerseys';
export const ITTIHAD_JERSEYS_CATEGORY_TITLE = 'تيشيرتات الاتحاد';

function cleanUrl(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Normalizes Arabic category/playlist names for reliable matching
 * across minor Alef/Teh Marbuta/whitespace variations.
 */
export function normalizeGalleryCategoryTitle(value?: string | null): string {
  return String(value || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function isJerseysPlaylist(
  playlist?: { id?: string | null; title?: string | null } | null
): boolean {
  if (!playlist) return false;
  if (playlist.id === ITTIHAD_JERSEYS_PLAYLIST_ID) return true;
  const normalized = normalizeGalleryCategoryTitle(playlist.title);
  return (
    normalized === normalizeGalleryCategoryTitle(ITTIHAD_JERSEYS_CATEGORY_TITLE) ||
    normalized === 'تيشيرتات نادي الاتحاد' ||
    normalized === 'قمصان الاتحاد'
  );
}

export function resolveJerseysPlaylistIds(playlists: MediaPlaylist[] = []): Set<string> {
  const ids = new Set<string>([ITTIHAD_JERSEYS_PLAYLIST_ID]);
  for (const playlist of playlists) {
    if (!playlist?.id) continue;
    if (isJerseysPlaylist(playlist)) {
      ids.add(playlist.id);
    }
  }
  return ids;
}

/**
 * Ensures «تيشيرتات الاتحاد» is always available in photo categories / admin picker
 * without renaming or removing any existing playlist.
 */
export function mergePhotoPlaylistsWithJerseys(
  playlists: MediaPlaylist[] = []
): MediaPlaylist[] {
  const existing = Array.isArray(playlists) ? playlists : [];
  const hasJerseys = existing.some((p) => isJerseysPlaylist(p));
  if (hasJerseys) return existing;

  return [
    ...existing,
    {
      id: ITTIHAD_JERSEYS_PLAYLIST_ID,
      title: ITTIHAD_JERSEYS_CATEGORY_TITLE,
      description: 'ألبوم تيشيرتات نادي الاتحاد السكندري عبر التاريخ',
      type: 'photo',
      createdAt: '',
    },
  ];
}

export type MediaItemLike = Partial<MediaItem> & {
  imageUrl?: string;
  image?: string;
  images?: unknown;
};

/**
 * Resolves an ordered, deduplicated list of image URLs for any gallery item.
 * Keeps backward compatibility with legacy single-photo items (`url` / `thumbnailUrl` only).
 */
export function resolveMediaItemImages(item?: MediaItemLike | null): string[] {
  if (!item) return [];

  const ordered: string[] = [];
  const seen = new Set<string>();
  const pushUnique = (raw: unknown) => {
    const url = cleanUrl(raw);
    if (!url || seen.has(url)) return;
    seen.add(url);
    ordered.push(url);
  };

  if (Array.isArray(item.images)) {
    for (const img of item.images) {
      pushUnique(img);
    }
  }

  if (ordered.length > 0) {
    return ordered;
  }

  // Backward-compatible single-image resolution
  const fallbackCover =
    cleanUrl(item.url) ||
    cleanUrl(item.thumbnailUrl) ||
    cleanUrl(item.imageUrl) ||
    cleanUrl(item.image);

  if (fallbackCover) {
    ordered.push(fallbackCover);
  }

  return ordered;
}

/**
 * Returns the cover image (always the first image in the ordered list).
 */
export function getMediaItemCoverImage(item?: MediaItemLike | null): string {
  const images = resolveMediaItemImages(item);
  if (images.length > 0) return images[0];
  return (
    cleanUrl(item?.thumbnailUrl) ||
    cleanUrl(item?.url) ||
    cleanUrl(item?.imageUrl) ||
    cleanUrl(item?.image)
  );
}

export function getMediaItemPhotoCount(item?: MediaItemLike | null): number {
  return resolveMediaItemImages(item).length;
}

export function shouldShowPhotoCountBadge(item?: MediaItemLike | null): boolean {
  return getMediaItemPhotoCount(item) > 1;
}

/**
 * Pure list manipulation helpers used by the Admin multi-image editor.
 */
export function reorderMediaImages(
  images: string[],
  fromIndex: number,
  toIndex: number
): string[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= images.length ||
    toIndex >= images.length ||
    fromIndex === toIndex
  ) {
    return [...images];
  }
  const next = [...images];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function removeMediaImageAt(images: string[], index: number): string[] {
  if (index < 0 || index >= images.length) return [...images];
  return images.filter((_, idx) => idx !== index);
}

/**
 * Maps RTL swipe delta / arrow keys cleanly for Arabic galleries:
 * Swiping finger right-to-left (dx < 0) or pressing ArrowLeft advances to the next slide (+1).
 */
export function resolveRtlSliderDelta(dx: number, threshold = 40): 1 | -1 | 0 {
  if (Math.abs(dx) <= threshold) return 0;
  return dx < 0 ? 1 : -1;
}
