export interface TeamStandingRow {
  position?: number;
  team: string;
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

export interface TeamSourceStatus {
  status: 'ok' | 'missing_key' | 'unavailable' | 'empty';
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
    lineupHome: string[];
    lineupAway: string[];
    lineupConfirmed?: boolean;
    stats: Array<{ label: string; home?: string; away?: string }>;
    standings?: TeamStandingRow[];
  };
  sources: {
    sportscore: TeamSourceStatus;
    wikipedia: TeamSourceStatus;
  };
}

export async function fetchTeamData(signal?: AbortSignal): Promise<TeamDataResponse> {
  const response = await fetch('/api/team', { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`team_api_${response.status}`);
  return (await response.json()) as TeamDataResponse;
}
