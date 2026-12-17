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

export interface TeamFixture {
  id: string;
  homeTeam: string;
  awayTeam: string;
  homeScore?: string;
  awayScore?: string;
  date?: string;
  status?: string;
  competition?: string;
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
  standings: TeamStandingRow[];
  fixtures: TeamFixture[];
  topScorers: TeamTopScorer[];
  wikiExtract?: string;
  wikiUrl?: string;
  standingsMeta?: { season?: string; round?: string };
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
