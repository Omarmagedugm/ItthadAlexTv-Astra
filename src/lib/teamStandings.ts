import type { TeamStandingRow } from './teamData';

export function isIttihadTeam(name = ''): boolean {
  return /^(?:al[ -]?)?ittihad(?:[ -]alexandria)?(?:[ -]sc)?$/i.test(name.trim()) || /^(?:نادي )?الاتحاد(?: السكندري)?$/.test(name.trim());
}

export function sliceStandingsAroundIttihad(rows: TeamStandingRow[]): TeamStandingRow[] {
  const sorted = [...rows].sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity));
  const index = sorted.findIndex(row => isIttihadTeam(row.team));
  return index < 0 ? [] : sorted.slice(Math.max(0, index - 2), index + 3);
}
