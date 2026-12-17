import type {
  TeamDataResponse,
  TeamFixture,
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
const FETCH_TIMEOUT_MS = 10000;

let cache: { at: number; body: TeamDataResponse } | null = null;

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
    .filter((row) => row.player);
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

function extractPlayerNames(side: any): string[] {
  const names: string[] = [];
  const visit = (value: any) => {
    if (!value || names.length >= 30) return;
    if (Array.isArray(value)) return value.forEach(visit);
    if (typeof value === 'object') {
      const name = str(value.player_name ?? value.player ?? value.name);
      if (name && (value.position !== undefined || value.number !== undefined || value.shirt_number !== undefined || value.jersey_number !== undefined || value.player !== undefined || value.player_id !== undefined)) {
        names.push(name);
        return;
      }
      Object.values(value).forEach(visit);
    }
  };
  visit(side);
  return [...new Set(names)];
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
    lineupHome: [] as string[],
    lineupAway: [] as string[],
    lineupConfirmed: undefined as boolean | undefined,
    stats: [] as Array<{ label: string; home?: string; away?: string }>,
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
    const latestFinished = [...matches].filter((match) => match.homeScore !== undefined && match.awayScore !== undefined).sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')))[0];
    let lineupHome: string[] = [];
    let lineupAway: string[] = [];
    let lineupConfirmed: boolean | undefined;
    const stats: Array<{ label: string; home?: string; away?: string }> = [];
    if (latestFinished) {
      const [lineupsRaw, statsRaw] = await Promise.allSettled([
        fetchJson(`https://api.pitchapi.dev/v1/matches/${encodeURIComponent(latestFinished.id)}/lineups`, headers),
        fetchJson(`https://api.pitchapi.dev/v1/matches/${encodeURIComponent(latestFinished.id)}/stats`, headers),
      ]);
      if (lineupsRaw.status === 'fulfilled') {
        const data = lineupsRaw.value?.data ?? lineupsRaw.value;
        lineupHome = extractPlayerNames(data?.home);
        lineupAway = extractPlayerNames(data?.away);
        if (typeof data?.confirmed === 'boolean') lineupConfirmed = data.confirmed;
        if (typeof data?.home?.confirmed === 'boolean') lineupConfirmed = data.home.confirmed;
      }
      if (statsRaw.status === 'fulfilled') {
        const periods = asArray(statsRaw.value?.data?.periods ?? statsRaw.value?.data ?? statsRaw.value);
        for (const period of periods) {
          for (const group of asArray(period?.groups)) {
            for (const item of asArray(group?.items)) {
              const label = str(item?.name ?? item?.label ?? item?.stat);
              if (label && stats.length < 24) {
                stats.push({ label: statLabelAr(label), home: str(item?.home), away: str(item?.away) });
              }
            }
          }
        }
      }
    }
    return {
      matches,
      matchHomeTeam: latestFinished?.homeTeam,
      matchAwayTeam: latestFinished?.awayTeam,
      matchDate: latestFinished?.date,
      lineupHome,
      lineupAway,
      lineupConfirmed,
      stats,
      standings: pitchStandings,
      status: matches.length
        ? { status: 'ok' as const, message: 'بيانات PitchAPI محدثة من المصدر.' }
        : { status: 'empty' as const, message: 'لا مباريات للاتحاد في بيانات PitchAPI الحالية.' },
    };
  } catch {
    return { ...empty, status: { status: 'unavailable' as const, message: 'PitchAPI غير متاح حاليًا.' } };
  }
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
  res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600');
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) {
    return res.status(200).json(cache.body);
  }
  const [sportscore, pitch, wikipedia] = await Promise.all([
    loadSportScore(),
    loadPitch(),
    loadWikipedia(),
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
    sources: { sportscore: sportscore.status, wikipedia: wikipedia.status },
  };
  cache = { at: Date.now(), body };
  return res.status(200).json(body);
}
