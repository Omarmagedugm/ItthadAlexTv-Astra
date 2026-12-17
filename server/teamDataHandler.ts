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
    for (const key of ['data', 'standings', 'table', 'rows', 'matches', 'fixtures', 'results', 'items', 'topscorers', 'scorers', 'players']) {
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

function normalizeStandings(raw: any): TeamStandingRow[] {
  return asArray(raw)
    .map((row: any) => ({
      position: num(row?.position ?? row?.rank ?? row?.pos ?? row?.place),
      team: str(row?.team ?? row?.team_name ?? row?.name) ?? '',
      played: num(row?.played ?? row?.matches ?? row?.games ?? row?.p),
      won: num(row?.won ?? row?.wins ?? row?.w),
      drawn: num(row?.drawn ?? row?.draws ?? row?.d),
      lost: num(row?.lost ?? row?.losses ?? row?.l),
      goalsFor: num(row?.goals_for ?? row?.gf ?? row?.scored),
      goalsAgainst: num(row?.goals_against ?? row?.ga ?? row?.conceded),
      goalDifference: num(row?.goal_difference ?? row?.gd ?? row?.diff),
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
  return {
    standings,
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
      if (name && (value.position !== undefined || value.number !== undefined || value.player !== undefined)) {
        names.push(name);
        return;
      }
      Object.values(value).forEach(visit);
    }
  };
  visit(side);
  return [...new Set(names)];
}

async function loadPitch() {
  const empty = {
    matches: [] as TeamFixture[],
    lineupHome: [] as string[],
    lineupAway: [] as string[],
    lineupConfirmed: undefined as boolean | undefined,
    stats: [] as Array<{ label: string; home?: string; away?: string }>,
  };
  const apiKey = (process.env.PITCHAPI_API_KEY || '').trim();
  if (!apiKey) {
    return {
      ...empty,
      status: {
        status: 'missing_key' as const,
        message: 'التشكيلات والإحصائيات المتقدمة (xG) بانتظار إضافة مفتاح PitchAPI المجاني في متغيرات بيئة Vercel.',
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
      return name.includes('egypt') || country === 'eg' || country === 'egypt';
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
    const latestFinished = [...matches].reverse().find((match) => match.homeScore !== undefined);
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
                stats.push({ label, home: str(item?.home), away: str(item?.away) });
              }
            }
          }
        }
      }
    }
    return {
      matches,
      lineupHome,
      lineupAway,
      lineupConfirmed,
      stats,
      status: matches.length
        ? { status: 'ok' as const, message: 'بيانات PitchAPI محدثة من المصدر.' }
        : { status: 'empty' as const, message: 'لا مباريات للاتحاد في بيانات PitchAPI الحالية.' },
    };
  } catch {
    return { ...empty, status: { status: 'unavailable' as const, message: 'PitchAPI غير متاح حاليًا.' } };
  }
}

async function loadWikipedia() {
  try {
    const title = encodeURIComponent('نادي_الاتحاد_السكندري');
    const raw = await fetchJson(
      `https://ar.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&format=json&origin=*&titles=${title}`,
      { 'User-Agent': 'ItthadAlexTv/1.0 (https://itthadalextv.com)' },
    );
    const pages = raw?.query?.pages ?? {};
    const page: any = Object.values(pages)[0];
    const extract = str(page?.extract);
    return {
      wikiExtract: extract ? extract.slice(0, 900) : undefined,
      wikiUrl: 'https://ar.wikipedia.org/wiki/نادي_الاتحاد_السكندري',
      status: extract
        ? { status: 'ok' as const, message: 'نبذة من ويكيبيديا العربية (CC BY-SA).' }
        : { status: 'empty' as const, message: 'لا نبذة متاحة من ويكيبيديا حاليًا.' },
    };
  } catch {
    return {
      wikiExtract: undefined,
      wikiUrl: 'https://ar.wikipedia.org/wiki/نادي_الاتحاد_السكندري',
      status: { status: 'unavailable' as const, message: 'ويكيبيديا غير متاحة حاليًا.' },
    };
  }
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
    standings: sportscore.standings,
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
