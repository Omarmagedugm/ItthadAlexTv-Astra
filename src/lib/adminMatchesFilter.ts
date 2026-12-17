import { getMatchSortTimestamp, isMatchTimeTbd, type MatchItem } from '../store';

export type MatchStatusFilter = 'all' | 'live' | 'upcoming' | 'finished';
export type MatchSportFilter = 'all' | 'football' | 'basketball';
export type MatchSortOrder = 'smart' | 'date_desc' | 'date_asc' | 'status';

export function normalizeMatchSport(sport?: string): 'football' | 'basketball' {
  return sport === 'basketball' ? 'basketball' : 'football';
}

export function normalizeMatchStatus(status?: string): 'live' | 'upcoming' | 'finished' {
  if (status === 'live' || status === 'finished' || status === 'upcoming') {
    return status;
  }
  return 'upcoming';
}

function getComparableDateMs(match: MatchItem, tbdFallback: number): number {
  if (isMatchTimeTbd(match)) return tbdFallback;
  const parsed = new Date(match.date).getTime();
  return Number.isNaN(parsed) ? tbdFallback : parsed;
}

const STATUS_PRIORITY: Record<'live' | 'upcoming' | 'finished', number> = {
  live: 0,
  upcoming: 1,
  finished: 2,
};

export function filterAndSortAdminMatches(
  matches: MatchItem[],
  options: {
    search?: string;
    statusFilter?: MatchStatusFilter;
    sportFilter?: MatchSportFilter;
    sortOrder?: MatchSortOrder;
  } = {}
): MatchItem[] {
  const needle = (options.search || '').trim().toLowerCase();
  const statusFilter: MatchStatusFilter = options.statusFilter || 'all';
  const sportFilter: MatchSportFilter = options.sportFilter || 'all';
  const sortOrder: MatchSortOrder = options.sortOrder || 'smart';

  const filtered = (matches || []).filter((item) => {
    if (!item) return false;

    if (statusFilter !== 'all' && normalizeMatchStatus(item.status) !== statusFilter) {
      return false;
    }

    if (sportFilter !== 'all' && normalizeMatchSport(item.sport) !== sportFilter) {
      return false;
    }

    if (needle) {
      const hay = `${item.homeTeam || ''} ${item.awayTeam || ''} ${item.competition || ''} ${item.stadium || ''}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    if (sortOrder === 'date_desc') {
      const timeA = getComparableDateMs(a, Number.NEGATIVE_INFINITY);
      const timeB = getComparableDateMs(b, Number.NEGATIVE_INFINITY);
      if (timeA !== timeB) return timeB - timeA;
      return (a.homeTeam || '').localeCompare(b.homeTeam || '', 'ar');
    }

    if (sortOrder === 'date_asc') {
      const timeA = getComparableDateMs(a, Number.POSITIVE_INFINITY);
      const timeB = getComparableDateMs(b, Number.POSITIVE_INFINITY);
      if (timeA !== timeB) return timeA - timeB;
      return (a.homeTeam || '').localeCompare(b.homeTeam || '', 'ar');
    }

    const statusA = normalizeMatchStatus(a.status);
    const statusB = normalizeMatchStatus(b.status);
    if (STATUS_PRIORITY[statusA] !== STATUS_PRIORITY[statusB]) {
      return STATUS_PRIORITY[statusA] - STATUS_PRIORITY[statusB];
    }

    if (sortOrder === 'status') {
      const timeA = getComparableDateMs(a, Number.NEGATIVE_INFINITY);
      const timeB = getComparableDateMs(b, Number.NEGATIVE_INFINITY);
      if (timeA !== timeB) return timeB - timeA;
      return (a.homeTeam || '').localeCompare(b.homeTeam || '', 'ar');
    }

    // 'smart': live ascending, upcoming nearest first (TBD last), finished newest first
    if (statusA === 'upcoming') {
      const tsA = getMatchSortTimestamp(a);
      const tsB = getMatchSortTimestamp(b);
      if (tsA !== tsB) return tsA - tsB;
    } else if (statusA === 'finished') {
      const timeA = getComparableDateMs(a, Number.NEGATIVE_INFINITY);
      const timeB = getComparableDateMs(b, Number.NEGATIVE_INFINITY);
      if (timeA !== timeB) return timeB - timeA;
    } else {
      const tsA = getMatchSortTimestamp(a);
      const tsB = getMatchSortTimestamp(b);
      if (tsA !== tsB) return tsA - tsB;
    }

    return (a.homeTeam || '').localeCompare(b.homeTeam || '', 'ar');
  });
}

export interface MatchFilterCounts {
  status: Record<MatchStatusFilter, number>;
  sport: Record<MatchSportFilter, number>;
}

export function getMatchFilterCounts(
  matches: MatchItem[],
  options: {
    search?: string;
    statusFilter?: MatchStatusFilter;
    sportFilter?: MatchSportFilter;
  } = {}
): MatchFilterCounts {
  const needle = (options.search || '').trim().toLowerCase();
  const statusFilter = options.statusFilter || 'all';
  const sportFilter = options.sportFilter || 'all';

  const searchFiltered = (matches || []).filter((item) => {
    if (!item) return false;
    if (!needle) return true;
    const hay = `${item.homeTeam || ''} ${item.awayTeam || ''} ${item.competition || ''} ${item.stadium || ''}`.toLowerCase();
    return hay.includes(needle);
  });

  const forStatusCounts =
    sportFilter === 'all'
      ? searchFiltered
      : searchFiltered.filter((m) => normalizeMatchSport(m.sport) === sportFilter);

  const forSportCounts =
    statusFilter === 'all'
      ? searchFiltered
      : searchFiltered.filter((m) => normalizeMatchStatus(m.status) === statusFilter);

  return {
    status: {
      all: forStatusCounts.length,
      live: forStatusCounts.filter((m) => normalizeMatchStatus(m.status) === 'live').length,
      upcoming: forStatusCounts.filter((m) => normalizeMatchStatus(m.status) === 'upcoming').length,
      finished: forStatusCounts.filter((m) => normalizeMatchStatus(m.status) === 'finished').length,
    },
    sport: {
      all: forSportCounts.length,
      football: forSportCounts.filter((m) => normalizeMatchSport(m.sport) === 'football').length,
      basketball: forSportCounts.filter((m) => normalizeMatchSport(m.sport) === 'basketball').length,
    },
  };
}
