export interface TeamStandingRow {
  position?: number;
  team: string;
  logoUrl?: string;
  played?: number;
  won?: number;
  drawn?: number;
  lost?: number;
  goalsFor?: number;
  goalsAgainst?: number;
  goalDifference?: number;
  points?: number;
  form?: string;
}

export type NormalizedMatchStatus = 'not_started' | 'live' | 'finished';

export interface TeamFixture {
  id: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo?: string;
  awayLogo?: string;
  homeSlug?: string;
  awaySlug?: string;
  homeScore?: string;
  awayScore?: string;
  date?: string;
  status?: string;
  statusText?: string;
  statusNormalized?: NormalizedMatchStatus;
  statusTextAr?: string;
  liveMinute?: number;
  competition?: string;
  competitionLogo?: string;
  competitionSlug?: string;
  country?: string;
  countryLogo?: string;
  url?: string;
  source?: 'sportscore' | 'pitch' | 'app';
}

export type TeamPlayerPosition = 'goalkeeper' | 'defender' | 'midfielder' | 'forward' | 'other';

export interface TeamPlayer {
  id: string;
  slug: string;
  name: string;
  englishName?: string;
  jerseyNumber?: number;
  position: TeamPlayerPosition;
  positionLabelAr: string;
  positionCode?: string;
  photoUrl?: string;
  profileUrl?: string;
  country?: string;
  countryLogo?: string;
  age?: number;
  heightCm?: number;
  order?: number;
  createdAt?: string;
  updatedAt?: string;
  needsReview?: boolean;
  mergedSlugs?: string[];
}

export interface TeamMeta {
  name: string;
  slug?: string;
  logo?: string;
  country?: string;
  countryLogo?: string;
  url?: string;
}

export interface TeamCacheMeta {
  source: 'fresh' | 'memory' | 'firestore' | 'stale_firestore' | 'stale_memory' | 'unavailable';
  isStale: boolean;
  lastSyncedAt?: string;
  nextSyncAt?: string;
  upstreamUpdatedAt?: string;
  syncIntervalHours: number;
  notice?: string;
}

export interface TeamTopScorer {
  player: string;
  team?: string;
  goals?: number;
  assists?: number;
}

export interface TeamLineupPlayer {
  name: string;
  number?: number;
  position?: string;
  pitchX?: number;
  pitchY?: number;
}

export interface TeamMatchEvent {
  minute?: number;
  type: string;
  player?: string;
  subInPlayer?: string;
  side?: 'home' | 'away';
  team?: string;
  score?: string;
}

export interface TeamHighlight {
  title: string;
  url: string;
  thumbnailUrl?: string;
  source?: string;
}

export interface TeamSourceStatus {
  status: 'ok' | 'missing_key' | 'unavailable' | 'empty' | 'not_configured';
  message: string;
}

export interface TeamDataResponse {
  updatedAt: string;
  teamMeta?: TeamMeta | null;
  players: TeamPlayer[];
  playerStats?: {
    rawPlayerCount: number;
    normalizedPlayerCount: number;
    duplicatesRemoved: number;
    needsReviewCount: number;
  };
  cacheMeta?: TeamCacheMeta;
  standings: TeamStandingRow[];
  fixtures: TeamFixture[];
  topScorers: TeamTopScorer[];
  wikiExtract?: string;
  wikiUrl?: string;
  standingsMeta?: {
    season?: string;
    round?: string;
    competition?: string;
    competitionLogo?: string;
  };
  pitch: {
    status: TeamSourceStatus;
    matches: TeamFixture[];
    matchHomeTeam?: string;
    matchAwayTeam?: string;
    matchDate?: string;
    matchStatus?: string;
    formation?: string;
    lineup: TeamLineupPlayer[];
    bench: TeamLineupPlayer[];
    lineupConfirmed?: boolean;
    lineupSource?: 'live' | 'next' | 'previous';
    lineupMatchHomeTeam?: string;
    lineupMatchAwayTeam?: string;
    lineupMatchDate?: string;
    stats: Array<{ label: string; value?: string }>;
    events: TeamMatchEvent[];
    live: {
      isLive: boolean;
      minute?: number;
      homeScore?: string;
      awayScore?: string;
      fetchedAt?: string;
      stale?: boolean;
    };
    standings?: TeamStandingRow[];
  };
  extras: {
    highlights: TeamHighlight[];
    headToHead?: { opponent: string; played?: number; ittihadWins?: number; draws?: number; opponentWins?: number };
    ratings: Array<{ player: string; rating: number }>;
  };
  sources: {
    sportscore: TeamSourceStatus;
    wikipedia: TeamSourceStatus;
    goal: TeamSourceStatus;
    highlightly: TeamSourceStatus;
    tifo: TeamSourceStatus;
    thesportsdb: TeamSourceStatus;
  };
}

export async function fetchTeamData(signal?: AbortSignal): Promise<TeamDataResponse> {
  const response = await fetch('/api/team', { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`team_api_${response.status}`);
  return (await response.json()) as TeamDataResponse;
}

export async function fetchTeamStandings(signal?: AbortSignal): Promise<Pick<TeamDataResponse, 'standings' | 'standingsMeta' | 'cacheMeta'>> {
  const response = await fetch('/api/team?view=standings', { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`team_api_${response.status}`);
  return response.json();
}

export async function fetchTeamMatch(id: string, signal?: AbortSignal) {
  const response = await fetch(`/api/team?view=match&id=${encodeURIComponent(id)}`, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`match_api_${response.status}`);
  return (await response.json()) as import('./sportscoreMatch').SportScoreMatchDetail;
}
