import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getMediaItemCoverImage,
  getMediaItemPhotoCount,
  isJerseysPlaylist,
  ITTIHAD_JERSEYS_CATEGORY_TITLE,
  ITTIHAD_JERSEYS_PLAYLIST_ID,
  mergePhotoPlaylistsWithJerseys,
  removeMediaImageAt,
  reorderMediaImages,
  resolveJerseysPlaylistIds,
  resolveMediaItemImages,
  resolveRtlSliderDelta,
  shouldShowPhotoCountBadge,
} from '../src/lib/mediaGallery';
import type { MediaItem, MediaPlaylist } from '../src/store';

test('resolveMediaItemImages preserves ordered list and keeps single-photo backward compatibility', () => {
  const jerseyAlbum: MediaItem = {
    id: 'j1',
    title: 'تيشيرت الاتحاد موسم 1997',
    type: 'photo',
    url: 'https://cdn.example.com/front.webp',
    thumbnailUrl: 'https://cdn.example.com/front.webp',
    images: [
      'https://cdn.example.com/front.webp',
      'https://cdn.example.com/back.webp',
      'https://cdn.example.com/sleeve.webp',
      'https://cdn.example.com/front.webp', // duplicate should be ignored
      '   ',
    ],
    date: '2026-12-10',
    playlistId: ITTIHAD_JERSEYS_PLAYLIST_ID,
  };

  assert.deepEqual(resolveMediaItemImages(jerseyAlbum), [
    'https://cdn.example.com/front.webp',
    'https://cdn.example.com/back.webp',
    'https://cdn.example.com/sleeve.webp',
  ]);
  assert.equal(getMediaItemCoverImage(jerseyAlbum), 'https://cdn.example.com/front.webp');
  assert.equal(getMediaItemPhotoCount(jerseyAlbum), 3);
  assert.equal(shouldShowPhotoCountBadge(jerseyAlbum), true);

  // Legacy single-photo item without `images` array
  const legacyPhoto: MediaItem = {
    id: 'p_legacy',
    title: 'صورة تاريخية قديمة',
    type: 'photo',
    url: 'https://cdn.example.com/old.jpg',
    thumbnailUrl: 'https://cdn.example.com/old-thumb.jpg',
    date: '2025-01-01',
  };

  assert.deepEqual(resolveMediaItemImages(legacyPhoto), ['https://cdn.example.com/old.jpg']);
  assert.equal(getMediaItemCoverImage(legacyPhoto), 'https://cdn.example.com/old.jpg');
  assert.equal(getMediaItemPhotoCount(legacyPhoto), 1);
  assert.equal(shouldShowPhotoCountBadge(legacyPhoto), false);

  // Single-element images array also hides count badge
  const singleElementAlbum = {
    ...legacyPhoto,
    images: ['https://cdn.example.com/only-one.jpg'],
  };
  assert.equal(shouldShowPhotoCountBadge(singleElementAlbum), false);
  assert.deepEqual(resolveMediaItemImages(null), []);
});

test('reorderMediaImages and removeMediaImageAt support cover promotion and safe removals', () => {
  const initial = ['img1.jpg', 'img2.jpg', 'img3.jpg'];

  // Move last photo to index 0 (make cover)
  const promoted = reorderMediaImages(initial, 2, 0);
  assert.deepEqual(promoted, ['img3.jpg', 'img1.jpg', 'img2.jpg']);

  // Invalid indices leave array unchanged
  assert.deepEqual(reorderMediaImages(initial, -1, 1), initial);
  assert.deepEqual(reorderMediaImages(initial, 1, 99), initial);

  // Remove middle image
  const removed = removeMediaImageAt(promoted, 1);
  assert.deepEqual(removed, ['img3.jpg', 'img2.jpg']);
  assert.deepEqual(removeMediaImageAt(removed, 5), removed);
});

test('mergePhotoPlaylistsWithJerseys adds «تيشيرتات الاتحاد» without altering existing categories', () => {
  const existing: MediaPlaylist[] = [
    { id: 'hist_1', title: 'تاريخ النادي', type: 'photo', createdAt: '2026-01-01' },
    { id: 'fb_1', title: 'كرة قدم', type: 'photo', createdAt: '2026-01-01' },
  ];

  const merged = mergePhotoPlaylistsWithJerseys(existing);
  assert.equal(merged.length, 3);
  assert.deepEqual(
    merged.map((p) => p.title),
    ['تاريخ النادي', 'كرة قدم', ITTIHAD_JERSEYS_CATEGORY_TITLE]
  );

  // Avoid duplication when Firestore already stores a jerseys playlist
  const withExistingJerseys: MediaPlaylist[] = [
    ...existing,
    { id: 'custom_jerseys_id', title: 'تيشيرتات الاتحاد', type: 'photo', createdAt: '2026-02-01' },
  ];
  const mergedAgain = mergePhotoPlaylistsWithJerseys(withExistingJerseys);
  assert.equal(mergedAgain.length, 3);
  assert.equal(isJerseysPlaylist(withExistingJerseys[2]), true);

  const ids = resolveJerseysPlaylistIds(withExistingJerseys);
  assert.equal(ids.has('custom_jerseys_id'), true);
  assert.equal(ids.has(ITTIHAD_JERSEYS_PLAYLIST_ID), true);
});

test('resolveRtlSliderDelta maps RTL touch swipe directions accurately', () => {
  // Swiping finger right-to-left (negative dx) moves forward (+1) in RTL sliders
  assert.equal(resolveRtlSliderDelta(-65), 1);
  // Swiping finger left-to-right (positive dx) moves backward (-1) in RTL sliders
  assert.equal(resolveRtlSliderDelta(72), -1);
  // Small unintentional drags within threshold are ignored
  assert.equal(resolveRtlSliderDelta(-20), 0);
  assert.equal(resolveRtlSliderDelta(15), 0);
});
