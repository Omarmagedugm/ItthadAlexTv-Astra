import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPublicVideoSections,
  filterVideosForPublicSection,
  isPhotoMediaItem,
  isVideoMediaItem,
  resolveSelectedVideoSectionKey,
} from '../src/lib/libraryVideoSections';
import type { MediaItem, MediaPlaylist } from '../src/store';

const makePlaylist = (
  id: string,
  title: string,
  type: 'video' | 'photo' = 'video',
  coverUrl = ''
): MediaPlaylist => ({
  id,
  title,
  type,
  coverUrl,
  createdAt: '2026-01-01T00:00:00.000Z',
});

const makeVideo = (id: string, title: string, playlistId?: string): MediaItem => ({
  id,
  title,
  type: 'video',
  url: `https://youtube.com/watch?v=${id}`,
  videoUrl: `https://youtube.com/watch?v=${id}`,
  thumbnailUrl: `https://img.youtube.com/vi/${id}/hqdefault.jpg`,
  date: '2026-12-01',
  playlistId,
});

const makePhoto = (id: string, title: string, playlistId?: string): MediaItem => ({
  id,
  title,
  type: 'photo',
  url: `https://example.com/${id}.jpg`,
  thumbnailUrl: `https://example.com/${id}.jpg`,
  date: '2026-12-01',
  playlistId,
});

const ADMIN_PLAYLISTS: MediaPlaylist[] = [
  makePlaylist('pl_full', 'مباريات كاملة', 'video'),
  makePlaylist('pl_shatby', 'برنامج ابن الشاطبي', 'video'),
  makePlaylist('pl_fans', 'جماهير', 'video'),
  makePlaylist('pl_highlights', 'ملخصات وأهداف', 'video'),
  makePlaylist('pl_podcast', 'بودكاست اتحاداوي', 'video'),
  makePlaylist('pl_bab1', 'برنامج باب 1', 'video'),
  // These playlists are marked as photo in Admin, yet have videos filed under them
  makePlaylist('pl_football', 'كرة قدم', 'photo'),
  makePlaylist('pl_basketball', 'كرة سلة', 'photo'),
  makePlaylist('pl_transfers', 'تعاقدات', 'photo'),
  makePlaylist('pl_history', 'تاريخ النادي', 'photo'),
];

test('buildPublicVideoSections outputs exact 5 sections in required order when تاريخ النادي has no videos', () => {
  const media: MediaItem[] = [
    makeVideo('v1', 'ملخص كرة قدم', 'pl_football'),
    makeVideo('v2', 'رييل السلة ١٩٩٥', 'pl_basketball'),
    makeVideo('v3', 'تشجيع الجماهير', 'pl_fans'),
    makeVideo('v4', 'مباراة كاملة', 'pl_full'),
    makeVideo('v5', 'حلقة باب 1', 'pl_bab1'),
    makeVideo('v6', 'حلقة ابن الشاطبي', 'pl_shatby'),
    makeVideo('v7', 'حلقة بودكاست', 'pl_podcast'),
    makeVideo('v8', 'هدف قديم', 'pl_highlights'),
    makeVideo('v9', 'صفقة جديدة', 'pl_transfers'),
    makePhoto('p1', 'صورة تاريخية', 'pl_history'),
    makePhoto('p2', 'صورة كرة سلة', 'pl_basketball'),
  ];

  const sections = buildPublicVideoSections(media, ADMIN_PLAYLISTS);

  assert.deepEqual(
    sections.map((s) => s.title),
    ['كرة قدم', 'كرة سلة', 'جماهير', 'مباريات كاملة', 'برامج']
  );

  // Real video counts only (never counting photos)
  assert.deepEqual(
    sections.map((s) => s.count),
    [1, 1, 1, 1, 3]
  );

  // Public chips must NOT include ملخصات وأهداف, تعاقدات, or individual program sub-playlists
  const titles = new Set(sections.map((s) => s.title));
  assert.equal(titles.has('ملخصات وأهداف'), false);
  assert.equal(titles.has('تعاقدات'), false);
  assert.equal(titles.has('برنامج باب 1'), false);
  assert.equal(titles.has('برنامج ابن الشاطبي'), false);
  assert.equal(titles.has('بودكاست اتحاداوي'), false);
});

test('buildPublicVideoSections appends تاريخ النادي after برامج when history playlist has videos', () => {
  const media: MediaItem[] = [
    makeVideo('v1', 'فيديو تاريخي ١٩٧٤', 'pl_history'),
    makePhoto('p1', 'صورة تاريخية', 'pl_history'),
  ];

  const sections = buildPublicVideoSections(media, ADMIN_PLAYLISTS);
  assert.deepEqual(
    sections.map((s) => s.title),
    ['كرة قدم', 'كرة سلة', 'جماهير', 'مباريات كاملة', 'برامج', 'تاريخ النادي']
  );
  const historySection = sections.find((s) => s.key === 'history');
  assert.ok(historySection);
  assert.equal(historySection.count, 1);
  assert.deepEqual(historySection.videos.map((v) => v.id), ['v1']);
});

test('filterVideosForPublicSection includes all videos under جميع الفيديوهات and aggregates برامج', () => {
  const media: MediaItem[] = [
    makeVideo('v_fb', 'هدف الاتحاد', 'pl_football'),
    makeVideo('v_bb', 'بطولة العرب للسلة 1995', 'pl_basketball'),
    makeVideo('v_bab1', 'باب 1', 'pl_bab1'),
    makeVideo('v_shatby', 'ابن الشاطبي', 'pl_shatby'),
    makeVideo('v_pod', 'بودكاست', 'pl_podcast'),
    makeVideo('v_hl', 'ملخص', 'pl_highlights'),
    makeVideo('v_tr', 'تعاقد', 'pl_transfers'),
    makePhoto('p_bb', 'صورة سلة', 'pl_basketball'),
  ];

  const videoItems = media.filter(isVideoMediaItem);
  const photoItems = media.filter(isPhotoMediaItem);
  assert.equal(videoItems.length, 7);
  assert.equal(photoItems.length, 1);

  const sections = buildPublicVideoSections(videoItems, ADMIN_PLAYLISTS);

  // "جميع الفيديوهات" (null selection) includes every video, including كرة قدم, كرة سلة, ملخصات وأهداف, تعاقدات
  const allVideos = filterVideosForPublicSection(videoItems, null, sections, '');
  assert.equal(allVideos.length, 7);

  // "كرة سلة" shows basketball videos
  const basketballVideos = filterVideosForPublicSection(videoItems, 'basketball', sections, '');
  assert.deepEqual(basketballVideos.map((v) => v.id), ['v_bb']);

  // "برامج" aggregates all three program playlists
  const programVideos = filterVideosForPublicSection(videoItems, 'programs', sections, '');
  assert.deepEqual(programVideos.map((v) => v.id), ['v_bab1', 'v_shatby', 'v_pod']);

  // Deep link to an individual program admin playlist ID resolves to "برامج"
  assert.equal(resolveSelectedVideoSectionKey('pl_shatby', sections), 'programs');
  const deepLinkedPrograms = filterVideosForPublicSection(videoItems, 'pl_shatby', sections, '');
  assert.deepEqual(deepLinkedPrograms.map((v) => v.id), ['v_bab1', 'v_shatby', 'v_pod']);
});

test('strict media type separation guarantees zero overlap between photos and videos', () => {
  const items: MediaItem[] = [
    makeVideo('v1', 'فيديو عادي'),
    makePhoto('p1', 'صورة عادية'),
    { id: 'v2', title: 'فيديو برابط فقط', type: '' as any, url: '', videoUrl: 'https://youtu.be/abc', thumbnailUrl: '', date: '' },
    { id: 'p2', title: 'صورة بدون فيديو', type: 'image' as any, url: 'https://example.com/a.jpg', thumbnailUrl: '', date: '' },
  ];

  const videos = items.filter(isVideoMediaItem);
  const photos = items.filter(isPhotoMediaItem);

  assert.deepEqual(videos.map((v) => v.id), ['v1', 'v2']);
  assert.deepEqual(photos.map((p) => p.id), ['p1', 'p2']);
});
