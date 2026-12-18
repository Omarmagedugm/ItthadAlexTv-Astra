import type {
  NormalizedMatchStatus,
  TeamCacheMeta,
  TeamFixture,
  TeamMeta,
  TeamPlayer,
  TeamPlayerPosition,
  TeamStandingRow,
  TeamTopScorer,
} from './teamData.js';

export const SPORTSCORE_SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours
export const SPORTSCORE_TEAM_CACHE_DOC = 'settings/sportscore_team_cache';

export const POSITION_LABELS_AR: Record<TeamPlayerPosition, string> = {
  goalkeeper: 'حراسة المرمى',
  defender: 'الدفاع',
  midfielder: 'الوسط',
  forward: 'الهجوم',
  other: 'غير محدد',
};

export const POSITION_ORDER: TeamPlayerPosition[] = [
  'goalkeeper',
  'defender',
  'midfielder',
  'forward',
  'other',
];

export const MATCH_STATUS_LABELS_AR: Record<NormalizedMatchStatus, string> = {
  live: 'جارية',
  not_started: 'لم تبدأ',
  finished: 'انتهت',
};

export interface SportScoreSnapshot {
  teamMeta: TeamMeta | null;
  players: TeamPlayer[];
  fixtures: TeamFixture[];
  standings: TeamStandingRow[];
  standingsMeta: {
    season?: string;
    round?: string;
    competition?: string;
    competitionLogo?: string;
  };
  topScorers: TeamTopScorer[];
  upstreamUpdatedAt?: string;
  syncedAt: string;
  cacheMeta: TeamCacheMeta;
  stats: {
    rawPlayerCount: number;
    normalizedPlayerCount: number;
    duplicatesRemoved: number;
    needsReviewCount: number;
    matchCount: number;
  };
}

function cleanStr(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.replace(/\s+/g, ' ').trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (value && typeof value === 'object') {
    const named = (value as Record<string, unknown>).name ?? (value as Record<string, unknown>).title;
    if (typeof named === 'string') {
      const trimmed = named.replace(/\s+/g, ' ').trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }
  }
  return undefined;
}

function cleanHttpsUrl(value: unknown): string | undefined {
  const raw = cleanStr(value);
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function cleanScore(value: unknown): string | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return String(Math.trunc(value));
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) return trimmed;
  }
  return undefined;
}

function cleanNumber(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const parsed = typeof value === 'string' ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : undefined;
}

function cleanAge(value: unknown): number | undefined {
  const parsed = cleanNumber(value);
  if (parsed === undefined) return undefined;
  const rounded = Math.trunc(parsed);
  return rounded >= 14 && rounded <= 55 ? rounded : undefined;
}

function cleanHeightCm(value: unknown): number | undefined {
  const parsed = cleanNumber(value);
  if (parsed === undefined) return undefined;
  const rounded = Math.round(parsed);
  return rounded >= 140 && rounded <= 230 ? rounded : undefined;
}

function stripDiacritics(input: string): string {
  return input.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Normalizes player names to detect duplicates caused by spacing, hyphens,
 * casing, diacritics, and common Arabic-to-English transliteration differences
 * observed in SportScore responses (e.g. "Abdel Ghani Mohamed" vs "Abdelghani Mohamed",
 * "Mahmoud Genesh" vs "Mahmoud Gennesh", "Khaled Abdel Fattah" vs "Khalid Abdullfatah").
 */
export function canonicalizePlayerName(name: string): string {
  let s = stripDiacritics(name).toLowerCase();
  s = s.replace(/[^a-z0-9\u0600-\u06ff\s]/g, ' ').replace(/\s+/g, ' ').trim();

  // Merge common compound Arabic prefixes regardless of spacing
  s = s
    .replace(/\babd(?:e|u)l\s+([a-z]+)/g, 'abdel$1')
    .replace(/\babd(?:e|u)ll?\s*([a-z]+)/g, 'abdel$1')
    .replace(/\babdulrahman\b/g, 'abdelrahman')
    .replace(/\babdelfattah\b/g, 'abdelfattah')
    .replace(/\babdelullfatah\b/g, 'abdelfattah')
    .replace(/\babdelnaby\b/g, 'abdelnaby')
    .replace(/\babdelghani\b/g, 'abdelghani')
    .replace(/\babdelaziz\b/g, 'abdelaziz')
    .replace(/\babdelaati\b/g, 'abdelaati');

  // Fold common transliteration spelling variants per token
  const tokenMap: Record<string, string> = {
    khalid: 'khaled',
    mohammed: 'mohamed',
    muhammad: 'mohamed',
    mahmud: 'mahmoud',
    gennesh: 'genesh',
    moussa: 'mousa',
    ajeeb: 'agib',
    abdelullfatah: 'abdelfattah',
    abdullfatah: 'abdelfattah',
    abdelfatah: 'abdelfattah',
    elsayed: 'elsayed',
    sayed: 'elsayed',
    el: 'el',
    al: 'el',
  };

  const tokens = s
    .split(' ')
    .filter(Boolean)
    .map((tok) => tokenMap[tok] ?? tok)
    // Collapse consecutive double letters for loose matching (e.g., gennesh -> genesh, moussa -> mousa)
    .map((tok) => tok.replace(/(.)\1+/g, '$1'));

  return tokens.join(' ');
}

function tokenSetKey(canonicalName: string): string {
  const uniqueTokens = Array.from(new Set(canonicalName.split(' ').filter(Boolean))).sort();
  return uniqueTokens.join(' ');
}

function isSubstringTokenPrefix(a: string, b: string): boolean {
  const at = a.split(' ').filter(Boolean);
  const bt = b.split(' ').filter(Boolean);
  if (at.length === 0 || bt.length === 0 || at.length === bt.length) return false;
  const [shorter, longer] = at.length < bt.length ? [at, bt] : [bt, at];
  if (shorter.length === 1) {
    // Allow single-token nickname match like "Mabululu" vs "Job mabululu" when token length >= 6
    return shorter[0].length >= 6 && longer.includes(shorter[0]);
  }
  // Allow subset match like "Abdelrahman Ramadan" vs "Abdelrahman Mousa Ramadan"
  return shorter.every((tok) => longer.includes(tok));
}

export function normalizePlayerPosition(position?: unknown, positionCode?: unknown): TeamPlayerPosition {
  const code = (cleanStr(positionCode) ?? '').toUpperCase();
  if (code === 'G' || code === 'GK') return 'goalkeeper';
  if (code === 'D' || code === 'DF') return 'defender';
  if (code === 'M' || code === 'MF') return 'midfielder';
  if (code === 'F' || code === 'FW' || code === 'ST' || code === 'A') return 'forward';

  const pos = (cleanStr(position) ?? '').toLowerCase();
  if (/goal|keeper|\bgk\b|حارس/.test(pos)) return 'goalkeeper';
  if (/defend|back|cb|lb|rb|مدافع|دفاع/.test(pos)) return 'defender';
  if (/midfield|mid|cm|dm|am|وسط/.test(pos)) return 'midfielder';
  if (/forward|striker|attack|wing|st|lw|rw|هجوم|مهاجم/.test(pos)) return 'forward';
  return 'other';
}

function playerRichnessScore(p: TeamPlayer): number {
  let score = 0;
  if (p.photoUrl) score += 4;
  if (p.country) score += 2;
  if (p.countryLogo) score += 1;
  if (p.age !== undefined) score += 2;
  if (p.heightCm !== undefined) score += 2;
  if (p.position !== 'other') score += 1;
  // Slightly prefer cleaner spaced display names over all-lowercase slugs
  if (/[A-Z]/.test(p.name) && p.name.split(' ').length >= 2) score += 1;
  return score;
}

function mergePlayers(a: TeamPlayer, b: TeamPlayer): TeamPlayer {
  const scoreA = playerRichnessScore(a);
  const scoreB = playerRichnessScore(b);
  const primary = scoreA >= scoreB ? a : b;
  const secondary = scoreA >= scoreB ? b : a;

  const mergedSlugs = Array.from(
    new Set([
      ...(primary.mergedSlugs ?? []),
      ...(secondary.mergedSlugs ?? []),
      secondary.slug,
    ].filter((s): s is string => Boolean(s && s !== primary.slug))),
  );

  const merged: TeamPlayer = {
    id: primary.id,
    slug: primary.slug,
    name: primary.name,
    position: primary.position !== 'other' ? primary.position : secondary.position,
    positionLabelAr: POSITION_LABELS_AR[primary.position !== 'other' ? primary.position : secondary.position],
  };

  const photoUrl = primary.photoUrl ?? secondary.photoUrl;
  const country = primary.country ?? secondary.country;
  const countryLogo = primary.countryLogo ?? secondary.countryLogo;
  const age = primary.age ?? secondary.age;
  const heightCm = primary.heightCm ?? secondary.heightCm;
  const positionCode = primary.positionCode ?? secondary.positionCode;

  if (photoUrl) merged.photoUrl = photoUrl;
  if (country) merged.country = country;
  if (countryLogo) merged.countryLogo = countryLogo;
  if (age !== undefined) merged.age = age;
  if (heightCm !== undefined) merged.heightCm = heightCm;
  if (positionCode) merged.positionCode = positionCode;
  if (mergedSlugs.length > 0) merged.mergedSlugs = mergedSlugs;

  merged.needsReview = computePlayerNeedsReview(merged);
  return merged;
}

function computePlayerNeedsReview(p: Pick<TeamPlayer, 'photoUrl' | 'country' | 'age' | 'heightCm'>): boolean {
  const hasPhoto = Boolean(p.photoUrl);
  const hasCountry = Boolean(p.country);
  const hasAge = p.age !== undefined;
  const hasHeight = p.heightCm !== undefined;
  // Records without photo AND without country/age/height are unverified stubs or legacy entries.
  if (!hasPhoto && !hasCountry && !hasAge && !hasHeight) return true;
  if (!hasPhoto && !hasCountry) return true;
  return false;
}

function shouldMergeFuzzy(
  existing: { player: TeamPlayer; canonical: string; tokenSet: string },
  candidate: { player: TeamPlayer; canonical: string; tokenSet: string },
): boolean {
  // Exact slug match
  if (existing.player.slug && candidate.player.slug && existing.player.slug === candidate.player.slug) {
    return true;
  }
  // Exact normalized phonetic/transliteration name match
  if (existing.canonical === candidate.canonical) {
    return true;
  }
  // Only apply looser token/subset matching when players share the same position
  if (existing.player.position !== candidate.player.position) {
    return false;
  }
  // Same unordered tokens (e.g., "Abdel Rahman Ramadan Moussa" vs "Abdelrahman Mousa Ramadan")
  if (existing.tokenSet === candidate.tokenSet) {
    return true;
  }
  // Subset/nickname match only if at least one entry is a sparse/incomplete stub
  const existingSparse = !existing.player.photoUrl || !existing.player.country;
  const candidateSparse = !candidate.player.photoUrl || !candidate.player.country;
  if ((existingSparse || candidateSparse) && isSubstringTokenPrefix(existing.canonical, candidate.canonical)) {
    return true;
  }
  return false;
}

export function normalizeSquad(rawSquad: unknown): {
  players: TeamPlayer[];
  rawPlayerCount: number;
  duplicatesRemoved: number;
  needsReviewCount: number;
} {
  if (!Array.isArray(rawSquad)) {
    return { players: [], rawPlayerCount: 0, duplicatesRemoved: 0, needsReviewCount: 0 };
  }

  const buckets: Array<{ player: TeamPlayer; canonical: string; tokenSet: string }> = [];
  let validRawCount = 0;

  for (let i = 0; i < rawSquad.length; i++) {
    const item = rawSquad[i];
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const name = cleanStr(raw.name ?? raw.player_name ?? raw.player);
    // Drop records without a valid player name
    if (!name || name.length < 2) continue;

    validRawCount += 1;
    const slug = cleanStr(raw.slug ?? raw.id) ?? `player-${canonicalizePlayerName(name).replace(/\s+/g, '-')}-${i}`;
    const position = normalizePlayerPosition(raw.position ?? raw.role, raw.position_code);
    const player: TeamPlayer = {
      id: slug,
      slug,
      name,
      position,
      positionLabelAr: POSITION_LABELS_AR[position],
    };

    const positionCode = cleanStr(raw.position_code);
    const photoUrl = cleanHttpsUrl(raw.logo ?? raw.photo ?? raw.image ?? raw.photo_url);
    const country = cleanStr(raw.country ?? raw.nationality);
    const countryLogo = cleanHttpsUrl(raw.country_logo ?? raw.flag_url);
    const age = cleanAge(raw.age);
    const heightCm = cleanHeightCm(raw.height_cm ?? raw.height);

    if (positionCode) player.positionCode = positionCode;
    if (photoUrl) player.photoUrl = photoUrl;
    if (country) player.country = country;
    if (countryLogo) player.countryLogo = countryLogo;
    if (age !== undefined) player.age = age;
    if (heightCm !== undefined) player.heightCm = heightCm;
    player.needsReview = computePlayerNeedsReview(player);

    const canonical = canonicalizePlayerName(name);
    const entry = { player, canonical, tokenSet: tokenSetKey(canonical) };

    const matchIndex = buckets.findIndex((existing) => shouldMergeFuzzy(existing, entry));
    if (matchIndex >= 0) {
      const merged = mergePlayers(buckets[matchIndex].player, entry.player);
      const mergedCanonical = canonicalizePlayerName(merged.name);
      buckets[matchIndex] = {
        player: merged,
        canonical: mergedCanonical,
        tokenSet: tokenSetKey(mergedCanonical),
      };
    } else {
      buckets.push(entry);
    }
  }

  const players = buckets
    .map((b) => b.player)
    .sort((a, b) => {
      const posDiff = POSITION_ORDER.indexOf(a.position) - POSITION_ORDER.indexOf(b.position);
      if (posDiff !== 0) return posDiff;
      if (Boolean(a.needsReview) !== Boolean(b.needsReview)) return a.needsReview ? 1 : -1;
      return a.name.localeCompare(b.name);
    });

  return {
    players,
    rawPlayerCount: validRawCount,
    duplicatesRemoved: Math.max(0, validRawCount - players.length),
    needsReviewCount: players.filter((p) => p.needsReview).length,
  };
}

export function normalizeMatchStatus(status?: unknown, statusText?: unknown): {
  statusNormalized: NormalizedMatchStatus;
  statusTextAr: string;
} {
  const s = (cleanStr(status) ?? '').toLowerCase();
  const t = (cleanStr(statusText) ?? '').toLowerCase();
  const combined = `${s} ${t}`;

  if (/finish|ended|\bft\b|\baet\b|\bpen\b|full.?time/.test(combined)) {
    return { statusNormalized: 'finished', statusTextAr: 'انتهت' };
  }
  if (/live|in.?play|in.?progress|half|started|\b1h\b|\b2h\b|\bht\b|\bet\b/.test(combined) && !/not.?started/.test(combined)) {
    return { statusNormalized: 'live', statusTextAr: 'جارية' };
  }
  if (/postpon/.test(combined)) {
    return { statusNormalized: 'not_started', statusTextAr: 'مؤجلة' };
  }
  if (/cancel|abandon|suspend/.test(combined)) {
    return { statusNormalized: 'not_started', statusTextAr: 'ملغاة' };
  }
  return { statusNormalized: 'not_started', statusTextAr: 'لم تبدأ' };
}

function extractMatchId(raw: Record<string, unknown>, fallbackIndex: number): string {
  const explicitId = cleanStr(raw.id ?? raw.match_id ?? raw.slug);
  if (explicitId) return explicitId;
  const url = cleanStr(raw.url);
  if (url) {
    const parts = url.split('/').filter(Boolean);
    const last = parts[parts.length - 1];
    if (last && /^[a-zA-Z0-9_-]{4,}$/.test(last)) return last;
  }
  const homeSlug = cleanStr(raw.home_slug ?? raw.home) ?? 'home';
  const awaySlug = cleanStr(raw.away_slug ?? raw.away) ?? 'away';
  const time = cleanStr(raw.time ?? raw.date) ?? String(fallbackIndex);
  return `${homeSlug}-vs-${awaySlug}-${time}`.toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
}

function validIsoDate(value: unknown): string | undefined {
  const raw = cleanStr(value);
  if (!raw) return undefined;
  const ms = Date.parse(raw);
  if (Number.isNaN(ms)) return undefined;
  return new Date(ms).toISOString();
}

export function normalizeSportScoreMatches(rawMatches: unknown): TeamFixture[] {
  if (!Array.isArray(rawMatches)) return [];
  const seenIds = new Set<string>();
  const seenComposite = new Set<string>();
  const result: TeamFixture[] = [];

  for (let i = 0; i < rawMatches.length; i++) {
    const item = rawMatches[i];
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const homeTeam = cleanStr(raw.home_team ?? raw.homeTeam ?? raw.home);
    const awayTeam = cleanStr(raw.away_team ?? raw.awayTeam ?? raw.away);
    if (!homeTeam || !awayTeam) continue;

    const id = extractMatchId(raw, i);
    const date = validIsoDate(raw.time ?? raw.date ?? raw.time_utc ?? raw.kickoff ?? raw.start_time ?? raw.datetime);
    const homeSlug = cleanStr(raw.home_slug);
    const awaySlug = cleanStr(raw.away_slug);
    const compositeKey = `${(homeSlug ?? homeTeam).toLowerCase()}|${(awaySlug ?? awayTeam).toLowerCase()}|${date ?? 'tbd'}`;

    if (seenIds.has(id) || seenComposite.has(compositeKey)) continue;
    seenIds.add(id);
    seenComposite.add(compositeKey);

    const { statusNormalized, statusTextAr } = normalizeMatchStatus(raw.status, raw.status_text);
    const fixture: TeamFixture = {
      id,
      homeTeam,
      awayTeam,
      statusNormalized,
      statusTextAr,
      source: 'sportscore',
    };

    const homeScore = cleanScore(raw.home_score ?? raw.score_home ?? raw.homeScore);
    const awayScore = cleanScore(raw.away_score ?? raw.score_away ?? raw.awayScore);
    const homeLogo = cleanHttpsUrl(raw.home_logo ?? raw.homeLogo);
    const awayLogo = cleanHttpsUrl(raw.away_logo ?? raw.awayLogo);
    const competition = cleanStr(raw.competition ?? raw.league);
    const competitionLogo = cleanHttpsUrl(raw.competition_logo ?? raw.competitionLogo);
    const competitionSlug = cleanStr(raw.competition_slug);
    const liveMinute = cleanNumber(raw.live_minute ?? raw.minute);
    const status = cleanStr(raw.status);
    const statusText = cleanStr(raw.status_text);
    const country = cleanStr(raw.country);
    const countryLogo = cleanHttpsUrl(raw.country_logo);
    const matchUrl = cleanStr(raw.url);

    if (homeScore !== undefined) fixture.homeScore = homeScore;
    if (awayScore !== undefined) fixture.awayScore = awayScore;
    if (homeLogo) fixture.homeLogo = homeLogo;
    if (awayLogo) fixture.awayLogo = awayLogo;
    if (date) fixture.date = date;
    if (status) fixture.status = status;
    if (statusText) fixture.statusText = statusText;
    if (liveMinute !== undefined) fixture.liveMinute = Math.trunc(liveMinute);
    if (competition) fixture.competition = competition;
    if (competitionLogo) fixture.competitionLogo = competitionLogo;
    if (competitionSlug) fixture.competitionSlug = competitionSlug;
    if (homeSlug) fixture.homeSlug = homeSlug;
    if (awaySlug) fixture.awaySlug = awaySlug;
    if (country) fixture.country = country;
    if (countryLogo) fixture.countryLogo = countryLogo;
    if (matchUrl) fixture.url = matchUrl.startsWith('/') ? `https://sportscore.com${matchUrl}` : cleanHttpsUrl(matchUrl);

    result.push(fixture);
  }

  return result;
}

export function normalizeSportScoreTeamMeta(rawTeam: unknown): TeamMeta | null {
  if (!rawTeam || typeof rawTeam !== 'object') return null;
  const raw = rawTeam as Record<string, unknown>;
  const name = cleanStr(raw.name);
  if (!name) return null;
  const meta: TeamMeta = { name };
  const slug = cleanStr(raw.slug);
  const logo = cleanHttpsUrl(raw.logo);
  const country = cleanStr(raw.country);
  const countryLogo = cleanHttpsUrl(raw.country_logo);
  const url = cleanStr(raw.url);
  if (slug) meta.slug = slug;
  if (logo) meta.logo = logo;
  if (country) meta.country = country;
  if (countryLogo) meta.countryLogo = countryLogo;
  if (url) meta.url = url.startsWith('/') ? `https://sportscore.com${url}` : cleanHttpsUrl(url);
  return meta;
}

export function normalizeSportScoreStandings(raw: unknown): {
  standings: TeamStandingRow[];
  standingsMeta: SportScoreSnapshot['standingsMeta'];
} {
  if (!raw || typeof raw !== 'object') {
    return { standings: [], standingsMeta: {} };
  }
  const root = raw as Record<string, unknown>;
  const tables = Array.isArray(root.tables) ? root.tables : [];
  let rows: any[] = [];
  for (const table of tables) {
    if (table && typeof table === 'object' && Array.isArray((table as any).rows)) {
      rows.push(...(table as any).rows);
    }
  }
  if (!rows.length && Array.isArray(root.standings)) rows = root.standings;
  if (!rows.length && Array.isArray(root.data)) rows = root.data;

  const standings: TeamStandingRow[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const team = cleanStr(r.team ?? r.team_name ?? r.name);
    if (!team) continue;

    const item: TeamStandingRow = { team };
    const position = cleanNumber(r.pos ?? r.position ?? r.rank ?? r.place);
    const logoUrl = cleanHttpsUrl(r.team_logo ?? r.logo ?? r.logo_url ?? r.badge ?? r.image);
    const played = cleanNumber(r.p ?? r.played ?? r.matches_played ?? r.matches ?? r.games);
    const won = cleanNumber(r.w ?? r.won ?? r.wins);
    const drawn = cleanNumber(r.d ?? r.drawn ?? r.draws);
    const lost = cleanNumber(r.l ?? r.lost ?? r.losses);
    const goalsFor = cleanNumber(r.gf ?? r.goals_for ?? r.scored);
    const goalsAgainst = cleanNumber(r.ga ?? r.goals_against ?? r.conceded);
    const goalDifference = cleanNumber(r.gd ?? r.goal_difference ?? r.goal_diff ?? r.diff);
    const points = cleanNumber(r.pts ?? r.points);
    const form = cleanStr(r.form);

    if (position !== undefined) item.position = Math.trunc(position);
    if (logoUrl) item.logoUrl = logoUrl;
    if (played !== undefined) item.played = Math.trunc(played);
    if (won !== undefined) item.won = Math.trunc(won);
    if (drawn !== undefined) item.drawn = Math.trunc(drawn);
    if (lost !== undefined) item.lost = Math.trunc(lost);
    if (goalsFor !== undefined) item.goalsFor = Math.trunc(goalsFor);
    if (goalsAgainst !== undefined) item.goalsAgainst = Math.trunc(goalsAgainst);
    if (goalDifference !== undefined) item.goalDifference = Math.trunc(goalDifference);
    if (points !== undefined) item.points = Math.trunc(points);
    if (form) item.form = form;

    standings.push(item);
  }

  const standingsMeta: SportScoreSnapshot['standingsMeta'] = {};
  const season = cleanStr(root.season ?? (root.data as any)?.season ?? (root.league as any)?.season);
  const round = cleanStr(root.round ?? (root.data as any)?.round ?? root.matchday);
  const competition = cleanStr(root.competition);
  const competitionLogo = cleanHttpsUrl(root.competition_logo);
  if (season) standingsMeta.season = season;
  if (round) standingsMeta.round = round;
  if (competition) standingsMeta.competition = competition;
  if (competitionLogo) standingsMeta.competitionLogo = competitionLogo;

  return { standings, standingsMeta };
}

export function splitMatchesByStatus(matches: TeamFixture[]): {
  live: TeamFixture[];
  upcoming: TeamFixture[];
  previous: TeamFixture[];
} {
  const live: TeamFixture[] = [];
  const upcoming: TeamFixture[] = [];
  const previous: TeamFixture[] = [];

  for (const m of matches) {
    if (m.statusNormalized === 'live') live.push(m);
    else if (m.statusNormalized === 'finished') previous.push(m);
    else upcoming.push(m);
  }

  const toMs = (iso?: string) => {
    if (!iso) return NaN;
    const ms = Date.parse(iso);
    return Number.isNaN(ms) ? NaN : ms;
  };

  live.sort((a, b) => (toMs(a.date) || 0) - (toMs(b.date) || 0));
  upcoming.sort((a, b) => (toMs(a.date) || Number.MAX_SAFE_INTEGER) - (toMs(b.date) || Number.MAX_SAFE_INTEGER));
  previous.sort((a, b) => (toMs(b.date) || 0) - (toMs(a.date) || 0));

  return { live, upcoming, previous };
}

/**
 * Recursively strips `undefined` values so Firestore writes never fail.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      out[k] = stripUndefinedDeep(v);
    }
    return out as T;
  }
  return value;
}

export function buildSportScoreSnapshot(params: {
  teamRaw: unknown;
  standingsRaw?: unknown;
  topScorers?: TeamTopScorer[];
  syncedAt?: string;
  source?: TeamCacheMeta['source'];
}): SportScoreSnapshot {
  const teamObj = params.teamRaw && typeof params.teamRaw === 'object' ? (params.teamRaw as Record<string, unknown>) : {};
  const teamMeta = normalizeSportScoreTeamMeta(teamObj.team);
  const { players, rawPlayerCount, duplicatesRemoved, needsReviewCount } = normalizeSquad(teamObj.squad ?? teamObj.players);
  const fixtures = normalizeSportScoreMatches(teamObj.matches ?? teamObj.fixtures);
  const { standings, standingsMeta } = normalizeSportScoreStandings(params.standingsRaw);
  const upstreamUpdatedAt = validIsoDate(teamObj.updated ?? teamObj.updated_at);
  const syncedAt = params.syncedAt ?? new Date().toISOString();
  const nextSyncAt = new Date(Date.parse(syncedAt) + SPORTSCORE_SYNC_INTERVAL_MS).toISOString();

  const snapshot: SportScoreSnapshot = {
    teamMeta,
    players,
    fixtures,
    standings,
    standingsMeta,
    topScorers: params.topScorers ?? [],
    syncedAt,
    cacheMeta: {
      source: params.source ?? 'fresh',
      isStale: false,
      lastSyncedAt: syncedAt,
      nextSyncAt,
      syncIntervalHours: 6,
      ...(upstreamUpdatedAt ? { upstreamUpdatedAt } : {}),
    },
    stats: {
      rawPlayerCount,
      normalizedPlayerCount: players.length,
      duplicatesRemoved,
      needsReviewCount,
      matchCount: fixtures.length,
    },
  };
  if (upstreamUpdatedAt) snapshot.upstreamUpdatedAt = upstreamUpdatedAt;

  return stripUndefinedDeep(snapshot);
}
