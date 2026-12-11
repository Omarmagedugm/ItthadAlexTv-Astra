import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHistoryTimelineEntries,
  buildMemoryArchiveEntries,
  buildScrubberAnchors,
  computeHistoryStatsSummary,
  dedupeClubTitles,
  DEFAULT_HISTORY_SECTION_LABELS,
  extractHistoricalDate,
  FALLBACK_HISTORY_PLAYLIST_ID,
  filterHistoryEntries,
  getEraFromYear,
  groupEntriesByEra,
  pickOldestVisualCandidateUrls,
  resolveHistorySectionLabels,
} from '../src/lib/historyTimeline';
import type { ClubTitle, HistoryEvent, MediaItem, MediaPlaylist, StadiumItem } from '../src/store';

test('extractHistoricalDate parses explicit years, seasons, Arabic digits, and decades without inventing dates', () => {
  assert.deepEqual(extractHistoricalDate('1906', 'تأسيس النادي'), {
    parsedYear: 1906,
    displayYear: '1906',
    isExactYear: true,
  });

  assert.deepEqual(extractHistoricalDate('5 إبريل 1914', 'رفع العلم الأوليمبي'), {
    parsedYear: 1914,
    displayYear: '5 إبريل 1914',
    isExactYear: true,
  });

  assert.deepEqual(extractHistoricalDate(null, 'الاتحاد السكندري وفناربخشة ١٩٢٦'), {
    parsedYear: 1926,
    displayYear: '1926',
    isExactYear: true,
  });

  assert.deepEqual(extractHistoricalDate(null, 'موسم ٧٣/٧٢ بالقاهره'), {
    parsedYear: 1972,
    displayYear: '1972/73',
    isExactYear: true,
  });

  assert.deepEqual(extractHistoricalDate(null, 'نجوم السبعينات'), {
    parsedYear: 1970,
    displayYear: 'السبعينات',
    isExactYear: false,
  });

  // Cleared/empty year without numeric year should not fabricate a year
  assert.deepEqual(extractHistoricalDate('', '100 عام على الميلاد'), {
    parsedYear: null,
    displayYear: 'توثيق تاريخي',
    isExactYear: false,
  });
});

test('getEraFromYear maps chronological eras accurately', () => {
  assert.equal(getEraFromYear(1906).id, 'founding');
  assert.equal(getEraFromYear(1949).id, 'founding');
  assert.equal(getEraFromYear(1972).id, 'golden');
  assert.equal(getEraFromYear(1987).id, 'championships');
  assert.equal(getEraFromYear(2014).id, 'modern');
  assert.equal(getEraFromYear(null).id, 'archive');
});

test('buildHistoryTimelineEntries builds timeline strictly from club_timeline with photos, videos, and zero duplicates', () => {
  const events: HistoryEvent[] = [
    {
      id: 'e2',
      year: '2014',
      title: 'مئوية سيد البلد',
      desc: 'احتفالية المئوية',
      videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      imageUrl: '/centennial.jpg',
    },
    {
      id: 'e1',
      year: '1906',
      title: 'تأسيس النادي',
      desc: 'البداية في رأس التين',
      imageUrl: '/founding.jpg',
    },
    {
      id: 'e_no_date',
      year: '',
      title: 'ذكرى خالدة',
      desc: 'حدث تاريخي بدون سنة محددة',
    },
    { id: 'e_dup', year: '1914', title: 'رفع العلم', desc: '' },
    { id: 'e_dup', year: '1914', title: 'رفع العلم', desc: '' },
    { id: 'e_hidden', year: '1999', title: 'مخفي', desc: '', hidden: true },
  ];

  const entries = buildHistoryTimelineEntries(events);
  assert.equal(entries.length, 4);
  assert.deepEqual(
    entries.map((e) => e.uid),
    ['e1', 'e_dup', 'e2', 'e_no_date']
  );

  const summary = computeHistoryStatsSummary(entries);
  assert.equal(summary.totalItems, 4);
  assert.equal(summary.oldestYear, 1906);
  assert.equal(summary.photosCount, 2);
  assert.equal(summary.videosCount, 1);
  assert.equal(summary.activeErasCount, 3);

  assert.equal(
    filterHistoryEntries(entries, { mediaFilter: 'photo', eraFilter: 'all', searchQuery: '' }).length,
    2
  );
  assert.equal(
    filterHistoryEntries(entries, { mediaFilter: 'video', eraFilter: 'all', searchQuery: '' }).length,
    1
  );
  assert.equal(
    filterHistoryEntries(entries, { mediaFilter: 'all', eraFilter: 'founding', searchQuery: '' }).length,
    2
  );

  const groups = groupEntriesByEra(entries);
  assert.deepEqual(
    groups.map((g) => g.era.id),
    ['founding', 'modern', 'archive']
  );

  const anchors = buildScrubberAnchors(entries);
  assert.deepEqual(
    anchors.map((a) => a.label),
    ['1906', '1914', '2014', 'محطات موثقة']
  );

  const stadiums: StadiumItem[] = [
    { id: 's1', name: 'ملعب الشاطبي', type: 'ملعب الشاطبي 1914', desc: '', imageUrl: '/shatby.jpg', order: 0 },
  ];
  const heroCandidates = pickOldestVisualCandidateUrls(entries, stadiums);
  assert.equal(heroCandidates[0], '/founding.jpg');
});

test('resolveHistorySectionLabels preserves custom names and falls back on blank inputs', () => {
  assert.deepEqual(resolveHistorySectionLabels(null), DEFAULT_HISTORY_SECTION_LABELS);

  const customized = resolveHistorySectionLabels({
    heroTitle: 'تاريخ زعيم الثغر',
    titlesTabTitle: 'خزانة الكؤوس',
    archiveTabTitle: 'أرشيف الصور والنوادر',
    presidentsTabTitle: 'رؤساء الاتحاد',
    timelineTabTitle: '   ',
  });
  assert.equal(customized.heroTitle, 'تاريخ زعيم الثغر');
  assert.equal(customized.titlesTabTitle, 'خزانة الكؤوس');
  assert.equal(customized.archiveTabTitle, 'أرشيف الصور والنوادر');
  assert.equal(customized.presidentsTabTitle, 'رؤساء الاتحاد');
  assert.equal(customized.timelineTabTitle, DEFAULT_HISTORY_SECTION_LABELS.timelineTabTitle);
});

test('buildMemoryArchiveEntries keeps archive separate from founding timeline and preserves all media items once', () => {
  const playlists: MediaPlaylist[] = [
    {
      id: FALLBACK_HISTORY_PLAYLIST_ID,
      title: 'تاريخ النادي',
      type: 'photo',
      coverUrl: '/cover.jpg',
      createdAt: '2026-08-09T22:04:02.783Z',
    },
    {
      id: 'other_pl',
      title: 'كرة قدم',
      type: 'photo',
      createdAt: '2026-08-09T22:04:02.783Z',
    },
  ];
  const media: MediaItem[] = [
    {
      id: 'm1',
      title: 'الاتحاد السكندري 1926',
      type: 'photo',
      url: '/1926.jpg',
      thumbnailUrl: '/1926.jpg',
      source: 'upload',
      date: '2026-08-07T10:00:00Z',
      likes: [],
      playlistId: FALLBACK_HISTORY_PLAYLIST_ID,
    },
    {
      id: 'm2',
      title: 'حكاية عادل البابلي',
      type: 'video',
      url: 'https://example.com/v.mp4',
      videoUrl: 'https://example.com/v.mp4',
      thumbnailUrl: '/babli.jpg',
      source: 'upload',
      date: '2026-11-14T10:00:00Z',
      likes: [],
      playlistId: FALLBACK_HISTORY_PLAYLIST_ID,
    },
    {
      id: 'm_ignore',
      title: 'مباراة أخرى',
      type: 'photo',
      url: '/other.jpg',
      thumbnailUrl: '/other.jpg',
      source: 'upload',
      date: '2026-11-14T10:00:00Z',
      likes: [],
      playlistId: 'other_pl',
    },
  ];

  const archive = buildMemoryArchiveEntries(media, playlists);
  assert.equal(archive.length, 2);
  assert.deepEqual(
    archive.map((item) => item.sourceId),
    ['m1', 'm2']
  );
  assert.equal(archive[0].hasPhoto, true);
  assert.deepEqual(archive[0].images, ['/1926.jpg']);
  assert.equal(archive[0].archiveCategory, 'history');
  assert.equal(archive[1].hasVideo, true);

  // Adding a multi-photo jersey item places it under «تيشيرتات الاتحاد» with ordered images
  const mediaWithJersey: MediaItem[] = [
    ...media,
    {
      id: 'm_jersey_1',
      title: 'تيشيرت الاتحاد موسم 1995',
      type: 'photo',
      url: '/jersey-front.webp',
      thumbnailUrl: '/jersey-front.webp',
      images: ['/jersey-front.webp', '/jersey-back.webp', '/jersey-detail.webp'],
      source: 'upload',
      date: '2026-12-10T10:00:00Z',
      likes: [],
      playlistId: 'pl_ittihad_jerseys',
    },
  ];
  const combinedArchive = buildMemoryArchiveEntries(mediaWithJersey, [
    ...playlists,
    { id: 'pl_ittihad_jerseys', title: 'تيشيرتات الاتحاد', type: 'photo', createdAt: '' },
  ]);
  assert.equal(combinedArchive.length, 3);

  const jerseysOnly = filterHistoryEntries(combinedArchive, {
    mediaFilter: 'all',
    eraFilter: 'all',
    searchQuery: '',
    archiveCategoryFilter: 'jerseys',
  });
  assert.equal(jerseysOnly.length, 1);
  assert.equal(jerseysOnly[0].sourceId, 'm_jersey_1');
  assert.deepEqual(jerseysOnly[0].images, [
    '/jersey-front.webp',
    '/jersey-back.webp',
    '/jersey-detail.webp',
  ]);
  assert.equal(jerseysOnly[0].archiveCategoryLabel, 'تيشيرتات الاتحاد');

  const historyOnly = filterHistoryEntries(combinedArchive, {
    mediaFilter: 'all',
    eraFilter: 'all',
    searchQuery: '',
    archiveCategoryFilter: 'history',
  });
  assert.equal(historyOnly.length, 2);
});

test('dedupeClubTitles removes duplicate titles within same category keeping highest count', () => {
  const titles: ClubTitle[] = [
    { id: 't1', name: 'الدوري المرتبط', count: 9, icon: 'award', category: 'basketball', order: 1 },
    { id: 't2', name: 'الدوري المرتبط', count: 10, icon: 'award', category: 'basketball', order: 2 },
    { id: 't3', name: 'كأس مصر', count: 6, icon: 'trophy', category: 'football', order: 0 },
    { id: 't4', name: 'كأس مصر', count: 15, icon: 'trophy', category: 'basketball', order: 0 },
    { id: 't5', name: 'مخفي', count: 99, icon: 'trophy', category: 'football', hidden: true },
  ];

  const deduped = dedupeClubTitles(titles);
  assert.equal(deduped.length, 3);
  assert.deepEqual(
    deduped.map((t) => `${t.category}:${t.name}:${t.count}`),
    ['basketball:كأس مصر:15', 'basketball:الدوري المرتبط:10', 'football:كأس مصر:6']
  );
});
