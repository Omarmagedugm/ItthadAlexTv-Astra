import test from 'node:test';
import assert from 'node:assert/strict';
import type { MatchItem } from '../src/store';
import {
  filterAndSortAdminMatches,
  getMatchFilterCounts,
  normalizeMatchSport,
} from '../src/lib/adminMatchesFilter';

const sampleMatches: MatchItem[] = [
  {
    id: 'm-finished-old',
    homeTeam: 'الاتحاد السكندري',
    awayTeam: 'سموحة',
    homeLogo: '',
    awayLogo: '',
    homeScore: '2',
    awayScore: '1',
    date: '2026-12-01T17:00:00.000Z',
    status: 'finished',
    competition: 'الدوري المصري',
    sport: 'football',
  },
  {
    id: 'm-finished-new',
    homeTeam: 'الاتحاد السكندري',
    awayTeam: 'الأهلي',
    homeLogo: '',
    awayLogo: '',
    homeScore: '82',
    awayScore: '79',
    date: '2026-12-10T19:00:00.000Z',
    status: 'finished',
    competition: 'دوري السلة',
    sport: 'basketball',
  },
  {
    id: 'm-upcoming-later',
    homeTeam: 'الزمالك',
    awayTeam: 'الاتحاد السكندري',
    homeLogo: '',
    awayLogo: '',
    homeScore: '0',
    awayScore: '0',
    date: '2026-12-28T18:00:00.000Z',
    status: 'upcoming',
    competition: 'الدوري المصري',
    sport: 'football',
  },
  {
    id: 'm-upcoming-soon',
    homeTeam: 'الاتحاد السكندري',
    awayTeam: 'سبورتنج',
    homeLogo: '',
    awayLogo: '',
    homeScore: '0',
    awayScore: '0',
    date: '2026-12-19T18:00:00.000Z',
    status: 'upcoming',
    competition: 'دوري السلة',
    sport: 'basketball',
  },
  {
    id: 'm-upcoming-tbd',
    homeTeam: 'الاتحاد السكندري',
    awayTeam: 'الجزيرة',
    homeLogo: '',
    awayLogo: '',
    homeScore: '0',
    awayScore: '0',
    date: '',
    timeTbd: true,
    status: 'upcoming',
    competition: 'كأس مصر',
    sport: 'basketball',
  },
  {
    id: 'm-live-football',
    homeTeam: 'الاتحاد السكندري',
    awayTeam: 'الإسماعيلي',
    homeLogo: '',
    awayLogo: '',
    homeScore: '1',
    awayScore: '0',
    date: '2026-12-17T18:00:00.000Z',
    status: 'live',
    competition: 'الدوري المصري',
    sport: 'football',
  },
];

test('filters matches by status (live, upcoming, finished)', () => {
  assert.deepEqual(
    filterAndSortAdminMatches(sampleMatches, { statusFilter: 'live' }).map((m) => m.id),
    ['m-live-football']
  );
  assert.deepEqual(
    filterAndSortAdminMatches(sampleMatches, { statusFilter: 'finished' }).map((m) => m.id),
    ['m-finished-new', 'm-finished-old']
  );
  assert.deepEqual(
    filterAndSortAdminMatches(sampleMatches, { statusFilter: 'upcoming' }).map((m) => m.id),
    ['m-upcoming-soon', 'm-upcoming-later', 'm-upcoming-tbd']
  );
});

test('filters matches by sport (football vs basketball) and search text', () => {
  const basketballMatches = filterAndSortAdminMatches(sampleMatches, {
    sportFilter: 'basketball',
  });
  assert.equal(basketballMatches.length, 3);
  assert(basketballMatches.every((m) => normalizeMatchSport(m.sport) === 'basketball'));

  const combined = filterAndSortAdminMatches(sampleMatches, {
    statusFilter: 'upcoming',
    sportFilter: 'basketball',
    search: 'سبورتنج',
  });
  assert.deepEqual(
    combined.map((m) => m.id),
    ['m-upcoming-soon']
  );

  // Missing sport defaults to football
  assert.equal(normalizeMatchSport(undefined), 'football');
});

test('sorts matches by smart, date_desc, date_asc, and status orders', () => {
  assert.deepEqual(
    filterAndSortAdminMatches(sampleMatches, { sortOrder: 'smart' }).map((m) => m.id),
    [
      'm-live-football',
      'm-upcoming-soon',
      'm-upcoming-later',
      'm-upcoming-tbd',
      'm-finished-new',
      'm-finished-old',
    ]
  );

  assert.deepEqual(
    filterAndSortAdminMatches(sampleMatches, { sortOrder: 'date_desc' }).map((m) => m.id),
    [
      'm-upcoming-later',
      'm-upcoming-soon',
      'm-live-football',
      'm-finished-new',
      'm-finished-old',
      'm-upcoming-tbd',
    ]
  );

  assert.deepEqual(
    filterAndSortAdminMatches(sampleMatches, { sortOrder: 'date_asc' }).map((m) => m.id),
    [
      'm-finished-old',
      'm-finished-new',
      'm-live-football',
      'm-upcoming-soon',
      'm-upcoming-later',
      'm-upcoming-tbd',
    ]
  );

  assert.deepEqual(
    filterAndSortAdminMatches(sampleMatches, { sortOrder: 'status' }).map((m) => m.id),
    [
      'm-live-football',
      'm-upcoming-later',
      'm-upcoming-soon',
      'm-upcoming-tbd',
      'm-finished-new',
      'm-finished-old',
    ]
  );
});

test('getMatchFilterCounts computes accurate cross-filtered counts', () => {
  const countsAll = getMatchFilterCounts(sampleMatches);
  assert.deepEqual(countsAll.status, { all: 6, live: 1, upcoming: 3, finished: 2 });
  assert.deepEqual(countsAll.sport, { all: 6, football: 3, basketball: 3 });

  const countsBasketball = getMatchFilterCounts(sampleMatches, { sportFilter: 'basketball' });
  assert.deepEqual(countsBasketball.status, { all: 3, live: 0, upcoming: 2, finished: 1 });
});
