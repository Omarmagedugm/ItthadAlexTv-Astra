import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSportScoreDetail, normalizeSportScoreMatchFull, selectSportScoreMatches } from '../src/lib/sportscoreMatch.ts';
import { sliceStandingsAroundIttihad } from '../src/lib/teamStandings.ts';
import { resolveHomeSections } from '../src/lib/homeSections.ts';

const match = {
  id: 'exact-match-id', home: 'Opponent', away: 'Ittihad Alexandria SC', home_slug: 'opponent', away_slug: 'ittihad-alexandria-sc',
  time: '2026-12-18T18:00:00Z', status: 'finished', home_score: '1', away_score: '0',
  lineups: { away_formation: '4-3-3', confirmed: true, home_xi: [{ name: 'Opponent player' }], away_xi: [{ name: 'Forward', position: 'F', number: 9 }, { name: 'Keeper', position: 'G', number: 1 }], away_subs: [{ name: 'Sub', number: 12 }] },
  stats: [{ name: 'Ball possession', home: 60, away: 40 }, { name: 'Corner kicks', home: 2, away: 0 }],
  incidents: [{ type_id: 9, is_sub: true, time: 65, side: 'away', player_in: 'Sub', player_out: 'Forward' }],
};
test('away lineup and stats belong to Ittihad, with zero retained and keeper first', () => {
  const result = normalizeSportScoreDetail({ match });
  assert.deepEqual(result.lineup.map(p => p.name), ['Keeper', 'Forward']);
  assert.equal(result.bench[0].name, 'Sub');
  assert.equal(result.stats[0].value, '40');
  assert.equal(result.stats[1].value, '0');
  assert.equal(result.events[0].subInPlayer, 'Sub');
  assert.equal(result.lineupSource, 'previous');
  assert.equal(result.lineupConfirmed, true);
});
test('full match keeps both teams and ordered events for its own detail panel', () => {
  const result = normalizeSportScoreMatchFull({ match: { ...match, incidents: [
    { type: 'Goal', is_goal: true, side: 'home', time: 12, player: 'Scorer', home_score: 1, away_score: 0 },
    { type: 'Yellow card', type_id: 3, side: 'away', time: 23, player: 'Defender' },
    { type: 'Substitution', is_sub: true, side: 'away', time: 70, player_in: 'Sub', player_out: 'Forward' },
  ] } });
  assert.deepEqual(result.home.lineup.map(p => p.name), ['Opponent player']);
  assert.deepEqual(result.away.lineup.map(p => p.name), ['Keeper', 'Forward']);
  assert.deepEqual(result.events.map(e => e.type), ['goal', 'yellow', 'sub']);
  assert.equal(result.events[0].score, '1 - 0');
});
test('missing details stay empty and unrelated teams are rejected', () => {
  const result = normalizeSportScoreDetail({ match: { ...match, lineups: null, stats: [], incidents: null } });
  assert.deepEqual(result.lineup, []);
  assert.deepEqual(result.stats, []);
  assert.throws(() => normalizeSportScoreDetail({ match: { ...match, away_slug: 'another-ittihad' } }));
});
test('select current match then latest finished, ignore old live flags', () => {
  const base = normalizeSportScoreDetail({ match }).matches[0];
  const fixtures = [{ ...base, id: 'old-live', statusNormalized: 'live' as const, date: '2026-11-01' }, base, { ...base, id: 'next', statusNormalized: 'not_started' as const, date: '2026-12-19T19:00:00Z' }];
  assert.deepEqual(selectSportScoreMatches(fixtures, Date.parse('2026-12-19T18:00:00Z')).map(m => m.id), ['next', 'exact-match-id']);
});
test('standings sorted around Ittihad without inventing extra neighbors at edges', () => {
  const rows = Array.from({ length: 9 }, (_, i) => ({ team: i === 4 ? 'Ittihad Alexandria SC' : `Team ${i}`, position: i + 1 }));
  assert.deepEqual(sliceStandingsAroundIttihad([...rows].reverse()).map(r => r.position), [3,4,5,6,7]);
  assert.deepEqual(sliceStandingsAroundIttihad(rows.slice(4)).map(r => r.position), [5,6,7]);
  assert.deepEqual(sliceStandingsAroundIttihad([{ team: 'Alexandria Sporting', position: 1 }]), []);
});
test('homepage adds missing standings once and preserves explicit visibility settings', () => {
  const existing = [{ id: 'matches', type: 'matches' as const, active: true, order: 5 }];
  const sections = resolveHomeSections(existing, true);
  assert.equal(sections.find(s => s.type === 'team_standings')?.order, 5.1);
  assert.equal(resolveHomeSections(sections, true).length, 2);
  const hidden = sections.map(s => ({ ...s, active: false }));
  assert.deepEqual(resolveHomeSections(hidden, true), hidden);
});
