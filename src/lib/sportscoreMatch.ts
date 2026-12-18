import type { TeamDataResponse, TeamFixture, TeamLineupPlayer } from './teamData.js';
import { normalizeSportScoreMatches } from './sportscoreNormalize.js';

const TEAM = 'ittihad-alexandria-sc';
export interface SportScoreMatchDetail {
  match: TeamFixture;
  confirmed?: boolean;
  home: { formation?: string; lineup: TeamLineupPlayer[]; bench: TeamLineupPlayer[] };
  away: { formation?: string; lineup: TeamLineupPlayer[]; bench: TeamLineupPlayer[] };
  events: TeamDataResponse['pitch']['events'];
}
export function emptySportScorePitch(): TeamDataResponse['pitch'] {
  return { status: { status: 'empty', message: 'لم يوفر SportScore تفاصيل مباراة للفريق حاليًا.' }, matches: [], lineup: [], bench: [], stats: [], events: [], live: { isLive: false } };
}

export function selectSportScoreMatches(fixtures: TeamFixture[], now = Date.now()): TeamFixture[] {
  const own = fixtures.filter(m => m.homeSlug === TEAM || m.awaySlug === TEAM);
  const time = (m: TeamFixture) => Date.parse(m.date ?? '') || 0;
  const current = own.find(m => m.statusNormalized === 'live' && Math.abs(time(m) - now) < 6 * 3600000)
    ?? own.filter(m => m.statusNormalized === 'not_started' && time(m) >= now - 3 * 3600000 && time(m) <= now + 2 * 3600000).sort((a,b) => time(a)-time(b))[0];
  const previous = own.filter(m => m.statusNormalized === 'finished' && time(m) <= now).sort((a,b) => time(b)-time(a))[0];
  return [current, previous].filter((m): m is TeamFixture => Boolean(m));
}

const statLabels: Record<string, string> = { possession: 'الاستحواذ', 'Ball possession': 'الاستحواذ', 'Shots on target': 'تسديدات على المرمى', 'Shots off target': 'تسديدات خارج المرمى', 'Corner kicks': 'الركنيات', 'Yellow cards': 'بطاقات صفراء', 'Red cards': 'بطاقات حمراء', Fouls: 'الأخطاء', Offsides: 'التسلل' };
export function normalizeSportScoreMatchFull(raw: any): SportScoreMatchDetail {
  const m = raw?.match;
  if (!m || (m.home_slug !== TEAM && m.away_slug !== TEAM)) throw new Error('unexpected_team');
  const fixture = normalizeSportScoreMatches([m])[0];
  if (!fixture) throw new Error('invalid_match');
  const players = (rows: any): TeamLineupPlayer[] => Array.isArray(rows) ? rows.filter(p => typeof p?.name === 'string' && p.name.trim()).map(p => ({ name: p.name, ...(Number.isFinite(p.number) ? { number: p.number } : {}), position: ({ G: 'حارس مرمى', D: 'دفاع', M: 'وسط', F: 'هجوم' } as Record<string,string>)[p.position] ?? p.position })) : [];
  const positionOrder = ['حارس مرمى', 'دفاع', 'وسط', 'هجوم'];
  const team = (side: 'home' | 'away') => ({ formation: m.lineups?.[`${side}_formation`], lineup: players(m.lineups?.[`${side}_xi`]).sort((a, b) => positionOrder.indexOf(a.position ?? '') - positionOrder.indexOf(b.position ?? '')), bench: players(m.lineups?.[`${side}_subs`]) });
  return { match: fixture, confirmed: typeof m.lineups?.confirmed === 'boolean' ? m.lineups.confirmed : undefined, home: team('home'), away: team('away'),
    events: (Array.isArray(m.incidents) ? m.incidents : []).filter((e: any) => e && typeof e === 'object').map((e: any) => ({
      type: e.is_goal ? 'goal' : e.is_sub ? 'sub' : e.type_id === 3 ? 'yellow' : e.type_id === 4 ? 'red' : String(e.type ?? ''),
      minute: typeof e.time === 'number' ? e.time : undefined, player: e.player_out || e.player, subInPlayer: e.player_in,
      side: e.side === 'home' || e.side === 'away' ? e.side : undefined,
      score: e.is_goal && e.home_score != null && e.away_score != null ? `${e.home_score} - ${e.away_score}` : undefined,
    })) };
}
export function normalizeSportScoreDetail(raw: any): TeamDataResponse['pitch'] {
  const full = normalizeSportScoreMatchFull(raw);
  const m = raw.match;
  const fixture = full.match;
  const side = m.home_slug === TEAM ? 'home' : 'away';
  return {
    ...emptySportScorePitch(),
    status: { status: 'ok', message: 'تفاصيل المباراة من SportScore؛ التغطية تختلف حسب المباراة.' },
    matches: [fixture], matchHomeTeam: fixture.homeTeam, matchAwayTeam: fixture.awayTeam, matchDate: fixture.date, matchStatus: fixture.status,
    lineup: full[side].lineup, bench: full[side].bench, formation: full[side].formation,
    lineupConfirmed: full.confirmed,
    lineupSource: fixture.statusNormalized === 'finished' ? 'previous' : fixture.statusNormalized === 'live' ? 'live' : 'next',
    lineupMatchHomeTeam: fixture.homeTeam, lineupMatchAwayTeam: fixture.awayTeam, lineupMatchDate: fixture.date,
    stats: (Array.isArray(m.stats) ? m.stats : []).flatMap((s: any) => {
      const label = s?.name ?? s?.label ?? s?.type;
      const value = s?.[side];
      return typeof label === 'string' && (typeof value === 'string' || typeof value === 'number') ? [{ label: statLabels[label] ?? label, value: String(value) }] : [];
    }),
    events: full.events,
    live: { isLive: fixture.statusNormalized === 'live', minute: fixture.liveMinute, homeScore: fixture.homeScore, awayScore: fixture.awayScore, fetchedAt: new Date().toISOString() },
  };
}
