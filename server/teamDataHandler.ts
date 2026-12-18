import type {
  TeamDataResponse,
  TeamTopScorer,
} from '../src/lib/teamData.js';
import {
  SPORTSCORE_SYNC_INTERVAL_MS,
  SPORTSCORE_TEAM_CACHE_DOC,
  buildSportScoreSnapshot,
  stripUndefinedDeep,
  type SportScoreSnapshot,
} from '../src/lib/sportscoreNormalize.js';
import { getAdminDatabase } from './firebaseAdmin.js';
import { emptySportScorePitch, normalizeSportScoreDetail, normalizeSportScoreMatchFull, selectSportScoreMatches, type SportScoreMatchDetail } from '../src/lib/sportscoreMatch.js';

/**
 * Server-side data layer for the /team page.
 *
 * Sources (licensed / permitted only):
 * - SportScore free widget API (no key). Requires a visible dofollow
 *   "Powered by SportScore" attribution wherever its data is rendered;
 *   the page renders that link. Slugs are env-configurable in case the
 *   provider renames them.
 *   Synced at most once every 6 hours, deduplicated with an in-flight mutex,
 *   and persisted to Firestore (`settings/sportscore_team_cache`) so the
 *   last successful snapshot survives restarts and upstream outages.
 * - Arabic Wikipedia extract (CC BY-SA, attributed on the page).
 *
 * Never called directly from client UI.
 */

const AUX_CACHE_TTL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10000;

let sportscoreMemoryCache: { at: number; snapshot: SportScoreSnapshot } | null = null;
let sportscoreSyncInFlight: Promise<SportScoreSnapshot | null> | null = null;
let firestoreReadAttemptedAt = 0;
let firestoreAvailable = true;

let auxCache: {
  at: number;
  ttl: number;
  pitch: TeamDataResponse['pitch'];
  wikipedia: { wikiExtract: string; wikiUrl: string; status: TeamDataResponse['sources']['wikipedia'] };
  extras: TeamDataResponse['extras'];
  extraSources: Pick<TeamDataResponse['sources'], 'goal' | 'highlightly' | 'tifo' | 'thesportsdb'>;
} | null = null;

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
    for (const key of ['data', 'tables', 'leagues', 'standings', 'table', 'rows', 'groups', 'matches', 'fixtures', 'results', 'items', 'topscorers', 'scorers', 'squad', 'players']) {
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

function isFreshSnapshot(snapshot: SportScoreSnapshot | null | undefined, now = Date.now()): boolean {
  if (!snapshot?.syncedAt) return false;
  const syncedMs = Date.parse(snapshot.syncedAt);
  if (Number.isNaN(syncedMs)) return false;
  return now - syncedMs < SPORTSCORE_SYNC_INTERVAL_MS;
}

function isValidSnapshot(snapshot: unknown): snapshot is SportScoreSnapshot {
  if (!snapshot || typeof snapshot !== 'object') return false;
  const s = snapshot as SportScoreSnapshot;
  if (!Array.isArray(s.players) || !Array.isArray(s.fixtures) || !Array.isArray(s.standings)) return false;
  return s.players.length > 0 || s.fixtures.length > 0 || s.standings.length > 0;
}

async function readSportScoreFromFirestore(): Promise<SportScoreSnapshot | null> {
  // Back off for 5 minutes if Admin SDK previously failed in an unprivileged environment
  if (!firestoreAvailable && Date.now() - firestoreReadAttemptedAt < 5 * 60 * 1000) {
    return null;
  }
  firestoreReadAttemptedAt = Date.now();
  try {
    const db = getAdminDatabase();
    const doc = await db.doc(SPORTSCORE_TEAM_CACHE_DOC).get();
    firestoreAvailable = true;
    if (!doc.exists) return null;
    const data = doc.data();
    return isValidSnapshot(data) ? data : null;
  } catch (err: any) {
    firestoreAvailable = false;
    console.warn('[TeamData] Unable to read SportScore cache from Firestore:', err?.code || err?.message || 'unknown_error');
    return null;
  }
}

async function writeSportScoreToFirestore(snapshot: SportScoreSnapshot): Promise<boolean> {
  if (!firestoreAvailable && Date.now() - firestoreReadAttemptedAt < 5 * 60 * 1000) {
    return false;
  }
  try {
    const db = getAdminDatabase();
    const clean = stripUndefinedDeep(snapshot);
    await db.doc(SPORTSCORE_TEAM_CACHE_DOC).set(clean);
    firestoreAvailable = true;
    return true;
  } catch (err: any) {
    firestoreAvailable = false;
    console.warn('[TeamData] Unable to persist SportScore cache to Firestore:', err?.code || err?.message || 'unknown_error');
    return false;
  }
}

async function fetchFreshSportScoreSnapshot(): Promise<SportScoreSnapshot | null> {
  const leagueSlug = 'egyptian-premier-league';
  const teamSlug = 'ittihad-alexandria-sc';
  const base = 'https://sportscore.com/api/widget';
  const src = 'src=itthadalextv.com';

  const [teamRaw, standingsRaw, scorersRaw] = await Promise.allSettled([
    fetchJson(`${base}/team/?sport=football&slug=${encodeURIComponent(teamSlug)}&limit=30&${src}`),
    fetchJson(`${base}/standings/?sport=football&slug=${encodeURIComponent(leagueSlug)}&${src}`),
    fetchJson(`${base}/topscorers/?sport=football&slug=${encodeURIComponent(leagueSlug)}&limit=20&${src}`),
  ]);

  const teamValue = teamRaw.status === 'fulfilled' ? teamRaw.value : null;
  const standingsValue = standingsRaw.status === 'fulfilled' ? standingsRaw.value : null;
  const topScorers = scorersRaw.status === 'fulfilled' ? normalizeTopScorers(scorersRaw.value) : [];

  if (!teamValue && !standingsValue && topScorers.length === 0) {
    return null;
  }

  const snapshot = buildSportScoreSnapshot({
    teamRaw: teamValue,
    standingsRaw: standingsValue,
    topScorers,
    syncedAt: new Date().toISOString(),
    source: 'fresh',
  });

  if (!isValidSnapshot(snapshot)) {
    return null;
  }

  sportscoreMemoryCache = { at: Date.now(), snapshot };
  await writeSportScoreToFirestore(snapshot);
  return snapshot;
}

function decorateSnapshot(
  snapshot: SportScoreSnapshot,
  source: SportScoreSnapshot['cacheMeta']['source'],
  isStale: boolean,
  notice?: string,
): SportScoreSnapshot {
  const syncedMs = Date.parse(snapshot.syncedAt);
  const nextSyncAt = Number.isNaN(syncedMs)
    ? undefined
    : new Date(syncedMs + SPORTSCORE_SYNC_INTERVAL_MS).toISOString();
  return {
    ...snapshot,
    cacheMeta: {
      ...snapshot.cacheMeta,
      source,
      isStale,
      lastSyncedAt: snapshot.syncedAt,
      ...(nextSyncAt ? { nextSyncAt } : {}),
      syncIntervalHours: 6,
      ...(notice ? { notice } : {}),
    },
  };
}

async function loadSportScore(): Promise<{
  snapshot: SportScoreSnapshot | null;
  status: TeamDataResponse['sources']['sportscore'];
}> {
  const now = Date.now();

  // 1. L1 in-memory cache (< 6h)
  if (sportscoreMemoryCache && isFreshSnapshot(sportscoreMemoryCache.snapshot, now)) {
    return {
      snapshot: decorateSnapshot(sportscoreMemoryCache.snapshot, 'memory', false),
      status: { status: 'ok', message: 'بيانات SportScore محدثة من النسخة المحفوظة.' },
    };
  }

  // 2. L2 Firestore cache (< 6h) — avoids duplicate upstream calls across cold starts
  const firestoreSnapshot = await readSportScoreFromFirestore();
  if (firestoreSnapshot) {
    sportscoreMemoryCache = { at: now, snapshot: firestoreSnapshot };
    if (isFreshSnapshot(firestoreSnapshot, now)) {
      return {
        snapshot: decorateSnapshot(firestoreSnapshot, 'firestore', false),
        status: { status: 'ok', message: 'بيانات SportScore محدثة من قاعدة البيانات.' },
      };
    }
  }

  // 3. Refresh from SportScore API with an in-flight mutex to prevent duplicate concurrent requests
  if (!sportscoreSyncInFlight) {
    sportscoreSyncInFlight = fetchFreshSportScoreSnapshot().finally(() => {
      sportscoreSyncInFlight = null;
    });
  }

  const fresh = await sportscoreSyncInFlight;
  if (fresh) {
    return {
      snapshot: decorateSnapshot(fresh, 'fresh', false),
      status: { status: 'ok', message: 'بيانات SportScore محدثة من المصدر.' },
    };
  }

  // 4. Upstream failed: fall back safely to the last successful Firestore or memory snapshot
  const fallback = firestoreSnapshot ?? sportscoreMemoryCache?.snapshot ?? null;
  if (fallback) {
    const source = firestoreSnapshot ? 'stale_firestore' : 'stale_memory';
    return {
      snapshot: decorateSnapshot(
        fallback,
        source,
        true,
        'تعذر التحديث من المصدر حالياً — يتم عرض آخر نسخة محفوظة بنجاح.',
      ),
      status: { status: 'ok', message: 'يتم عرض آخر نسخة محفوظة من SportScore.' },
    };
  }

  return {
    snapshot: null,
    status: { status: 'unavailable', message: 'بيانات SportScore غير متاحة حالياً.' },
  };
}

let matchCache: { key: string; until: number; pitch: TeamDataResponse['pitch'] } | null = null;
let matchInFlight: { key: string; promise: Promise<TeamDataResponse['pitch']> } | null = null;
const detailCache = new Map<string, { until: number; detail: SportScoreMatchDetail }>();
const detailInFlight = new Map<string, Promise<SportScoreMatchDetail>>();
async function loadSpecificMatch(id: string): Promise<SportScoreMatchDetail> {
  const cached = detailCache.get(id);
  if (cached && cached.until > Date.now()) return cached.detail;
  const pending = detailInFlight.get(id);
  if (pending) return pending;
  const promise = (async () => {
    const raw = await fetchJson(`https://sportscore.com/api/widget/match/?sport=football&id=${encodeURIComponent(id)}&src=itthadalextv.com`);
    if (raw?.match?.id !== id) throw new Error('unexpected_match');
    const detail = normalizeSportScoreMatchFull(raw);
    detailCache.set(id, { until: Date.now() + (detail.match.statusNormalized === 'live' ? 120000 : 6 * 3600000), detail });
    if (detailCache.size > 100) detailCache.delete(detailCache.keys().next().value!);
    return detail;
  })();
  detailInFlight.set(id, promise);
  try { return await promise; } finally { detailInFlight.delete(id); }
}
async function loadMatchDetails(snapshot: SportScoreSnapshot | null): Promise<TeamDataResponse['pitch']> {
  const candidates = selectSportScoreMatches(snapshot?.fixtures ?? []);
  if (!candidates.length) return emptySportScorePitch();
  const key = candidates.map(m => m.id).join('|');
  if (matchCache?.key === key && matchCache.until > Date.now()) return matchCache.pitch;
  if (matchInFlight?.key === key) return matchInFlight.promise;
  const promise = (async () => {
    try {
      const getDetail = async (id: string) => {
        const raw = await fetchJson(`https://sportscore.com/api/widget/match/?sport=football&id=${encodeURIComponent(id)}&src=itthadalextv.com`);
        if (raw?.match?.id !== id) throw new Error('unexpected_match');
        return normalizeSportScoreDetail(raw);
      };
      const pitch = await getDetail(candidates[0].id);
      if (!pitch.lineup.length && candidates[1]) {
        try {
          const previous = await getDetail(candidates[1].id);
          Object.assign(pitch, { lineup: previous.lineup, bench: previous.bench, formation: previous.formation, lineupConfirmed: previous.lineupConfirmed, lineupSource: previous.lineupSource, lineupMatchHomeTeam: previous.lineupMatchHomeTeam, lineupMatchAwayTeam: previous.lineupMatchAwayTeam, lineupMatchDate: previous.lineupMatchDate });
        } catch { /* Keep current match details if historical lineup is unavailable. */ }
      }
      matchCache = { key, until: Date.now() + (pitch.live.isLive ? 120000 : candidates[0].statusNormalized === 'not_started' ? 300000 : 900000), pitch };
      return pitch;
    } catch {
      const previous = matchCache?.key === key ? matchCache.pitch : emptySportScorePitch();
      const pitch = { ...previous, status: { status: 'unavailable' as const, message: 'تعذر تحديث تفاصيل المباراة من SportScore حاليًا.' }, live: { ...previous.live, stale: true } };
      matchCache = { key, until: Date.now() + 120000, pitch };
      return pitch;
    }
  })();
  matchInFlight = { key, promise };
  try { return await promise; } finally { if (matchInFlight?.promise === promise) matchInFlight = null; }
}

async function loadExtras() {
  const extras: TeamDataResponse['extras'] = { highlights: [], ratings: [] };
  const sources: Pick<TeamDataResponse['sources'], 'goal' | 'highlightly' | 'tifo' | 'thesportsdb'> = {
    goal: { status: 'not_configured', message: 'GOAL للمواجهات المباشرة بانتظار مفتاح وتأكيد تغطية الدوري المصري.' },
    highlightly: { status: 'not_configured', message: 'Highlightly للهايلايتس بانتظار مفتاح وتأكيد تغطية مصر.' },
    tifo: { status: 'not_configured', message: 'تقييمات اللاعبين غير متاحة من مصدر رسمي مؤكد حاليًا.' },
    thesportsdb: { status: 'not_configured', message: 'شعارات TheSportsDB بانتظار مفتاح وخطة تجارية.' },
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
    } catch { /* try next source */ }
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

  const sportscorePromise = loadSportScore();
  if (req.query?.view === 'match') {
    const id = typeof req.query.id === 'string' ? req.query.id : '';
    if (!/^[a-zA-Z0-9_-]{4,40}$/.test(id)) return res.status(400).json({ error: 'invalid_match_id' });
    const { snapshot } = await sportscorePromise;
    if (!snapshot?.fixtures.some(fixture => fixture.id === id && (fixture.homeSlug === 'ittihad-alexandria-sc' || fixture.awaySlug === 'ittihad-alexandria-sc'))) return res.status(404).json({ error: 'match_not_found' });
    try {
      const detail = await loadSpecificMatch(id);
      res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${detail.match.statusNormalized === 'live' ? 120 : 3600}`);
      return res.status(200).json(detail);
    } catch { return res.status(503).json({ error: 'match_unavailable' }); }
  }
  if (req.query?.view === 'standings') {
    const { snapshot } = await sportscorePromise;
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=900, stale-while-revalidate=3600');
    return res.status(200).json({ standings: snapshot?.standings ?? [], standingsMeta: snapshot?.standingsMeta ?? {}, cacheMeta: snapshot?.cacheMeta });
  }

  const useAuxCache = auxCache && Date.now() - auxCache.at < auxCache.ttl;
  const auxPromise = useAuxCache
    ? Promise.resolve(auxCache!)
    : Promise.all([loadWikipedia(), loadExtras()]).then(([wikipedia, extras]) => {
        const nextAux = {
          at: Date.now(),
          ttl: AUX_CACHE_TTL_MS,
          pitch: emptySportScorePitch(),
          wikipedia,
          extras: extras.extras,
          extraSources: extras.sources,
        };
        auxCache = nextAux;
        return nextAux;
      });

  const [sportscore, aux] = await Promise.all([sportscorePromise, auxPromise]);
  const snapshot = sportscore.snapshot;
  const pitch = await loadMatchDetails(snapshot);

  const body: TeamDataResponse = {
    updatedAt: snapshot?.syncedAt ?? new Date().toISOString(),
    teamMeta: snapshot?.teamMeta ?? null,
    players: snapshot?.players ?? [],
    playerStats: snapshot
      ? {
          rawPlayerCount: snapshot.stats.rawPlayerCount,
          normalizedPlayerCount: snapshot.stats.normalizedPlayerCount,
          duplicatesRemoved: snapshot.stats.duplicatesRemoved,
          needsReviewCount: snapshot.stats.needsReviewCount,
        }
      : {
          rawPlayerCount: 0,
          normalizedPlayerCount: 0,
          duplicatesRemoved: 0,
          needsReviewCount: 0,
        },
    cacheMeta: snapshot?.cacheMeta ?? {
      source: 'unavailable',
      isStale: true,
      syncIntervalHours: 6,
      notice: 'تعذر جلب البيانات من المصدر حالياً.',
    },
    standings: snapshot?.standings.length ? snapshot.standings : [],
    standingsMeta: snapshot?.standingsMeta ?? {},
    fixtures: (snapshot?.fixtures ?? []).map(fixture => pitch.matches.find(match => match.id === fixture.id) ?? fixture),
    topScorers: snapshot?.topScorers ?? [],
    wikiExtract: aux.wikipedia.wikiExtract,
    wikiUrl: aux.wikipedia.wikiUrl,
    pitch,
    extras: aux.extras,
    sources: {
      sportscore: sportscore.status,
      wikipedia: aux.wikipedia.status,
      ...aux.extraSources,
    },
  };

  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=120, stale-while-revalidate=60');
  return res.status(200).json(body);
}
