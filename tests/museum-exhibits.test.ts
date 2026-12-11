import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MUSEUM_CATEGORY_TITLE,
  MUSEUM_ERAS,
  MUSEUM_PLAYLIST_ID,
  buildMuseumExhibits,
  filterMuseumExhibits,
  getMuseumEraLabel,
  isMuseumExhibitItem,
  isMuseumPlaylist,
  mergePlaylistsWithMuseum,
  normalizeMuseumEra,
} from '../src/lib/museumExhibits';
import {
  ITTIHAD_JERSEYS_CATEGORY_TITLE,
  ITTIHAD_JERSEYS_PLAYLIST_ID,
} from '../src/lib/mediaGallery';
import type { MediaItem, MediaPlaylist } from '../src/store';

test('normalizeMuseumEra resolves Arabic and English decade keys accurately', () => {
  assert.equal(MUSEUM_ERAS.length, 5);
  assert.equal(normalizeMuseumEra('seventies'), 'seventies');
  assert.equal(normalizeMuseumEra('السبعينات'), 'seventies');
  assert.equal(normalizeMuseumEra('السبعينيات'), 'seventies');
  assert.equal(normalizeMuseumEra('1980s'), 'eighties');
  assert.equal(normalizeMuseumEra('التسعينات'), 'nineties');
  assert.equal(normalizeMuseumEra('الألفينات'), 'twothousands');
  assert.equal(normalizeMuseumEra('حديث'), 'modern');
  assert.equal(normalizeMuseumEra('unknown'), '');
  assert.equal(getMuseumEraLabel('nineties'), 'التسعينات');
});

test('mergePlaylistsWithMuseum preserves all existing categories and adds متحف الاتحاد once', () => {
  const existing: MediaPlaylist[] = [
    { id: 'hist_1', title: 'تاريخ النادي', type: 'photo', createdAt: '2026-01-01' },
    { id: ITTIHAD_JERSEYS_PLAYLIST_ID, title: ITTIHAD_JERSEYS_CATEGORY_TITLE, type: 'photo', createdAt: '2026-01-02' },
  ];

  const merged = mergePlaylistsWithMuseum(existing);
  assert.equal(merged.length, 3);
  assert.deepEqual(
    merged.map((p) => p.title),
    ['تاريخ النادي', ITTIHAD_JERSEYS_CATEGORY_TITLE, MUSEUM_CATEGORY_TITLE]
  );

  // Already has custom museum playlist -> should not duplicate
  const withCustomMuseum: MediaPlaylist[] = [
    ...existing,
    { id: 'custom_museum', title: 'متحف الاتحاد', type: 'photo', createdAt: '2026-01-03' },
  ];
  const mergedNoDup = mergePlaylistsWithMuseum(withCustomMuseum);
  assert.equal(mergedNoDup.length, 3);
  assert.equal(isMuseumPlaylist(withCustomMuseum[2]), true);
});

test('buildMuseumExhibits handles single/multi-photo items, hides non-museum & video items, and preserves cover', () => {
  const playlists: MediaPlaylist[] = [
    { id: 'hist_1', title: 'تاريخ النادي', type: 'photo', createdAt: '2026-01-01' },
    { id: ITTIHAD_JERSEYS_PLAYLIST_ID, title: ITTIHAD_JERSEYS_CATEGORY_TITLE, type: 'photo', createdAt: '2026-01-01' },
    { id: MUSEUM_PLAYLIST_ID, title: MUSEUM_CATEGORY_TITLE, type: 'photo', createdAt: '2026-01-01' },
  ];

  const items: (MediaItem & { hidden?: boolean })[] = [
    {
      id: 'ex_multi_90s',
      title: 'تيشيرت الاتحاد الأساسي 1995',
      type: 'photo',
      url: 'https://cdn.example.com/j95-1.webp',
      thumbnailUrl: 'https://cdn.example.com/j95-1.webp',
      images: [
        'https://cdn.example.com/j95-1.webp',
        'https://cdn.example.com/j95-2.webp',
        'https://cdn.example.com/j95-3.webp',
      ],
      playlistId: ITTIHAD_JERSEYS_PLAYLIST_ID,
      era: 'nineties',
      season: '1994 – 1995',
      story: 'قميص التتويج بروح الشاطبي الخالصة.',
      date: '2026-02-01',
    },
    {
      id: 'ex_single_no_era',
      title: 'بطاقة نادرة من الأرشيف',
      type: 'photo',
      url: 'https://cdn.example.com/legacy-card.jpg',
      thumbnailUrl: 'https://cdn.example.com/legacy-card.jpg',
      playlistId: MUSEUM_PLAYLIST_ID,
      date: '2026-03-01',
    },
    {
      id: 'ex_explicit_flag',
      title: 'كأس تاريخي',
      type: 'photo',
      url: 'https://cdn.example.com/trophy.webp',
      thumbnailUrl: 'https://cdn.example.com/trophy.webp',
      playlistId: 'hist_1',
      era: 'السبعينات',
      season: '1976',
      isMuseumExhibit: true,
      date: '2026-01-01',
    },
    {
      id: 'non_museum_photo',
      title: 'صورة عادية',
      type: 'photo',
      url: 'https://cdn.example.com/regular.jpg',
      thumbnailUrl: 'https://cdn.example.com/regular.jpg',
      playlistId: 'hist_1',
      date: '2026-01-01',
    },
    {
      id: 'video_ignored',
      title: 'فيديو هدف',
      type: 'video',
      url: 'https://youtube.com/watch?v=123',
      videoUrl: 'https://youtube.com/watch?v=123',
      thumbnailUrl: 'https://cdn.example.com/v.jpg',
      playlistId: MUSEUM_PLAYLIST_ID,
      date: '2026-01-01',
    },
    {
      id: 'hidden_ignored',
      title: 'مقتنى مخفي',
      type: 'photo',
      url: 'https://cdn.example.com/hidden.jpg',
      thumbnailUrl: 'https://cdn.example.com/hidden.jpg',
      playlistId: MUSEUM_PLAYLIST_ID,
      hidden: true,
      date: '2026-01-01',
    },
  ];

  assert.equal(isMuseumExhibitItem(items[0], playlists), true);
  assert.equal(isMuseumExhibitItem(items[2], playlists), true);
  assert.equal(isMuseumExhibitItem(items[3], playlists), false);
  assert.equal(isMuseumExhibitItem(items[4], playlists), false);
  assert.equal(isMuseumExhibitItem(items[5], playlists), false);

  const exhibits = buildMuseumExhibits(items, playlists);
  // Chronological era order: seventies first, then nineties, then items without an era
  assert.deepEqual(
    exhibits.map((e) => e.id),
    ['ex_explicit_flag', 'ex_multi_90s', 'ex_single_no_era']
  );

  assert.equal(exhibits[1].coverUrl, 'https://cdn.example.com/j95-1.webp');
  assert.equal(exhibits[1].photoCount, 3);
  assert.equal(exhibits[1].categoryLabel, ITTIHAD_JERSEYS_CATEGORY_TITLE);
  assert.equal(exhibits[1].eraLabel, 'التسعينات');

  // Legacy single-photo exhibit keeps 1-photo list
  assert.deepEqual(exhibits[2].images, ['https://cdn.example.com/legacy-card.jpg']);
  assert.equal(exhibits[2].eraId, '');

  // Filter: 'all' keeps exhibit without an era; specific era excludes it
  assert.equal(filterMuseumExhibits(exhibits, { era: 'all' }).length, 3);
  assert.deepEqual(
    filterMuseumExhibits(exhibits, { era: 'seventies' }).map((e) => e.id),
    ['ex_explicit_flag']
  );
  assert.deepEqual(
    filterMuseumExhibits(exhibits, { era: 'all', searchQuery: 'الشاطبي' }).map((e) => e.id),
    ['ex_multi_90s']
  );
});
