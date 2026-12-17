import type {
  TeamDataResponse,
  TeamFixture,
  TeamLineupPlayer,
  TeamMatchEvent,
  TeamStandingRow,
  TeamTopScorer,
} from '../src/lib/teamData.js';

/**
 * Server-side data layer for the /team page.
 *
 * Sources (licensed / permitted only):
 * - SportScore free widget API (no key). Requires a visible dofollow
 *   "Powered by SportScore" attribution wherever its data is rendered;
 *   the page renders that link. Slugs are env-configurable in case the
 *   provider renames them.
 * - PitchAPI (primary, richer: lineups/stats/xG). Needs PITCHAPI_API_KEY
 *   in Vercel env; without it this layer reports missing_key and returns
 *   honest empty sections instead of invented data.
 * - Arabic Wikipedia extract (CC BY-SA, attributed on the page).
 *
 * No FotMob, no Google News RSS, no unlicensed scraping.
 * Responses are cached in-memory (15 min) and via CDN headers so visitor
 * count never translates into provider quota usage.
 */

const CACHE_TTL_MS = 15 * 60 * 1000;
const LIVE_CACHE_TTL_MS = 20 * 1000; // live snapshot: poll-friendly, quota-safe
const FETCH_TIMEOUT_MS = 10000;

let cache: { at: number; ttl: number; body: TeamDataResponse } | null = null;

async function fetchJson(url: string, headers: Record<string, string> = {}): Promise<any> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', ...headers },
    });
    if (!response.ok) throw new Error(`http_${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

function asArray(value: unknown): any[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') {
    for (const key of ['data', 'leagues', 'standings', 'table', 'rows', 'groups', 'matches', 'fixtures', 'results', 'items', 'topscorers', 'scorers', 'players']) {
      const nested = (value as any)[key];
      if (Array.isArray(nested)) return nested;
      if (nested && typeof nested === 'object') {
        const deeper = asArray(nested);
        if (deeper.length) return deeper;
      }
    }
  }
  return [];
}

function num(value: unknown): number | undefined {
  const parsed = typeof value === 'string' ? Number(value) : (value as number);
  return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : undefined;
}

function str(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number') return String(value);
  if (value && typeof value === 'object') {
    const named = (value as any).name ?? (value as any).title;
    if (typeof named === 'string' && named.trim()) return named.trim();
  }
  return undefined;
}

function flattenStandingRows(raw: any, depth = 0): any[] {
  if (depth > 4) return [];
  const rows = asArray(raw);
  const flat: any[] = [];
  for (const row of rows) {
    const nested = row?.rows ?? row?.table ?? row?.standings ?? row?.groups ?? row?.teams;
    if (Array.isArray(nested) && nested.length && !(row?.team ?? row?.team_name ?? row?.name)) {
      flat.push(...flattenStandingRows(nested, depth + 1));
    } else if (Array.isArray(nested) && nested.length && row?.points === undefined && row?.pts === undefined) {
      flat.push(...flattenStandingRows(nested, depth + 1));
    } else {
      flat.push(row);
    }
  }
  return flat;
}

function normalizeStandings(raw: any): TeamStandingRow[] {
  return flattenStandingRows(raw)
    .map((row: any) => ({
      position: num(row?.position ?? row?.rank ?? row?.pos ?? row?.place),
      team: str(row?.team ?? row?.team_name ?? row?.name) ?? '',
      logoUrl: str(row?.logo ?? row?.logo_url ?? row?.team_logo ?? row?.badge ?? row?.image ?? row?.team?.logo),
      played: num(row?.played ?? row?.matches_played ?? row?.matches ?? row?.games ?? row?.p),
      won: num(row?.won ?? row?.wins ?? row?.w),
      drawn: num(row?.drawn ?? row?.draws ?? row?.d),
      lost: num(row?.lost ?? row?.losses ?? row?.l),
      goalsFor: num(row?.goals_for ?? row?.gf ?? row?.scored),
      goalsAgainst: num(row?.goals_against ?? row?.ga ?? row?.conceded),
      goalDifference: num(row?.goal_difference ?? row?.goal_diff ?? row?.gd ?? row?.diff),
      points: num(row?.points ?? row?.pts),
      form: str(row?.form),
    }))
    .filter((row) => row.team);
}

function normalizeFixtures(raw: any): TeamFixture[] {
  return asArray(raw)
    .map((match: any, index: number) => ({
      id: str(match?.id ?? match?.slug) ?? `fixture-${index}`,
      homeTeam: str(match?.home_team ?? match?.homeTeam ?? match?.home) ?? '',
      awayTeam: str(match?.away_team ?? match?.awayTeam ?? match?.away) ?? '',
      homeScore: str(match?.home_score ?? match?.score_home ?? match?.homeScore),
      awayScore: str(match?.away_score ?? match?.score_away ?? match?.awayScore),
      date: str(match?.date ?? match?.time_utc ?? match?.kickoff ?? match?.start_time ?? match?.datetime),
      status: str(match?.status),
      competition: str(match?.competition ?? match?.league),
    }))
    .filter((match) => match.homeTeam && match.awayTeam);
}

function normalizeTopScorers(raw: any): TeamTopScorer[] {
  return asArray(raw)
    .map((row: any) => ({
      player: str(row?.player ?? row?.player_name ?? row?.name) ?? '',
      team: str(row?.team ?? row?.team_name),
      goals: num(row?.goals),
      assists: num(row?.assists),
    }))
    .filter((row) => row.player && /ittihad|alexandria|الاتحاد/i.test(row.team ?? ''));
}

async function loadSportScore() {
  const leagueSlug = (process.env.SPORTSCORE_LEAGUE_SLUG || 'egyptian-premier-league').trim();
  const teamSlug = (process.env.SPORTSCORE_TEAM_SLUG || 'ittihad-alexandria-sc').trim();
  const base = 'https://sportscore.com/api/widget';
  const src = 'src=itthadalextv.com';
  const [standingsRaw, teamRaw, scorersRaw] = await Promise.allSettled([
    fetchJson(`${base}/standings/?sport=football&slug=${encodeURIComponent(leagueSlug)}&${src}`),
    fetchJson(`${base}/team/?sport=football&slug=${encodeURIComponent(teamSlug)}&limit=30&${src}`),
    fetchJson(`${base}/topscorers/?sport=football&slug=${encodeURIComponent(leagueSlug)}&limit=20&${src}`),
  ]);
  const standings = standingsRaw.status === 'fulfilled' ? normalizeStandings(standingsRaw.value) : [];
  const fixtures = teamRaw.status === 'fulfilled' ? normalizeFixtures(teamRaw.value) : [];
  const topScorers = scorersRaw.status === 'fulfilled' ? normalizeTopScorers(scorersRaw.value) : [];
  const anyData = standings.length > 0 || fixtures.length > 0 || topScorers.length > 0;
  const metaRaw: any = standingsRaw.status === 'fulfilled' ? standingsRaw.value : {};
  const standingsMeta = {
    season: str(metaRaw?.season ?? metaRaw?.data?.season ?? metaRaw?.league?.season),
    round: str(metaRaw?.round ?? metaRaw?.data?.round ?? metaRaw?.matchday ?? metaRaw?.data?.matchday),
  };
  return {
    standings,
    standingsMeta,
    fixtures,
    topScorers,
    status: anyData
      ? { status: 'ok' as const, message: 'بيانات SportScore محدثة من المصدر.' }
      : { status: 'unavailable' as const, message: 'بيانات SportScore غير متاحة حاليًا.' },
  };
}

function parsePlayers(raw: any): TeamLineupPlayer[] {
  const players: TeamLineupPlayer[] = [];
  for (const item of asArray(raw)) {
    const name = str(item?.name ?? item?.player_name ?? item?.player);
    if (!name) continue;
    players.push({
      name,
      number: num(item?.shirt_number ?? item?.jersey_number ?? item?.number),
      position: str(item?.position ?? item?.position_name ?? item?.role),
      pitchX: num(item?.pitch_x ?? item?.x),
      pitchY: num(item?.pitch_y ?? item?.y),
    });
  }
  return players;
}

function parseLineupSide(side: any): { formation?: string; starters: TeamLineupPlayer[]; bench: TeamLineupPlayer[]; confirmed?: boolean } {
  if (!side || typeof side !== 'object') return { starters: [], bench: [] };
  const starters = parsePlayers(side.starters ?? side.starting_xi ?? side.lineup ?? side.players);
  const bench = parsePlayers(side.bench ?? side.substitutes ?? side.subs);
  return {
    formation: str(side.formation),
    starters,
    bench,
    confirmed: typeof side.confirmed === 'boolean' ? side.confirmed : undefined,
  };
}

const EVENT_TYPES: Record<string, string> = {
  goal: 'goal', penalty_goal: 'goal', own_goal: 'goal',
  yellowcard: 'yellow', yellow_card: 'yellow', yellow: 'yellow',
  redcard: 'red', red_card: 'red', red: 'red',
  substitution: 'sub', sub: 'sub',
};

function parseEvents(raw: any, homeTeam?: string, awayTeam?: string): TeamMatchEvent[] {
  const list = asArray(raw?.events ?? raw?.data?.events ?? raw?.data ?? raw);
  const events: TeamMatchEvent[] = [];
  for (const item of list) {
    const rawType = (str(item?.type ?? item?.event_type ?? item?.kind) ?? '').toLowerCase().replace(/[\s-]/g, '_');
    const type = EVENT_TYPES[rawType];
    if (!type) continue;
    const team = str(item?.team ?? item?.team_name);
    const sideRaw = (str(item?.side ?? item?.home_away) ?? '').toLowerCase();
    const side = sideRaw === 'home' || (team && homeTeam && team === homeTeam)
      ? 'home' as const
      : sideRaw === 'away' || (team && awayTeam && team === awayTeam)
        ? 'away' as const
        : undefined;
    const homeScore = str(item?.home_score ?? item?.score_home);
    const awayScore = str(item?.away_score ?? item?.score_away);
    events.push({
      minute: num(item?.minute ?? item?.time ?? item?.elapsed),
      type,
      player: str(item?.player ?? item?.player_name ?? item?.name),
      subInPlayer: str(item?.sub_in_player ?? item?.player_in ?? item?.substitute),
      side,
      team,
      score: homeScore !== undefined && awayScore !== undefined ? `${homeScore}-${awayScore}` : str(item?.score),
    });
  }
  return events.sort((a, b) => (a.minute ?? 0) - (b.minute ?? 0));
}

function isLiveStatus(status?: string): boolean {
  return /live|started|in.?play|in.?progress|first.?half|second.?half|half.?time/i.test(status ?? '');
}

const STAT_LABELS_AR: Record<string, string> = {
  possession: 'الاستحواذ', 'ball possession': 'الاستحواذ',
  shots: 'التسديدات', 'total shots': 'إجمالي التسديدات',
  'shots on target': 'تسديدات على المرمى', 'shots off target': 'تسديدات خارج المرمى',
  'blocked shots': 'تسديدات محجوبة', corners: 'الركنيات', 'corner kicks': 'الركنيات',
  fouls: 'الأخطاء', offsides: 'التسلل', 'yellow cards': 'بطاقات صفراء',
  'red cards': 'بطاقات حمراء', saves: 'تصديات الحارس', passes: 'التمريرات',
  'accurate passes': 'تمريرات صحيحة', 'pass accuracy': 'دقة التمرير',
  tackles: 'الالتحامات', interceptions: 'قطع الكرات', clearances: 'التشتيت',
  xg: 'الأهداف المتوقعة (xG)', 'expected goals': 'الأهداف المتوقعة (xG)',
  xgot: 'الأهداف المتوقعة على المرمى (xGOT)',
};
function statLabelAr(label: string): string {
  return STAT_LABELS_AR[label.trim().toLowerCase()] ?? label;
}

async function loadPitch() {
  const empty = {
    matches: [] as TeamFixture[],
    matchHomeTeam: undefined as string | undefined,
    matchAwayTeam: undefined as string | undefined,
    matchDate: undefined as string | undefined,
    matchStatus: undefined as string | undefined,
    formation: undefined as string | undefined,
    lineup: [] as TeamLineupPlayer[],
    bench: [] as TeamLineupPlayer[],
    lineupConfirmed: undefined as boolean | undefined,
    lineupSource: undefined as 'live' | 'next' | 'previous' | undefined,
    lineupMatchHomeTeam: undefined as string | undefined,
    lineupMatchAwayTeam: undefined as string | undefined,
    lineupMatchDate: undefined as string | undefined,
    stats: [] as Array<{ label: string; value?: string }>,
    events: [] as TeamMatchEvent[],
    live: { isLive: false } as TeamDataResponse['pitch']['live'],
    standings: [] as TeamStandingRow[],
  };
  const apiKey = (process.env.PITCHAPI_API_KEY || '').trim();
  if (!apiKey) {
    return {
      ...empty,
      status: {
        status: 'missing_key' as const,
        message: 'التشكيل والإحصائيات المتقدمة غير متاحين حاليًا، وسيظهران هنا فور توفرهما.',
      },
    };
  }
  const headers = { 'X-API-KEY': apiKey };
  try {
    const leaguesRaw = await fetchJson('https://api.pitchapi.dev/v1/leagues', headers);
    const leagues = asArray(leaguesRaw?.data ?? leaguesRaw);
    const league = leagues.find((item: any) => {
      const name = (str(item?.name) ?? '').toLowerCase();
      const country = (str(item?.country_code ?? item?.country) ?? '').toLowerCase();
      const slug = (str(item?.slug) ?? '').toLowerCase();
      const isEgypt = ['eg', 'egy', 'egypt'].includes(country) || name.includes('egypt') || slug.includes('egypt');
      return isEgypt && (name.includes('premier') || slug.includes('premier') || name.includes('egypt'));
    }) ?? leagues.find((item: any) => {
      const country = (str(item?.country_code ?? item?.country) ?? '').toLowerCase();
      return ['eg', 'egy', 'egypt'].includes(country);
    });
    if (!league?.id) {
      return { ...empty, status: { status: 'empty' as const, message: 'لم يتم العثور على الدوري المصري في PitchAPI.' } };
    }
    const matchesRaw = await fetchJson(
      `https://api.pitchapi.dev/v1/leagues/${encodeURIComponent(String(league.id))}/matches?status=all`,
      headers,
    );
    const all = normalizeFixtures(matchesRaw?.data ?? matchesRaw);
    const matches = all.filter((match) =>
      /ittihad|alexandria/i.test(`${match.homeTeam} ${match.awayTeam}`),
    );
    // PitchAPI has no table endpoint; build the table from finished results
    // so standings still work when SportScore returns an empty table.
    const table = new Map<string, Required<Omit<TeamStandingRow, 'position' | 'form'>> & { form: string[] }>();
    const ensure = (team: string) => {
      if (!table.has(team)) table.set(team, { team, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, goalDifference: 0, points: 0, form: [] });
      return table.get(team)!;
    };
    const finished = all.filter((m) => m.homeScore !== undefined && m.awayScore !== undefined)
      .sort((a, b) => String(a.date ?? '').localeCompare(String(b.date ?? '')));
    for (const m of finished) {
      const hs = Number(m.homeScore); const as = Number(m.awayScore);
      if (!Number.isFinite(hs) || !Number.isFinite(as)) continue;
      const home = ensure(m.homeTeam); const away = ensure(m.awayTeam);
      home.played++; away.played++;
      home.goalsFor += hs; home.goalsAgainst += as;
      away.goalsFor += as; away.goalsAgainst += hs;
      if (hs > as) { home.won++; home.points += 3; away.lost++; home.form.push('W'); away.form.push('L'); }
      else if (hs < as) { away.won++; away.points += 3; home.lost++; home.form.push('L'); away.form.push('W'); }
      else { home.drawn++; away.drawn++; home.points++; away.points++; home.form.push('D'); away.form.push('D'); }
    }
    const pitchStandings: TeamStandingRow[] = [...table.values()]
      .map((row) => ({ ...row, goalDifference: row.goalsFor - row.goalsAgainst, form: row.form.slice(-5).join('') }))
      .sort((a, b) => b.points - a.points || b.goalDifference - a.goalDifference || b.goalsFor - a.goalsFor || a.team.localeCompare(b.team))
      .map((row, index) => ({ ...row, position: index + 1 }));
    const byDate = [...matches].sort((a, b) => String(a.date ?? '').localeCompare(String(b.date ?? '')));
    const now = Date.now();
    const liveMatch = byDate.find((m) => isLiveStatus(m.status));
    const nextMatch = byDate.find((m) => {
      const t = m.date ? new Date(m.date).getTime() : NaN;
      return !Number.isNaN(t) && t >= now - 3 * 60 * 60 * 1000 && m.homeScore === undefined;
    });
    const latestFinished = [...byDate].reverse().find((m) => m.homeScore !== undefined && m.awayScore !== undefined);
    const focus = liveMatch ?? nextMatch ?? latestFinished;
    let formation: string | undefined;
    let lineup: TeamLineupPlayer[] = [];
    let bench: TeamLineupPlayer[] = [];
    let lineupConfirmed: boolean | undefined;
    let lineupSource: 'live' | 'next' | 'previous' | undefined;
    let lineupMatch = focus;
    const stats: Array<{ label: string; value?: string }> = [];
    let events: TeamMatchEvent[] = [];
    const live: TeamDataResponse['pitch']['live'] = { isLive: Boolean(liveMatch) };
    if (focus) {
      const ittihadIsHome = /ittihad|alexandria/i.test(focus.homeTeam);
      const sideKey = ittihadIsHome ? 'home' : 'away';
      const requests: Array<Promise<any>> = [
        fetchJson(`https://api.pitchapi.dev/v1/matches/${encodeURIComponent(focus.id)}/lineups`, headers),
        fetchJson(`https://api.pitchapi.dev/v1/matches/${encodeURIComponent(focus.id)}/stats`, headers),
        fetchJson(`https://api.pitchapi.dev/v1/matches/${encodeURIComponent(focus.id)}/events`, headers),
      ];
      if (liveMatch) {
        // Official live snapshot: clock, running score, events, team sheets.
        // Free key allows 60 live requests/min; docs say poll >= 10s apart.
        // Our 20s server cache keeps visitor count off the quota.
        requests.push(fetchJson(`https://api.pitchapi.dev/v1/matches/${encodeURIComponent(focus.id)}/live`, headers));
      }
      const [lineupsRaw, statsRaw, eventsRaw, liveRaw] = await Promise.allSettled(requests);
      if (lineupsRaw.status === 'fulfilled') {
        const data = lineupsRaw.value?.data ?? lineupsRaw.value;
        const side = parseLineupSide(data?.[sideKey]);
        formation = side.formation;
        lineup = side.starters;
        bench = side.bench;
        lineupConfirmed = side.confirmed ?? (typeof data?.confirmed === 'boolean' ? data.confirmed : undefined);
      }
      if (statsRaw.status === 'fulfilled') {
        const periods = asArray(statsRaw.value?.data?.periods ?? statsRaw.value?.data ?? statsRaw.value);
        for (const period of periods) {
          for (const group of asArray(period?.groups)) {
            for (const item of asArray(group?.items)) {
              const label = str(item?.name ?? item?.label ?? item?.stat);
              if (label && stats.length < 24) {
                stats.push({ label: statLabelAr(label), value: str(item?.[sideKey]) });
              }
            }
          }
        }
      }
      if (eventsRaw.status === 'fulfilled') {
        events = parseEvents(eventsRaw.value?.data ?? eventsRaw.value, focus.homeTeam, focus.awayTeam);
      }
      if (liveRaw && liveRaw.status === 'fulfilled') {
        const data = liveRaw.value?.data ?? liveRaw.value;
        live.isLive = data?.live !== false;
        live.minute = num(data?.minute ?? data?.clock?.minute ?? data?.elapsed ?? data?.match_elapsed);
        live.homeScore = str(data?.home_score ?? data?.score?.home ?? focus.homeScore);
        live.awayScore = str(data?.away_score ?? data?.score?.away ?? focus.awayScore);
        live.fetchedAt = str(data?.fetched_at);
        live.stale = typeof data?.stale === 'boolean' ? data.stale : undefined;
        const liveEvents = parseEvents(data, focus.homeTeam, focus.awayTeam);
        if (liveEvents.length) events = liveEvents;
        const liveSide = parseLineupSide(data?.lineups?.[sideKey] ?? data?.[sideKey]);
        if (liveSide.starters.length) {
          lineup = liveSide.starters;
          bench = liveSide.bench;
          formation = liveSide.formation ?? formation;
        }
      }
      if (lineup.length) {
        lineupSource = liveMatch ? 'live' : focus === latestFinished ? 'previous' : 'next';
      } else if (latestFinished && latestFinished.id !== focus.id) {
        // No lineup yet for the upcoming match: show Al Ittihad's lineup
        // from the previous finished match until the next/live one appears.
        try {
          const prevRaw = await fetchJson(
            `https://api.pitchapi.dev/v1/matches/${encodeURIComponent(latestFinished.id)}/lineups`,
            headers,
          );
          const prevData = prevRaw?.data ?? prevRaw;
          const prevSideKey = /ittihad|alexandria/i.test(latestFinished.homeTeam) ? 'home' : 'away';
          const prevSide = parseLineupSide(prevData?.[prevSideKey]);
          if (prevSide.starters.length) {
            lineup = prevSide.starters;
            bench = prevSide.bench;
            formation = prevSide.formation;
            lineupConfirmed = prevSide.confirmed ?? (typeof prevData?.confirmed === 'boolean' ? prevData.confirmed : undefined);
            lineupSource = 'previous';
            lineupMatch = latestFinished;
          }
        } catch {
          // Honest empty state on the page; never invent a lineup.
        }
      }
    }
    return {
      matches,
      matchHomeTeam: focus?.homeTeam,
      matchAwayTeam: focus?.awayTeam,
      matchDate: focus?.date,
      matchStatus: focus?.status,
      formation,
      lineup,
      bench,
      lineupConfirmed,
      lineupSource,
      lineupMatchHomeTeam: lineup.length ? lineupMatch?.homeTeam : undefined,
      lineupMatchAwayTeam: lineup.length ? lineupMatch?.awayTeam : undefined,
      lineupMatchDate: lineup.length ? lineupMatch?.date : undefined,
      stats,
      events,
      live,
      standings: pitchStandings,
      status: matches.length
        ? { status: 'ok' as const, message: 'بيانات PitchAPI محدثة من المصدر.' }
        : { status: 'empty' as const, message: 'لا مباريات للاتحاد في بيانات PitchAPI الحالية.' },
    };
  } catch {
    return { ...empty, status: { status: 'unavailable' as const, message: 'PitchAPI غير متاح حاليًا.' } };
  }
}


/**
 * Complementary providers — each covers what it is strongest at:
 * - SportScore: standings, teams, fixtures, competition crests (above).
 * - PitchAPI: Al Ittihad lineups, stats, xG, live events (above).
 * - GOAL API (goal-api.com, not GOAL.com): leagues, fixtures, head-to-head.
 *   Egyptian Premier League coverage is NOT confirmed in official pages
 *   checked, so this only activates with GOAL_API_KEY + verified team IDs
 *   in env, and returns nothing until then.
 * - Highlightly: video highlights. Egypt coverage unconfirmed and free-plan
 *   highlights are restricted to a fixed league list that excludes Egypt,
 *   so this only activates with HIGHLIGHTLY_API_KEY and filters to clips
 *   whose teams actually mention Al Ittihad.
 * - Tifo: no clear official player-ratings provider exists (The TIFO is
 *   alpha, TifoSports is a betting feed). Ratings stay empty behind
 *   TIFO_API_KEY/TIFO_API_URL until a real source is verified — no invented
 *   ratings.
 * - TheSportsDB: crests/artwork, only with THESPORTSDB_API_KEY (commercial
 *   use needs their Small Business plan). FotMob is excluded entirely: no
 *   official API and its terms forbid automated collection.
 */
async function loadExtras() {
  const extras: TeamDataResponse['extras'] = { highlights: [], ratings: [] };
  const sources = {
    goal: { status: 'not_configured' as const, message: 'GOAL للمواجهات المباشرة بانتظار مفتاح وتأكيد تغطية الدوري المصري.' },
    highlightly: { status: 'not_configured' as const, message: 'Highlightly للهايلايتس بانتظار مفتاح وتأكيد تغطية مصر.' },
    tifo: { status: 'not_configured' as const, message: 'تقييمات اللاعبين غير متاحة من مصدر رسمي مؤكد حاليًا.' },
    thesportsdb: { status: 'not_configured' as const, message: 'شعارات TheSportsDB بانتظار مفتاح وخطة تجارية.' },
  };
  const goalKey = (process.env.GOAL_API_KEY || '').trim();
  const goalIttihadId = (process.env.GOAL_ITTIHAD_TEAM_ID || '').trim();
  const goalOpponentId = (process.env.GOAL_OPPONENT_TEAM_ID || '').trim();
  if (goalKey && goalIttihadId && goalOpponentId) {
    try {
      const raw = await fetchJson(
        `https://api.goal-api.com/v1/h2h/${encodeURIComponent(goalIttihadId)}/${encodeURIComponent(goalOpponentId)}`,
        { Authorization: `Bearer ${goalKey}` },
      );
      const data = raw?.data ?? raw;
      extras.headToHead = {
        opponent: str(data?.team2?.name ?? data?.away_team) ?? 'المنافس',
        played: num(data?.total_matches ?? data?.played ?? data?.matches),
        ittihadWins: num(data?.team1_wins ?? data?.home_wins),
        draws: num(data?.draws),
        opponentWins: num(data?.team2_wins ?? data?.away_wins),
      };
      sources.goal = { status: 'ok' as const, message: 'مواجهات مباشرة من GOAL API.' };
    } catch {
      sources.goal = { status: 'unavailable' as const, message: 'GOAL API غير متاح حاليًا.' };
    }
  }
  const highlightlyKey = (process.env.HIGHLIGHTLY_API_KEY || '').trim();
  if (highlightlyKey) {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const raw = await fetchJson(
        `https://soccer.highlightly.net/highlights?countryCode=EG&date=${today}&limit=20`,
        { 'x-rapidapi-key': highlightlyKey },
      );
      for (const clip of asArray(raw?.data ?? raw)) {
        const home = str(clip?.match?.homeTeam?.name ?? clip?.homeTeam?.name) ?? '';
        const away = str(clip?.match?.awayTeam?.name ?? clip?.awayTeam?.name) ?? '';
        if (!/ittihad|alexandria/i.test(`${home} ${away}`)) continue;
        const url = str(clip?.url ?? clip?.embedUrl ?? clip?.videoUrl);
        if (!url) continue;
        extras.highlights.push({
          title: str(clip?.title) ?? `${home} × ${away}`,
          url,
          thumbnailUrl: str(clip?.thumbnail ?? clip?.thumbnailUrl ?? clip?.imgUrl),
          source: str(clip?.source),
        });
      }
      sources.highlightly = extras.highlights.length
        ? { status: 'ok' as const, message: 'هايلايتس من Highlightly.' }
        : { status: 'empty' as const, message: 'لا هايلايتس للاتحاد في Highlightly حاليًا.' };
    } catch {
      sources.highlightly = { status: 'unavailable' as const, message: 'Highlightly غير متاح حاليًا.' };
    }
  }
  return { extras, sources };
}

async function loadWikipedia() {
  const wikiUrl = 'https://ar.wikipedia.org/wiki/نادي_الاتحاد_السكندري';
  const headers = { 'User-Agent': 'ItthadAlexTv/1.0 (https://itthadalextv.com)' };
  const title = encodeURIComponent('نادي_الاتحاد_السكندري');
  const attempts = [
    async () => str((await fetchJson(`https://ar.wikipedia.org/api/rest_v1/page/summary/${title}`, headers))?.extract),
    async () => {
      const raw = await fetchJson(
        `https://ar.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&exlimit=1&format=json&formatversion=2&titles=${title}`,
        headers,
      );
      return str(raw?.query?.pages?.[0]?.extract);
    },
  ];
  for (const attempt of attempts) {
    try {
      const extract = await attempt();
      if (extract) {
        return {
          wikiExtract: extract.slice(0, 900),
          wikiUrl,
          status: { status: 'ok' as const, message: 'نبذة من ويكيبيديا العربية (CC BY-SA).' },
        };
      }
    } catch { /* try next source, then static fallback */ }
  }
  return {
    wikiExtract: 'نادي الاتحاد السكندري نادٍ رياضي مصري من مدينة الإسكندرية، تأسس عام 1914 ويُلقب بزعيم الثغر، وينافس فريقه الأول لكرة القدم في الدوري المصري الممتاز.',
    wikiUrl,
    status: { status: 'ok' as const, message: 'نبذة مختصرة، والتفاصيل في ويكيبيديا العربية (CC BY-SA).' },
  };
}

export default async function teamDataHandler(req: any, res: any) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'method_not_allowed' });
  }
  if (cache && Date.now() - cache.at < cache.ttl) {
    res.setHeader('Cache-Control', cache.body.pitch.live.isLive
      ? 'public, s-maxage=20, stale-while-revalidate=30'
      : 'public, s-maxage=900, stale-while-revalidate=3600');
    return res.status(200).json(cache.body);
  }
  const [sportscore, pitch, wikipedia, extras] = await Promise.all([
    loadSportScore(),
    loadPitch(),
    loadWikipedia(),
    loadExtras(),
  ]);
  const body: TeamDataResponse = {
    updatedAt: new Date().toISOString(),
    standings: sportscore.standings.length ? sportscore.standings : pitch.standings,
    standingsMeta: sportscore.standingsMeta,
    fixtures: sportscore.fixtures,
    topScorers: sportscore.topScorers,
    wikiExtract: wikipedia.wikiExtract,
    wikiUrl: wikipedia.wikiUrl,
    pitch,
    extras: extras.extras,
    sources: { sportscore: sportscore.status, wikipedia: wikipedia.status, ...extras.sources },
  };
  cache = { at: Date.now(), ttl: pitch.live.isLive ? LIVE_CACHE_TTL_MS : CACHE_TTL_MS, body };
  res.setHeader('Cache-Control', pitch.live.isLive
    ? 'public, s-maxage=20, stale-while-revalidate=30'
    : 'public, s-maxage=900, stale-while-revalidate=3600');
  return res.status(200).json(body);
}
