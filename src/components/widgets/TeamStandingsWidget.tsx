import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Shield, Trophy } from 'lucide-react';
import { fetchTeamData, type TeamStandingRow } from '../../lib/teamData';
import {
  translateCompetitionNameAr,
  translateTeamNameAr,
} from '../../lib/teamNamesAr';

const GREEN = '#0B3D2E';

interface TeamStandingsWidgetProps {
  title?: string;
  link?: string;
  className?: string;
}

function isIttihadTeam(name?: string): boolean {
  return /ittihad|alexandria|الاتحاد/i.test(name ?? '');
}

function TeamCrest({ name, logoUrl }: { name: string; logoUrl?: string }) {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [logoUrl]);

  if (logoUrl && !broken) {
    return (
      <img
        src={logoUrl}
        alt={name}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="h-6 w-6 shrink-0 rounded-full border border-white/15 bg-white object-contain p-[1px]"
      />
    );
  }

  return (
    <span
      aria-hidden
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-emerald-100"
    >
      <Shield className="h-3.5 w-3.5" />
    </span>
  );
}

/**
 * Slices up to 5 rows centered around Al Ittihad Alexandria:
 * 2 teams above it and 2 teams below it (shifted gracefully at table edges).
 */
export function sliceStandingsAroundIttihad(rows: TeamStandingRow[]): TeamStandingRow[] {
  if (rows.length <= 5) return rows;

  const ittihadIdx = rows.findIndex((row) => isIttihadTeam(row.team));
  if (ittihadIdx === -1) return rows.slice(0, 5);

  let start = ittihadIdx - 2;
  let end = ittihadIdx + 3; // exclusive

  if (start < 0) {
    end = Math.min(rows.length, end - start);
    start = 0;
  }
  if (end > rows.length) {
    start = Math.max(0, start - (end - rows.length));
    end = rows.length;
  }

  return rows.slice(start, end);
}

export default function TeamStandingsWidget({
  title,
  link,
  className = '',
}: TeamStandingsWidgetProps) {
  const [rows, setRows] = useState<TeamStandingRow[]>([]);
  const [competition, setCompetition] = useState<string>('');
  const [competitionLogo, setCompetitionLogo] = useState<string>('');
  const [round, setRound] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [logoBroken, setLogoBroken] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchTeamData(controller.signal)
      .then((data) => {
        setRows(Array.isArray(data?.standings) ? data.standings : []);
        setCompetition(data?.standingsMeta?.competition || '');
        setCompetitionLogo(data?.standingsMeta?.competitionLogo || '');
        setRound(data?.standingsMeta?.round || '');
      })
      .catch(() => {
        setRows([]);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);

  const visibleRows = useMemo(() => sliceStandingsAroundIttihad(rows), [rows]);

  if (loading) {
    return (
      <div
        dir="rtl"
        aria-label="جارٍ تحميل جدول الترتيب"
        className={`rounded-2xl border border-emerald-500/20 bg-[#072418] p-4 shadow-sm ${className}`}
      >
        <div className="mb-3 h-5 w-40 animate-pulse rounded-lg bg-white/10" />
        <div className="space-y-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-9 animate-pulse rounded-xl bg-white/10" />
          ))}
        </div>
      </div>
    );
  }

  if (visibleRows.length === 0) return null;

  const competitionNameAr = translateCompetitionNameAr(competition) || 'الدوري المصري';
  const targetUrl = link?.trim() || '/team?tab=standings';

  return (
    <section
      dir="rtl"
      aria-label={title || 'ترتيب الفريق في الدوري'}
      className={`overflow-hidden rounded-2xl border border-emerald-500/25 bg-[#072418] text-white shadow-md ${className}`}
    >
      {/* Header */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3.5"
        style={{ background: `linear-gradient(135deg, ${GREEN}, #0a3527)` }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {competitionLogo && !logoBroken ? (
            <img
              src={competitionLogo}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setLogoBroken(true)}
              className="h-8 w-8 shrink-0 rounded-xl bg-white object-contain p-1 shadow-sm"
            />
          ) : (
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#b9df71]/15 text-[#b9df71]">
              <Trophy className="h-4 w-4" />
            </span>
          )}
          <div className="min-w-0">
            <h3 className="truncate text-sm font-extrabold text-white sm:text-base">
              {title || 'ترتيب الفريق في الدوري'}
            </h3>
            <p className="truncate text-[11px] font-medium text-emerald-100/75">
              {competitionNameAr}
              {round ? ` · الجولة ${round}` : ''}
            </p>
          </div>
        </div>

        <Link
          to={targetUrl}
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#b9df71] px-3 py-1.5 text-[11px] font-extrabold text-[#072418] transition hover:bg-[#c9ea88]"
        >
          <span>المزيد</span>
          <ArrowLeft className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Compact Standings Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-white/10 text-[11px] text-emerald-100/70">
              <th className="w-10 px-3 py-2.5 text-center font-bold">#</th>
              <th className="px-2 py-2.5 text-right font-bold">الفريق</th>
              <th className="w-10 px-2 py-2.5 text-center font-bold">ل</th>
              <th className="w-10 px-2 py-2.5 text-center font-bold">ف</th>
              <th className="hidden w-12 px-2 py-2.5 text-center font-bold sm:table-cell">+/-</th>
              <th className="w-12 px-3 py-2.5 text-center font-bold">ن</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, idx) => {
              const isIttihad = isIttihadTeam(row.team);
              const teamNameAr = translateTeamNameAr(row.team);
              const gd =
                row.goalDifference ??
                (row.goalsFor !== undefined && row.goalsAgainst !== undefined
                  ? row.goalsFor - row.goalsAgainst
                  : undefined);

              return (
                <tr
                  key={`${row.team}-${row.position ?? idx}`}
                  className={`border-b border-white/5 last:border-b-0 ${
                    isIttihad ? 'font-extrabold' : 'text-emerald-50/90'
                  }`}
                  style={
                    isIttihad
                      ? { background: 'rgba(185, 223, 113, 0.16)' }
                      : undefined
                  }
                >
                  <td className="px-3 py-2.5 text-center">
                    <span
                      className="inline-flex min-w-[24px] items-center justify-center rounded-md px-1 py-0.5 text-xs font-extrabold"
                      style={
                        isIttihad
                          ? { background: '#b9df71', color: '#072418' }
                          : undefined
                      }
                    >
                      {row.position ?? idx + 1}
                    </span>
                  </td>
                  <td className="px-2 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <TeamCrest name={teamNameAr} logoUrl={row.logoUrl} />
                      <span
                        className={`truncate ${
                          isIttihad ? 'text-[#b9df71]' : 'text-white'
                        }`}
                      >
                        {teamNameAr}
                      </span>
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-center text-emerald-100/80">
                    {row.played ?? '—'}
                  </td>
                  <td className="px-2 py-2.5 text-center text-emerald-100/80">
                    {row.won ?? '—'}
                  </td>
                  <td
                    dir="ltr"
                    className="hidden px-2 py-2.5 text-center text-emerald-100/80 sm:table-cell"
                  >
                    {gd !== undefined ? (gd > 0 ? `+${gd}` : gd) : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-center text-sm font-black text-[#b9df71]">
                    {row.points ?? '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
