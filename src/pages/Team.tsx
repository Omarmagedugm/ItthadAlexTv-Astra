import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  RefreshCw,
  Shield,
  UserRound,
  Users,
} from 'lucide-react';
import { useAppStore } from '../store';
import {
  fetchTeamData,
  fetchTeamMatch,
  type TeamDataResponse,
  type TeamFixture,
  type TeamLineupPlayer,
  type TeamMatchEvent,
  type TeamPlayer,
  type TeamPlayerPosition,
} from '../lib/teamData';
import {
  POSITION_LABELS_AR,
  POSITION_ORDER,
  splitMatchesByStatus,
} from '../lib/sportscoreNormalize';
import {
  translateCompetitionNameAr,
  translateTeamNameAr,
} from '../lib/teamNamesAr';
import { ITTIHAD_PLAYERS } from '../data/ittihadPlayers';
import { translatePlayerNameAr } from '../lib/playerNamesAr';
import { fetchManagedTeamPlayers } from '../lib/teamPlayersService';

const TABS = [
  { id: 'overview', label: 'نظرة عامة' },
  { id: 'squad', label: 'اللاعبون' },
  { id: 'matches', label: 'المباريات' },
  { id: 'standings', label: 'الترتيب' },
  { id: 'lineup', label: 'التشكيل' },
  { id: 'stats', label: 'إحصائيات' },
] as const;

type TabId = (typeof TABS)[number]['id'];
type MatchFilter = 'all' | 'live' | 'upcoming' | 'previous';

const GREEN = '#0B3D2E';

function EmptyState({ message }: { message: string }) {
  return (
    <div
      className="rounded-2xl border border-dashed border-[#0B3D2E]/30 bg-white/80 p-6 text-center text-sm text-slate-600 dark:border-emerald-400/25 dark:bg-[#0d3324]/70 dark:text-emerald-100/75"
      style={{ minHeight: 112 }}
    >
      {message}
    </div>
  );
}

function Skeleton() {
  return (
    <div aria-label="جارٍ التحميل" className="space-y-3" style={{ minHeight: 280 }}>
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="h-20 animate-pulse rounded-2xl bg-[#0B3D2E]/10 dark:bg-emerald-500/10" />
      ))}
    </div>
  );
}

function formatCairoDateTime(value?: string): string {
  if (!value) return 'لم يحدد التوقيت بعد';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return (
    new Intl.DateTimeFormat('ar-EG', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Africa/Cairo',
    }).format(date) + ' بتوقيت القاهرة'
  );
}

function formatCairoShortDate(value?: string): string {
  if (!value) return 'توقيت غير محدد';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('ar-EG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Africa/Cairo',
  }).format(date);
}

function formatCairoTime(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return (
    new Intl.DateTimeFormat('ar-EG', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Africa/Cairo',
    }).format(date) + ' م/ق'
  ).replace(' م/ق', ' بتوقيت القاهرة');
}

function matchTime(value?: string): number {
  const t = value ? new Date(value).getTime() : NaN;
  return Number.isNaN(t) ? NaN : t;
}

function isIttihadName(name?: string): boolean {
  return /ittihad|alexandria|الاتحاد/i.test(name ?? '');
}

function Crest({ team, logoUrl, size = 'sm' }: { team: string; logoUrl?: string; size?: 'sm' | 'md' | 'lg' }) {
  const [broken, setBroken] = useState(false);
  const dim = size === 'lg' ? 'h-12 w-12' : size === 'md' ? 'h-9 w-9' : 'h-7 w-7';
  if (logoUrl && !broken) {
    return (
      <img
        src={logoUrl}
        alt={team}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className={`${dim} shrink-0 rounded-full border border-slate-200/80 bg-white object-contain p-0.5 shadow-sm dark:border-white/10`}
      />
    );
  }
  const initials = team
    .replace(/[^A-Za-z\u0600-\u06FF ]/g, '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('');
  return (
    <span
      aria-hidden
      className={`${dim} flex shrink-0 items-center justify-center rounded-full bg-[#0B3D2E] text-[10px] font-extrabold text-white shadow-sm`}
    >
      {initials || <Shield className="h-3.5 w-3.5" />}
    </span>
  );
}

function CompetitionBadge({ name, logoUrl }: { name?: string; logoUrl?: string }) {
  const [broken, setBroken] = useState(false);
  if (!name && !logoUrl) return null;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-[#0B3D2E]/8 px-2.5 py-1 text-[11px] font-bold text-[#0B3D2E] dark:bg-emerald-400/15 dark:text-emerald-200">
      {logoUrl && !broken && (
        <img
          src={logoUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className="h-4 w-4 shrink-0 rounded-full bg-white object-contain p-[1px]"
        />
      )}
      <span className="truncate">{name || 'بطولة رسمية'}</span>
    </span>
  );
}

function PlayerAvatar({ name, photoUrl }: { name: string; photoUrl?: string }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
  }, [photoUrl]);
  if (photoUrl && !broken) {
    return (
      <img
        src={photoUrl}
        alt={name}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="h-full w-full object-cover object-top"
      />
    );
  }
  return (
    <div
      role="img"
      aria-label={`لا توجد صورة متاحة للاعب ${name}`}
      className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-emerald-100/85"
      style={{ background: `linear-gradient(155deg, ${GREEN}, #145e46)` }}
    >
      <UserRound className="h-11 w-11 opacity-80" strokeWidth={1.5} />
      <span className="text-[10px] font-semibold tracking-wide opacity-75">الاتحاد السكندري</span>
    </div>
  );
}

function FlagIcon({ src, country }: { src?: string; country: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return null;
  return (
    <img
      src={src}
      alt={country}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className="h-3.5 w-5 shrink-0 rounded-[2px] border border-slate-200/70 object-cover dark:border-white/15"
    />
  );
}

function PlayerCard({ player }: { player: TeamPlayer }) {
  const hasAnyMeta =
    player.age !== undefined || player.heightCm !== undefined || Boolean(player.country);
  const showEnglishName =
    Boolean(player.englishName) && player.englishName !== player.name;

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-[#0B3D2E]/40 hover:shadow-md dark:border-[#1f543e] dark:bg-[#0d3324]">
      <div className="relative aspect-[4/4] w-full overflow-hidden bg-slate-100 dark:bg-[#072418]">
        <PlayerAvatar name={player.name} photoUrl={player.photoUrl} />
        <span
          className="absolute right-2 top-2 rounded-lg px-2 py-0.5 text-[10px] font-bold text-white shadow-sm backdrop-blur-sm"
          style={{ background: 'rgba(11, 61, 46, 0.88)' }}
        >
          {player.positionLabelAr}
        </span>
        {player.jerseyNumber !== undefined && (
          <span
            dir="ltr"
            aria-label={`رقم القميص ${player.jerseyNumber}`}
            className="absolute left-2 top-2 flex h-7 min-w-[28px] items-center justify-center rounded-lg bg-white/95 px-1.5 text-xs font-black text-[#0B3D2E] shadow-sm dark:bg-[#072418]/95 dark:text-[#b9df71]"
          >
            #{player.jerseyNumber}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <div>
          <h3 className="line-clamp-2 text-sm font-extrabold leading-snug text-slate-900 dark:text-white">
            {player.name}
          </h3>
          {showEnglishName && (
            <p dir="ltr" className="mt-0.5 truncate text-right text-[11px] font-medium text-slate-500 dark:text-emerald-100/65">
              {player.englishName}
            </p>
          )}
        </div>

        {(hasAnyMeta || player.profileUrl) && (
          <div className="mt-auto flex flex-wrap items-center justify-between gap-1.5 pt-1 text-[11px] text-slate-600 dark:text-emerald-100/80">
            <div className="flex flex-wrap items-center gap-1.5">
              {player.country && (
                <span className="inline-flex max-w-full items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-semibold dark:bg-[#072418]">
                  <FlagIcon src={player.countryLogo} country={player.country} />
                  <span className="truncate">{player.country}</span>
                </span>
              )}
              {player.age !== undefined && (
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold dark:bg-[#072418]">
                  {player.age} سنة
                </span>
              )}
              {player.heightCm !== undefined && (
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold dark:bg-[#072418]">
                  {player.heightCm} سم
                </span>
              )}
            </div>
            {player.profileUrl && (
              <a
                href={player.profileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[10px] font-bold text-[#0B3D2E] hover:underline dark:text-[#b9df71]"
              >
                <span>Sofascore</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

function getIttihadResultTone(match: TeamFixture): 'win' | 'draw' | 'loss' | null {
  if (match.statusNormalized !== 'finished') return null;
  if (match.homeScore === undefined || match.awayScore === undefined) return null;
  const hs = Number(match.homeScore);
  const as = Number(match.awayScore);
  if (!Number.isFinite(hs) || !Number.isFinite(as)) return null;
  if (hs === as) return 'draw';
  const ittihadHome = isIttihadName(match.homeTeam) || isIttihadName(match.homeSlug);
  const ittihadAway = isIttihadName(match.awayTeam) || isIttihadName(match.awaySlug);
  if (!ittihadHome && !ittihadAway) return null;
  const ittihadWon = (ittihadHome && hs > as) || (ittihadAway && as > hs);
  return ittihadWon ? 'win' : 'loss';
}

function MatchCard({ match }: { match: TeamFixture }) {
  const status = match.statusNormalized ?? 'not_started';
  const isFinished = status === 'finished';
  const isLive = status === 'live';
  const hasScore = match.homeScore !== undefined && match.awayScore !== undefined;
  const resultTone = getIttihadResultTone(match);
  const homeName = translateTeamNameAr(match.homeTeam, match.homeSlug);
  const awayName = translateTeamNameAr(match.awayTeam, match.awaySlug);
  const competitionName = translateCompetitionNameAr(match.competition, match.competitionSlug);

  const statusBadgeClass = isLive
    ? 'bg-red-600 text-white'
    : isFinished
      ? 'bg-slate-200 text-slate-800 dark:bg-white/10 dark:text-slate-100'
      : 'bg-emerald-100 text-[#0B3D2E] dark:bg-emerald-500/20 dark:text-emerald-200';

  const resultRingClass =
    resultTone === 'win'
      ? 'border-r-4 border-r-emerald-500'
      : resultTone === 'loss'
        ? 'border-r-4 border-r-rose-500'
        : resultTone === 'draw'
          ? 'border-r-4 border-r-amber-400'
          : '';

  return (
    <article
      className={`overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm transition hover:border-[#0B3D2E]/35 dark:border-[#1f543e] dark:bg-[#0d3324] ${resultRingClass}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
        <CompetitionBadge name={competitionName} logoUrl={match.competitionLogo} />
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusBadgeClass}`}>
          {isLive && <span className="h-2 w-2 animate-pulse rounded-full bg-white" />}
          {match.statusTextAr || (isLive ? 'جارية' : isFinished ? 'انتهت' : 'لم تبدأ')}
          {isLive && match.liveMinute !== undefined ? ` · ${match.liveMinute}'` : ''}
        </span>
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
        <div className="flex min-w-0 flex-col items-center gap-1.5 text-center sm:flex-row sm:justify-end sm:text-left">
          <span
            className={`truncate text-xs font-extrabold sm:text-sm ${
              isIttihadName(match.homeTeam)
                ? 'text-[#0B3D2E] dark:text-[#b9df71]'
                : 'text-slate-800 dark:text-white'
            }`}
          >
            {homeName}
          </span>
          <Crest team={homeName} logoUrl={match.homeLogo} size="md" />
        </div>

        <div className="flex min-w-[78px] flex-col items-center justify-center">
          {(isFinished || isLive) && hasScore ? (
            <span
              dir="ltr"
              className="rounded-xl px-3 py-1.5 text-lg font-black tracking-wide text-white shadow-sm sm:text-xl"
              style={{ background: isLive ? '#b91c1c' : GREEN }}
            >
              {match.homeScore} - {match.awayScore}
            </span>
          ) : (
            <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-extrabold text-slate-700 dark:bg-[#072418] dark:text-emerald-200">
              VS
            </span>
          )}
          {resultTone && (
            <span
              className={`mt-1 text-[10px] font-bold ${
                resultTone === 'win'
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : resultTone === 'loss'
                    ? 'text-rose-600 dark:text-rose-300'
                    : 'text-amber-700 dark:text-amber-300'
              }`}
            >
              {resultTone === 'win' ? 'فوز الاتحاد' : resultTone === 'loss' ? 'خسارة' : 'تعادل'}
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-col-reverse items-center gap-1.5 text-center sm:flex-row sm:justify-start sm:text-right">
          <Crest team={awayName} logoUrl={match.awayLogo} size="md" />
          <span
            className={`truncate text-xs font-extrabold sm:text-sm ${
              isIttihadName(match.awayTeam)
                ? 'text-[#0B3D2E] dark:text-[#b9df71]'
                : 'text-slate-800 dark:text-white'
            }`}
          >
            {awayName}
          </span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-slate-100 pt-2.5 text-[11px] text-slate-600 dark:border-white/10 dark:text-emerald-100/75">
        <span className="inline-flex items-center gap-1">
          <Calendar className="h-3.5 w-3.5 text-[#0B3D2E] dark:text-emerald-300" />
          {formatCairoShortDate(match.date)}
        </span>
        {match.date && (
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5 text-[#0B3D2E] dark:text-emerald-300" />
            {formatCairoTime(match.date)}
          </span>
        )}
      </div>
    </article>
  );
}

const EVENT_LABELS: Record<string, string> = {
  goal: 'هدف',
  yellow: 'كارت أصفر',
  red: 'كارت أحمر',
  sub: 'تبديل',
};

function EventIcon({ type }: { type: string }) {
  if (type === 'goal') return <span aria-hidden className="text-base">⚽</span>;
  if (type === 'yellow') return <span aria-hidden className="inline-block h-4 w-3 rounded-[2px] bg-yellow-400" />;
  if (type === 'red') return <span aria-hidden className="inline-block h-4 w-3 rounded-[2px] bg-red-500" />;
  return <span aria-hidden className="text-base text-emerald-300">⇄</span>;
}

function LiveMatchCard({ data }: { data: TeamDataResponse }) {
  const pitch = data.pitch;
  if (!pitch.matchHomeTeam || !pitch.matchAwayTeam) return null;
  if (!pitch.live.isLive && pitch.events.length === 0) return null;
  return (
    <article dir="rtl" className="rounded-3xl bg-[#072418] p-4 text-white shadow ring-1 ring-emerald-500/30">
      <div className="flex items-center justify-between text-xs text-emerald-100/85">
        <span>{pitch.live.isLive ? '🔴 متابعة حية' : 'أحداث الماتش'}</span>
        {pitch.live.isLive && pitch.live.minute !== undefined && <span>الدقيقة {pitch.live.minute}&apos;</span>}
      </div>
      <div className="mt-3 flex items-center justify-center gap-4 text-center">
        <span className="flex-1 font-extrabold">{translateTeamNameAr(pitch.matchHomeTeam)}</span>
        <span className="rounded-full bg-white/10 px-4 py-1 text-2xl font-extrabold" dir="ltr">
          {pitch.live.homeScore ?? '–'} - {pitch.live.awayScore ?? '–'}
        </span>
        <span className="flex-1 font-extrabold">{translateTeamNameAr(pitch.matchAwayTeam)}</span>
      </div>
      {pitch.events.length > 0 && (
        <>
          <div aria-hidden className="relative mx-2 mt-5 h-px bg-white/25">
            {pitch.events.map((event, index) => (
              <span
                key={index}
                className="absolute -top-2 flex -translate-x-1/2 flex-col items-center"
                style={{ right: `${Math.min(100, Math.max(0, ((event.minute ?? 0) / 90) * 100))}%` }}
              >
                <EventIcon type={event.type} />
              </span>
            ))}
          </div>
          <ul className="mt-5 space-y-2 text-sm">
            {pitch.events.map((event: TeamMatchEvent, index) => (
              <li key={index} className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2">
                <span className="w-10 shrink-0 rounded-md bg-emerald-900/70 px-1 text-center font-bold" dir="ltr">
                  {event.minute ?? '–'}&apos;
                </span>
                <EventIcon type={event.type} />
                <span className="flex-1">
                  {EVENT_LABELS[event.type] ?? event.type}
                  {event.player ? ` · ${translatePlayerNameAr(event.player)}` : ''}
                  {event.type === 'sub' && event.subInPlayer ? ` ← دخل ${translatePlayerNameAr(event.subInPlayer)}` : ''}
                  {event.team ? (
                    <span className="text-emerald-100/70"> ({translateTeamNameAr(event.team)})</span>
                  ) : null}
                </span>
                {event.score && <strong dir="ltr">{event.score}</strong>}
              </li>
            ))}
          </ul>
        </>
      )}
      {pitch.live.stale && (
        <p className="mt-2 text-xs text-amber-300">آخر لقطة متاحة، والتحديث التالي في الطريق.</p>
      )}
    </article>
  );
}

function pitchPosition(
  player: TeamLineupPlayer,
  index: number,
  formation?: string,
): { right: string; bottom: string } {
  if (player.pitchX !== undefined && player.pitchY !== undefined && (player.pitchX > 0 || player.pitchY > 0)) {
    // Keep the whole marker (circle + name) inside the pitch: remap the
    // provider coordinates into a safe band instead of hugging the edges.
    return {
      right: `${14 + Math.min(1, Math.max(0, player.pitchX)) * 72}%`,
      bottom: `${12 + Math.min(1, Math.max(0, player.pitchY)) * 74}%`,
    };
  }
  const rows = (formation ?? '4-3-3')
    .split('-')
    .map((n) => Number(n))
    .filter((n) => n > 0);
  const lines = [1, ...rows];
  let remaining = index;
  for (let line = 0; line < lines.length; line++) {
    if (remaining < lines[line]) {
      const count = lines[line];
      return {
        right: `${((remaining + 1) / (count + 1)) * 100}%`,
        bottom: `${12 + (line / Math.max(1, lines.length - 1)) * 74}%`,
      };
    }
    remaining -= lines[line];
  }
  return { right: `${14 + (index % 5) * 18}%`, bottom: `${14 + Math.floor(index / 5) * 24}%` };
}

function LineupPitch({ players, formation }: { players: TeamLineupPlayer[]; formation?: string }) {
  return (
    <div
      className="relative mx-auto w-full max-w-md overflow-hidden rounded-3xl shadow"
      style={{ aspectRatio: '3/4.3', background: 'linear-gradient(180deg,#14532d,#166534 55%,#14532d)' }}
    >
      <div aria-hidden className="absolute inset-3 rounded-xl border-2 border-white/40" />
      <div aria-hidden className="absolute left-3 right-3 top-1/2 h-0 border-t-2 border-white/40" />
      <div aria-hidden className="absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/40" />
      <div aria-hidden className="absolute bottom-3 left-1/2 h-14 w-40 -translate-x-1/2 border-2 border-b-0 border-white/40" />
      <div aria-hidden className="absolute left-1/2 top-3 h-14 w-40 -translate-x-1/2 border-2 border-t-0 border-white/40" />
      {players.slice(0, 11).map((player, index) => {
        const pos = pitchPosition(player, index, formation);
        return (
          <div
            key={`${player.name}-${index}`}
            className="absolute flex w-16 flex-col items-center text-center sm:w-24"
            style={{ right: pos.right, bottom: pos.bottom, transform: 'translate(50%,50%)' }}
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-white bg-[#0B3D2E] text-sm font-extrabold text-white shadow sm:h-11 sm:w-11">
              {player.number ?? index + 1}
            </span>
            <span className="mt-1 w-full rounded bg-black/55 px-1 py-0.5 text-[10px] font-bold leading-tight text-white [overflow-wrap:anywhere] sm:text-[11px]">
              {translatePlayerNameAr(player.name)}
            </span>
            {player.position && <span className="text-[10px] text-emerald-100">{player.position}</span>}
          </div>
        );
      })}
    </div>
  );
}

function MatchDetails({ match }: { match: TeamFixture }) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof fetchTeamMatch>> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!open || detail) return;
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    fetchTeamMatch(match.id, controller.signal).then(setDetail).catch(err => { if (err?.name !== 'AbortError') setError(true); }).finally(() => setLoading(false));
    return () => controller.abort();
  }, [open, match.id, detail]);
  return <div className="overflow-hidden rounded-2xl border border-emerald-500/20 bg-[#072418] text-white">
    <MatchCard match={match} />
    <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)} className="flex min-h-11 w-full items-center justify-center gap-2 border-t border-white/10 px-4 text-sm font-bold text-[#b9df71]">
      {open ? 'إخفاء تفاصيل المباراة' : 'عرض التشكيل والأحداث'} {open ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
    </button>
    {open && <div dir="rtl" className="space-y-5 border-t border-white/10 p-3 sm:p-5">
      {loading && <p role="status" className="text-sm text-emerald-100/75">جارٍ تحميل تفاصيل المباراة…</p>}
      {error && <div className="flex items-center justify-between gap-3 text-sm"><span>تعذر تحميل التفاصيل حاليًا.</span><button type="button" onClick={() => { setOpen(false); setTimeout(() => setOpen(true), 0); }} className="rounded-lg bg-white/10 px-3 py-2">إعادة المحاولة</button></div>}
      {detail && <>
        <div className="grid gap-5 lg:grid-cols-2">
          {(['home', 'away'] as const).map(side => <section key={side} className="min-w-0 space-y-3">
            <h3 className="text-center font-extrabold">تشكيل {translateTeamNameAr(side === 'home' ? detail.match.homeTeam : detail.match.awayTeam)} {detail[side].formation ? `(${detail[side].formation})` : ''}</h3>
            {detail[side].lineup.length ? <><LineupPitch players={detail[side].lineup} formation={detail[side].formation} />
              {detail[side].bench.length > 0 && <details className="rounded-xl bg-white/5 p-3 text-sm"><summary className="cursor-pointer font-bold">البدلاء ({detail[side].bench.length})</summary><ul className="mt-2 grid grid-cols-2 gap-2">{detail[side].bench.map((player, index) => <li key={`${player.name}-${index}`}>{player.number ? `${player.number}. ` : ''}{translatePlayerNameAr(player.name)}</li>)}</ul></details>}
            </> : <p className="rounded-xl bg-white/5 p-4 text-center text-sm text-emerald-100/70">التشكيل غير منشور لهذه المباراة.</p>}
          </section>)}
        </div>
        {(detail.home.lineup.length > 0 || detail.away.lineup.length > 0) && <p className="text-center text-xs text-emerald-100/60">مواقع اللاعبين تقريبية حسب المراكز والخطة. {detail.confirmed === false ? 'التشكيل لم يُؤكد بعد.' : ''}</p>}
        <section className="mx-auto max-w-2xl"><h3 className="mb-4 text-center font-extrabold">أحداث المباراة</h3>
          {detail.events.length ? <ol className="relative space-y-3 before:absolute before:bottom-2 before:right-[22px] before:top-2 before:w-px before:bg-emerald-300/30">
            {detail.events.map((event, index) => <li key={`${event.minute}-${index}`} className="relative flex items-start gap-3 rounded-xl bg-white/5 p-3 text-sm">
              <span className="z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0B3D2E]"><EventIcon type={event.type} /></span>
              <span className="w-8 shrink-0 font-bold text-[#b9df71]" dir="ltr">{event.minute ?? '–'}′</span>
              <span className="min-w-0 flex-1"><strong>{EVENT_LABELS[event.type] ?? event.type}</strong> · {event.side === 'home' ? translateTeamNameAr(detail.match.homeTeam) : event.side === 'away' ? translateTeamNameAr(detail.match.awayTeam) : ''}<span className="block text-emerald-100/75">{translatePlayerNameAr(event.player)}{event.type === 'sub' && event.subInPlayer ? ` ← دخل ${translatePlayerNameAr(event.subInPlayer)}` : ''}</span></span>
              {event.score && <b dir="ltr" className="shrink-0">{event.score}</b>}
            </li>)}
          </ol> : <p className="text-center text-sm text-emerald-100/70">لا توجد أحداث منشورة لهذه المباراة.</p>}
        </section>
        <a href="https://sportscore.com/" target="_blank" rel="noopener noreferrer" className="block text-center text-xs text-emerald-100/60 underline">Powered by SportScore</a>
      </>}
    </div>}
  </div>;
}

export default function Team() {
  const appMatches = useAppStore((state) => state.matches);
  const [searchParams, setSearchParams] = useSearchParams();

  const tabFromUrl = searchParams.get('tab') as TabId | null;
  const isValidTab = (value: string | null): value is TabId =>
    Boolean(value && TABS.some((item) => item.id === value));

  const [tab, setTabState] = useState<TabId>(isValidTab(tabFromUrl) ? tabFromUrl : 'overview');

  useEffect(() => {
    if (isValidTab(tabFromUrl)) {
      setTabState(tabFromUrl);
    }
  }, [tabFromUrl]);

  const setTab = (next: TabId) => {
    setTabState(next);
    if (next === 'overview') {
      const updated = new URLSearchParams(searchParams);
      updated.delete('tab');
      setSearchParams(updated, { replace: true });
    } else {
      const updated = new URLSearchParams(searchParams);
      updated.set('tab', next);
      setSearchParams(updated, { replace: true });
    }
  };
  const [positionFilter, setPositionFilter] = useState<'all' | TeamPlayerPosition>('all');
  const [showReviewPlayers, setShowReviewPlayers] = useState(false);
  const [matchFilter, setMatchFilter] = useState<MatchFilter>('all');
  const [data, setData] = useState<TeamDataResponse | null>(null);
  const [managedPlayers, setManagedPlayers] = useState<TeamPlayer[]>(ITTIHAD_PLAYERS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchManagedTeamPlayers()
      .then((res) => {
        if (active && res.players.length > 0) {
          setManagedPlayers(res.players);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchTeamData(controller.signal)
      .then((result) => setData(result))
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          setError('تعذر تحميل البيانات الخارجية حاليًا، وبيانات التطبيق المعروضة هنا محدثة من إدارة القناة.');
        }
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);

  const isLive = Boolean(data?.pitch.live.isLive);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') fetchTeamData().then(setData).catch(() => undefined);
    }, isLive ? 120000 : 300000);
    return () => clearInterval(timer);
  }, [isLive]);

  // SportScore normalized matches
  const sportscoreSplit = useMemo(
    () => splitMatchesByStatus(data?.fixtures ?? []),
    [data?.fixtures],
  );

  // App-managed football matches (kept intact so nothing is ever lost)
  const appFootballMatches = useMemo(
    () => (appMatches || []).filter((match) => match.sport === 'football'),
    [appMatches],
  );

  const now = Date.now();
  const appNextMatch = useMemo(() => {
    const live = appFootballMatches
      .filter((m) => m.status === 'live')
      .sort((a, b) => (matchTime(a.date) || 0) - (matchTime(b.date) || 0))[0];
    if (live) return live;
    return appFootballMatches
      .filter((m) => m.status === 'upcoming' && !m.timeTbd && matchTime(m.date) >= now - 3 * 60 * 60 * 1000)
      .sort((a, b) => matchTime(a.date) - matchTime(b.date))[0];
  }, [appFootballMatches, now]);

  const appLastMatch = useMemo(
    () =>
      appFootballMatches
        .filter((m) => m.status === 'finished' && !Number.isNaN(matchTime(m.date)) && matchTime(m.date) <= now)
        .sort((a, b) => matchTime(b.date) - matchTime(a.date))[0],
    [appFootballMatches, now],
  );

  const nextMatchCard: TeamFixture | null = useMemo(() => {
    if (sportscoreSplit.live.length > 0) return sportscoreSplit.live[0];
    if (sportscoreSplit.upcoming.length > 0) return sportscoreSplit.upcoming[0];
    if (appNextMatch) {
      return {
        id: appNextMatch.id,
        homeTeam: appNextMatch.homeTeam,
        awayTeam: appNextMatch.awayTeam,
        homeLogo: appNextMatch.homeLogo,
        awayLogo: appNextMatch.awayLogo,
        homeScore: appNextMatch.homeScore !== undefined ? String(appNextMatch.homeScore) : undefined,
        awayScore: appNextMatch.awayScore !== undefined ? String(appNextMatch.awayScore) : undefined,
        date: appNextMatch.date,
        competition: appNextMatch.competition,
        statusNormalized: appNextMatch.status === 'live' ? 'live' : 'not_started',
        statusTextAr: appNextMatch.status === 'live' ? 'جارية' : 'لم تبدأ',
        source: 'app',
      };
    }
    return null;
  }, [sportscoreSplit, appNextMatch]);

  const lastMatchCard: TeamFixture | null = useMemo(() => {
    if (sportscoreSplit.previous.length > 0) return sportscoreSplit.previous[0];
    if (appLastMatch) {
      return {
        id: appLastMatch.id,
        homeTeam: appLastMatch.homeTeam,
        awayTeam: appLastMatch.awayTeam,
        homeLogo: appLastMatch.homeLogo,
        awayLogo: appLastMatch.awayLogo,
        homeScore: appLastMatch.homeScore !== undefined ? String(appLastMatch.homeScore) : undefined,
        awayScore: appLastMatch.awayScore !== undefined ? String(appLastMatch.awayScore) : undefined,
        date: appLastMatch.date,
        competition: appLastMatch.competition,
        statusNormalized: 'finished',
        statusTextAr: 'انتهت',
        source: 'app',
      };
    }
    return null;
  }, [sportscoreSplit, appLastMatch]);

  // Managed squad list loaded from Firestore (with instant fallback to bundled Sofascore list)
  const allPlayers: TeamPlayer[] = managedPlayers;
  const verifiedPlayers = useMemo(
    () => allPlayers.filter((p) => !p.needsReview),
    [allPlayers],
  );
  const reviewPlayers = useMemo(
    () => allPlayers.filter((p) => Boolean(p.needsReview)),
    [allPlayers],
  );

  const positionCounts = useMemo(() => {
    const counts: Record<TeamPlayerPosition, number> = {
      goalkeeper: 0,
      defender: 0,
      midfielder: 0,
      forward: 0,
      other: 0,
    };
    for (const p of verifiedPlayers) {
      counts[p.position] = (counts[p.position] ?? 0) + 1;
    }
    return counts;
  }, [verifiedPlayers]);

  const visibleVerifiedGroups = useMemo(() => {
    const positions = positionFilter === 'all' ? POSITION_ORDER : [positionFilter];
    return positions
      .map((pos) => ({
        position: pos,
        label: POSITION_LABELS_AR[pos],
        players: verifiedPlayers.filter((p) => p.position === pos),
      }))
      .filter((group) => group.players.length > 0);
  }, [verifiedPlayers, positionFilter]);

  const visibleReviewPlayers = useMemo(
    () =>
      positionFilter === 'all'
        ? reviewPlayers
        : reviewPlayers.filter((p) => p.position === positionFilter),
    [reviewPlayers, positionFilter],
  );

  const ittihadRow = data?.standings.find((row) => isIttihadName(row.team));
  const lastUpdatedLabel = data?.cacheMeta?.lastSyncedAt ?? data?.updatedAt;

  return (
    <main dir="rtl" className="mx-auto w-full max-w-5xl px-4 pb-28 pt-5 font-sans">
      {/* Hero Header */}
      <header
        className="relative overflow-hidden rounded-3xl p-5 text-white shadow-lg sm:p-6"
        style={{ background: `linear-gradient(135deg, ${GREEN} 0%, #0f523e 60%, #072418 100%)` }}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -left-16 -top-16 h-48 w-48 rounded-full bg-emerald-400/10 blur-2xl"
        />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <Crest
              team={translateTeamNameAr(data?.teamMeta?.name, data?.teamMeta?.slug) || 'الاتحاد السكندري'}
              logoUrl={data?.teamMeta?.logo}
              size="lg"
            />
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#b9df71]">زعيم الثغر · فريق كرة القدم</p>
              <h1 className="text-xl font-extrabold leading-tight sm:text-2xl">
                نادي الاتحاد السكندري
              </h1>
              <p className="mt-1 text-xs text-emerald-50/85 sm:text-sm">
                قائمة اللاعبين، نتائج ومواعيد المباريات، جدول الترتيب والإحصائيات من مصدر متجدد.
              </p>
            </div>
          </div>

          {!loading && (ittihadRow || verifiedPlayers.length > 0) && (
            <div className="grid grid-cols-3 gap-2 sm:flex sm:gap-2.5">
              {ittihadRow && (
                <div className="rounded-2xl bg-white/10 px-3 py-2 text-center backdrop-blur-sm">
                  <div className="text-lg font-black text-[#b9df71]">{ittihadRow.position ?? '—'}</div>
                  <div className="text-[10px] text-emerald-50/85">الترتيب</div>
                </div>
              )}
              {ittihadRow && (
                <div className="rounded-2xl bg-white/10 px-3 py-2 text-center backdrop-blur-sm">
                  <div className="text-lg font-black text-white">{ittihadRow.points ?? '—'}</div>
                  <div className="text-[10px] text-emerald-50/85">نقطة</div>
                </div>
              )}
              {verifiedPlayers.length > 0 && (
                <div className="rounded-2xl bg-white/10 px-3 py-2 text-center backdrop-blur-sm">
                  <div className="text-lg font-black text-white">{verifiedPlayers.length}</div>
                  <div className="text-[10px] text-emerald-50/85">لاعب</div>
                </div>
              )}
            </div>
          )}
        </div>

        {lastUpdatedLabel && (
          <div className="relative mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/15 pt-3 text-[11px] text-emerald-50/85">
            <span className="inline-flex items-center gap-1.5">
              <RefreshCw className="h-3.5 w-3.5 text-[#b9df71]" />
              آخر تحديث ناجح: {formatCairoDateTime(lastUpdatedLabel)}
            </span>
            <span className="text-emerald-100/70">· تحديث تلقائي كل 6 ساعات</span>
          </div>
        )}
      </header>

      {/* Stale cache / fallback notice */}
      {data?.cacheMeta?.isStale && data.cacheMeta.notice && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-300/70 bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:border-amber-400/30 dark:bg-amber-950/50 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{data.cacheMeta.notice}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <nav
        aria-label="أقسام صفحة الفريق"
        className="no-scrollbar mt-4 flex gap-2 overflow-x-auto pb-1"
      >
        {TABS.map((item) => {
          const active = tab === item.id;
          const badge =
            item.id === 'squad' && verifiedPlayers.length > 0
              ? verifiedPlayers.length
              : item.id === 'matches' && (data?.fixtures.length ?? 0) > 0
                ? data!.fixtures.length
                : undefined;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              aria-pressed={active}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition sm:text-sm ${
                active
                  ? 'text-white shadow-sm'
                  : 'border border-[#0B3D2E]/15 bg-white text-[#0B3D2E] hover:bg-[#0B3D2E]/5 dark:border-[#1f543e] dark:bg-[#0d3324] dark:text-emerald-100'
              }`}
              style={active ? { background: GREEN } : undefined}
            >
              <span>{item.label}</span>
              {badge !== undefined && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                    active ? 'bg-white/20 text-white' : 'bg-[#0B3D2E]/10 text-[#0B3D2E] dark:bg-emerald-400/20 dark:text-emerald-200'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <section className="mt-4">
        {loading ? (
          <Skeleton />
        ) : (
          <>
            {error && (
              <p className="mb-3 rounded-2xl border border-amber-300/60 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-950/50 dark:text-amber-200">
                {error}
              </p>
            )}

            {/* OVERVIEW */}
            {tab === 'overview' && (
              <div className="space-y-4">
                {data && <LiveMatchCard data={data} />}

                {sportscoreSplit.live.length > 0 && (
                  <div className="space-y-2.5">
                    <h2 className="text-base font-extrabold text-[#0B3D2E] dark:text-[#b9df71]">
                      مباراة جارية الآن
                    </h2>
                    {sportscoreSplit.live.map((m) => (
                      <MatchCard key={m.id} match={m} />
                    ))}
                  </div>
                )}

                <div className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-2">
                    <h2 className="text-sm font-extrabold text-[#0B3D2E] dark:text-[#b9df71]">
                      المباراة القادمة
                    </h2>
                    {nextMatchCard ? (
                      <MatchCard match={nextMatchCard} />
                    ) : (
                      <EmptyState message="لا توجد مباراة قادمة متاحة حالياً." />
                    )}
                  </div>
                  <div className="space-y-2">
                    <h2 className="text-sm font-extrabold text-[#0B3D2E] dark:text-[#b9df71]">
                      آخر نتيجة
                    </h2>
                    {lastMatchCard ? (
                      <MatchCard match={lastMatchCard} />
                    ) : (
                      <EmptyState message="لا توجد نتيجة سابقة متاحة حالياً." />
                    )}
                  </div>
                </div>

                {/* Squad quick summary */}
                {verifiedPlayers.length > 0 && (
                  <article className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-[#1f543e] dark:bg-[#0d3324]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="inline-flex items-center gap-2 text-base font-extrabold text-[#0B3D2E] dark:text-white">
                        <Users className="h-4 w-4 text-[#0B3D2E] dark:text-[#b9df71]" />
                        تشكيلة الفريق حسب المركز
                      </h2>
                      <button
                        type="button"
                        onClick={() => setTab('squad')}
                        className="rounded-full px-3 py-1 text-xs font-bold text-white"
                        style={{ background: GREEN }}
                      >
                        عرض كل اللاعبين
                      </button>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {(['goalkeeper', 'defender', 'midfielder', 'forward'] as TeamPlayerPosition[]).map((pos) => (
                        <button
                          key={pos}
                          type="button"
                          onClick={() => {
                            setPositionFilter(pos);
                            setTab('squad');
                          }}
                          className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-3 text-center transition hover:border-[#0B3D2E]/40 dark:border-white/10 dark:bg-[#072418]"
                        >
                          <div className="text-xl font-black text-[#0B3D2E] dark:text-[#b9df71]">
                            {positionCounts[pos]}
                          </div>
                          <div className="mt-0.5 text-xs font-bold text-slate-700 dark:text-emerald-100/85">
                            {POSITION_LABELS_AR[pos]}
                          </div>
                        </button>
                      ))}
                    </div>
                  </article>
                )}

                {data?.wikiExtract ? (
                  <article className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-[#1f543e] dark:bg-[#0d3324]">
                    <h2 className="font-extrabold text-[#0B3D2E] dark:text-[#b9df71]">عن النادي</h2>
                    <p className="mt-2 text-sm leading-7 text-slate-700 dark:text-emerald-50/90">
                      {data.wikiExtract}
                    </p>
                    <p className="mt-2 text-xs text-slate-500 dark:text-emerald-100/60">
                      المصدر:{' '}
                      <a href={data.wikiUrl} target="_blank" rel="noopener" className="underline">
                        ويكيبيديا العربية
                      </a>{' '}
                      (CC BY-SA)
                    </p>
                  </article>
                ) : (
                  <EmptyState message={data?.sources.wikipedia.message ?? 'النبذة التاريخية غير متاحة حاليًا.'} />
                )}
              </div>
            )}

            {/* SQUAD / PLAYERS */}
            {tab === 'squad' && (
              <div className="space-y-5">
                {allPlayers.length > 0 ? (
                  <>
                    {/* Position filter pills */}
                    <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                      <button
                        type="button"
                        onClick={() => setPositionFilter('all')}
                        className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                          positionFilter === 'all'
                            ? 'text-white'
                            : 'border border-slate-200 bg-white text-slate-700 dark:border-[#1f543e] dark:bg-[#0d3324] dark:text-emerald-100'
                        }`}
                        style={positionFilter === 'all' ? { background: GREEN } : undefined}
                      >
                        الكل ({verifiedPlayers.length})
                      </button>
                      {POSITION_ORDER.filter((pos) => positionCounts[pos] > 0).map((pos) => (
                        <button
                          key={pos}
                          type="button"
                          onClick={() => setPositionFilter(pos)}
                          className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                            positionFilter === pos
                              ? 'text-white'
                              : 'border border-slate-200 bg-white text-slate-700 dark:border-[#1f543e] dark:bg-[#0d3324] dark:text-emerald-100'
                          }`}
                          style={positionFilter === pos ? { background: GREEN } : undefined}
                        >
                          {POSITION_LABELS_AR[pos]} ({positionCounts[pos]})
                        </button>
                      ))}
                    </div>

                    <p className="rounded-xl border border-[#0B3D2E]/15 bg-[#0B3D2E]/5 px-3 py-2 text-[11px] leading-relaxed text-slate-700 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-100/85">
                      قائمة لاعبي نادي الاتحاد السكندري ({verifiedPlayers.length} لاعب) مقسمة حسب المراكز مع أرقام القمصان وروابط ملفاتهم على Sofascore.
                    </p>

                    {visibleVerifiedGroups.length > 0 ? (
                      visibleVerifiedGroups.map((group) => (
                        <section key={group.position} className="space-y-3">
                          <div className="flex items-center justify-between border-b border-slate-200/80 pb-2 dark:border-white/10">
                            <h2 className="text-base font-extrabold text-[#0B3D2E] dark:text-[#b9df71]">
                              {group.label}
                            </h2>
                            <span className="rounded-full bg-[#0B3D2E]/10 px-2.5 py-0.5 text-xs font-bold text-[#0B3D2E] dark:bg-emerald-400/15 dark:text-emerald-200">
                              {group.players.length}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                            {group.players.map((player) => (
                              <PlayerCard key={player.id} player={player} />
                            ))}
                          </div>
                        </section>
                      ))
                    ) : (
                      <EmptyState message="لا يوجد لاعبون ببيانات مكتملة في هذا المركز حالياً." />
                    )}

                    {/* Collapsible review section for incomplete / unverified / legacy profiles */}
                    {visibleReviewPlayers.length > 0 && (
                      <section className="rounded-2xl border border-dashed border-amber-400/60 bg-amber-50/70 p-4 dark:border-amber-400/30 dark:bg-amber-950/30">
                        <button
                          type="button"
                          onClick={() => setShowReviewPlayers((prev) => !prev)}
                          aria-expanded={showReviewPlayers}
                          className="flex w-full items-center justify-between gap-3 text-right"
                        >
                          <div className="min-w-0">
                            <h3 className="text-sm font-extrabold text-amber-900 dark:text-amber-200">
                              سجلات إضافية غير مكتملة أو قديمة تحتاج مراجعة ({visibleReviewPlayers.length})
                            </h3>
                            <p className="mt-0.5 text-[11px] text-amber-800/80 dark:text-amber-200/75">
                              أسماء من المصدر ينقصها الصورة أو الجنسية، وقد تكون غير محدثة في القائمة الحالية.
                            </p>
                          </div>
                          {showReviewPlayers ? (
                            <ChevronUp className="h-5 w-5 shrink-0 text-amber-900 dark:text-amber-200" />
                          ) : (
                            <ChevronDown className="h-5 w-5 shrink-0 text-amber-900 dark:text-amber-200" />
                          )}
                        </button>
                        {showReviewPlayers && (
                          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                            {visibleReviewPlayers.map((player) => (
                              <PlayerCard key={player.id} player={player} />
                            ))}
                          </div>
                        )}
                      </section>
                    )}
                  </>
                ) : (
                  <EmptyState message="لا يوجد لاعبون حالياً — سيتم إضافة القائمة الجديدة قريباً." />
                )}
              </div>
            )}

            {/* MATCHES */}
            {tab === 'matches' && (
              <div className="space-y-5">
                {(data?.fixtures.length ?? 0) > 0 && (
                  <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                    {([
                      { id: 'all', label: `الكل (${data!.fixtures.length})` },
                      { id: 'live', label: `جارية (${sportscoreSplit.live.length})` },
                      { id: 'upcoming', label: `القادمة (${sportscoreSplit.upcoming.length})` },
                      { id: 'previous', label: `السابقة (${sportscoreSplit.previous.length})` },
                    ] as Array<{ id: MatchFilter; label: string }>).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setMatchFilter(opt.id)}
                        className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                          matchFilter === opt.id
                            ? 'text-white'
                            : 'border border-slate-200 bg-white text-slate-700 dark:border-[#1f543e] dark:bg-[#0d3324] dark:text-emerald-100'
                        }`}
                        style={matchFilter === opt.id ? { background: GREEN } : undefined}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                {(data?.fixtures.length ?? 0) > 0 ? (
                  <>
                    {(matchFilter === 'all' || matchFilter === 'live') && sportscoreSplit.live.length > 0 && (
                      <section className="space-y-3">
                        <h2 className="text-base font-extrabold text-red-600 dark:text-rose-400">
                          مباريات جارية الآن
                        </h2>
                        <div className="grid gap-3">
                          {sportscoreSplit.live.map((m) => (
                            <MatchDetails key={m.id} match={m} />
                          ))}
                        </div>
                      </section>
                    )}

                    {(matchFilter === 'all' || matchFilter === 'upcoming') && (
                      <section className="space-y-3">
                        <h2 className="text-base font-extrabold text-[#0B3D2E] dark:text-[#b9df71]">
                          المباريات القادمة
                        </h2>
                        {sportscoreSplit.upcoming.length > 0 ? (
                          <div className="grid gap-3">
                            {sportscoreSplit.upcoming.map((m) => (
                              <MatchDetails key={m.id} match={m} />
                            ))}
                          </div>
                        ) : (
                          <EmptyState message="لا توجد مباريات قادمة مدرجة من المصدر حالياً." />
                        )}
                      </section>
                    )}

                    {(matchFilter === 'all' || matchFilter === 'previous') && (
                      <section className="space-y-3">
                        <h2 className="text-base font-extrabold text-[#0B3D2E] dark:text-[#b9df71]">
                          المباريات السابقة والنتائج
                        </h2>
                        {sportscoreSplit.previous.length > 0 ? (
                          <div className="grid gap-3">
                            {sportscoreSplit.previous.map((m) => (
                              <MatchDetails key={m.id} match={m} />
                            ))}
                          </div>
                        ) : (
                          <EmptyState message="لا توجد نتائج سابقة مدرجة من المصدر حالياً." />
                        )}
                      </section>
                    )}
                  </>
                ) : (
                  <EmptyState message="لا توجد مباريات متاحة من المصدر الخارجي حالياً." />
                )}

                {/* Preserve admin-entered app matches clearly without hiding them */}
                {appFootballMatches.length > 0 && (
                  <section className="space-y-3 border-t border-slate-200/80 pt-5 dark:border-white/10">
                    <h2 className="text-sm font-extrabold text-slate-700 dark:text-emerald-100/85">
                      مباريات مسجلة عبر إدارة القناة
                    </h2>
                    <div className="grid gap-3">
                      {appFootballMatches.map((m) => (
                        <MatchCard
                          key={`app-${m.id}`}
                          match={{
                            id: m.id,
                            homeTeam: m.homeTeam,
                            awayTeam: m.awayTeam,
                            homeLogo: m.homeLogo,
                            awayLogo: m.awayLogo,
                            homeScore: m.homeScore !== undefined ? String(m.homeScore) : undefined,
                            awayScore: m.awayScore !== undefined ? String(m.awayScore) : undefined,
                            date: m.date,
                            competition: m.competition,
                            statusNormalized:
                              m.status === 'finished'
                                ? 'finished'
                                : m.status === 'live'
                                  ? 'live'
                                  : 'not_started',
                            statusTextAr:
                              m.status === 'finished'
                                ? 'انتهت'
                                : m.status === 'live'
                                  ? 'جارية'
                                  : 'لم تبدأ',
                            source: 'app',
                          }}
                        />
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}

            {/* STANDINGS */}
            {tab === 'standings' &&
              ((data?.standings.length ?? 0) > 0 ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CompetitionBadge
                      name={translateCompetitionNameAr(data?.standingsMeta?.competition) || 'جدول الترتيب'}
                      logoUrl={data?.standingsMeta?.competitionLogo}
                    />
                    <p className="text-[11px] text-slate-500 dark:text-emerald-100/65">
                      الجدول من SportScore ويتجدد كل 6 ساعات.
                      {data?.standingsMeta?.season ? ` الموسم: ${data.standingsMeta.season}.` : ''}
                      {data?.standingsMeta?.round ? ` الجولة: ${data.standingsMeta.round}.` : ''}
                    </p>
                  </div>
                  <div className="overflow-x-auto rounded-3xl bg-[#072418] text-white shadow ring-1 ring-emerald-500/20">
                    <table className="w-full min-w-[540px] text-sm">
                      <thead>
                        <tr className="border-b border-white/15 text-emerald-100/75">
                          {['#', 'الفريق', 'ل', 'ف', 'ت', 'خ', '+/-', 'ن'].map((head) => (
                            <th key={head} className="px-3 py-3 text-right font-bold">
                              {head}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {data!.standings.map((row, index) => {
                          const isIttihad = isIttihadName(row.team);
                          const gd =
                            row.goalDifference ??
                            (row.goalsFor !== undefined && row.goalsAgainst !== undefined
                              ? row.goalsFor - row.goalsAgainst
                              : undefined);
                          return (
                            <tr
                              key={`${row.team}-${index}`}
                              className="border-b border-white/5"
                              style={
                                isIttihad
                                  ? { background: 'rgba(185, 223, 113, 0.16)', fontWeight: 800 }
                                  : undefined
                              }
                            >
                              <td className="px-3 py-2.5">
                                <span
                                  className="inline-block border-r-4 pr-1.5"
                                  style={{ borderColor: isIttihad ? '#b9df71' : 'transparent' }}
                                >
                                  {row.position ?? index + 1}
                                </span>
                              </td>
                              <td className="px-3 py-2.5">
                                <span className="flex items-center gap-2">
                                  <Crest team={translateTeamNameAr(row.team)} logoUrl={row.logoUrl} />
                                  <span className="truncate">{translateTeamNameAr(row.team)}</span>
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-emerald-50/80">{row.played ?? '—'}</td>
                              <td className="px-3 py-2.5 text-emerald-50/80">{row.won ?? '—'}</td>
                              <td className="px-3 py-2.5 text-emerald-50/80">{row.drawn ?? '—'}</td>
                              <td className="px-3 py-2.5 text-emerald-50/80">{row.lost ?? '—'}</td>
                              <td className="px-3 py-2.5 text-emerald-50/80" dir="ltr">
                                {gd !== undefined ? (gd > 0 ? `+${gd}` : gd) : '—'}
                              </td>
                              <td className="px-3 py-2.5 text-base font-extrabold text-[#b9df71]">
                                {row.points ?? '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <EmptyState message="جدول الترتيب غير متاح حاليًا." />
              ))}

            {/* LINEUP */}
            {tab === 'lineup' &&
              ((data?.pitch.lineup.length ?? 0) > 0 ? (
                <div className="space-y-4">
                  <p className="text-sm font-bold text-[#0B3D2E] dark:text-[#b9df71]">
                    {data!.pitch.lineupSource === 'previous'
                      ? 'تشكيل الاتحاد السكندري في آخر مباراة متاحة'
                      : 'تشكيل الاتحاد السكندري'}
                    {data!.pitch.formation ? ` (${data!.pitch.formation})` : ''}
                    {' — '}
                    {data!.pitch.lineupSource === 'previous'
                      ? 'تشكيل سابق من المصدر'
                      : data!.pitch.lineupConfirmed === true
                        ? 'مؤكد'
                        : data!.pitch.lineupConfirmed === false
                          ? 'متوقع، ليس رسميًا بعد'
                          : 'آخر ماتش متاح'}
                    {(data!.pitch.lineupMatchHomeTeam ?? data!.pitch.matchHomeTeam) &&
                    (data!.pitch.lineupMatchAwayTeam ?? data!.pitch.matchAwayTeam)
                      ? ` · ${translateTeamNameAr(data!.pitch.lineupMatchHomeTeam ?? data!.pitch.matchHomeTeam)} × ${translateTeamNameAr(data!.pitch.lineupMatchAwayTeam ?? data!.pitch.matchAwayTeam)}`
                      : ''}
                    {(data!.pitch.lineupMatchDate ?? data!.pitch.matchDate)
                      ? ` · ${formatCairoDateTime(data!.pitch.lineupMatchDate ?? data!.pitch.matchDate!)}`
                      : ''}
                  </p>
                  {data && <LiveMatchCard data={data} />}
                  <LineupPitch players={data!.pitch.lineup} formation={data!.pitch.formation} />
                  <p className="text-xs text-slate-500 dark:text-emerald-100/65">توزيع اللاعبين على الملعب تقريبي حسب المراكز والخطة المتاحة من المصدر.</p>
                  {(data!.pitch.bench.length ?? 0) > 0 && (
                    <article className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-[#1f543e] dark:bg-[#0d3324]">
                      <h2 className="font-extrabold text-[#0B3D2E] dark:text-[#b9df71]">البدلاء</h2>
                      <ul className="mt-2 grid gap-1 text-sm text-slate-800 sm:grid-cols-2 dark:text-emerald-50">
                        {data!.pitch.bench.map((player, index) => (
                          <li key={`${player.name}-${index}`}>
                            {player.number !== undefined ? `${player.number}. ` : ''}
                            {translatePlayerNameAr(player.name)}
                            {player.position ? ` (${player.position})` : ''}
                          </li>
                        ))}
                      </ul>
                    </article>
                  )}
                </div>
              ) : (
                <EmptyState message={data?.pitch.status.status === 'unavailable' ? data.pitch.status.message : 'لم ينشر SportScore تشكيلًا متاحًا لهذه المباراة بعد.'} />
              ))}

            {/* STATS */}
            {tab === 'stats' && (
              <div className="space-y-4">
                {data && <LiveMatchCard data={data} />}
                {(data?.pitch.stats.length ?? 0) > 0 ? (
                  <article className="rounded-3xl bg-[#072418] p-4 text-white shadow ring-1 ring-emerald-500/20">
                    <h2 className="font-extrabold">إحصائيات الاتحاد السكندري</h2>
                    <p className="mt-1 text-xs text-emerald-100/70">
                      {data!.pitch.matchHomeTeam && data!.pitch.matchAwayTeam
                        ? `${translateTeamNameAr(data!.pitch.matchHomeTeam)} × ${translateTeamNameAr(data!.pitch.matchAwayTeam)}`
                        : ''}
                      {data!.pitch.matchDate ? ` · ${formatCairoDateTime(data!.pitch.matchDate)}` : ''}
                    </p>
                    <ul className="mt-3 space-y-2 text-sm">
                      {data!.pitch.stats.map((stat) => (
                        <li
                          key={stat.label}
                          className="flex items-center justify-between gap-3 border-b border-white/10 pb-2"
                        >
                          <span className="text-emerald-50/85">{stat.label}</span>
                          <strong className="text-base text-[#b9df71]">{stat.value ?? '—'}</strong>
                        </li>
                      ))}
                    </ul>
                  </article>
                ) : (
                  <EmptyState message={data?.pitch.status.status === 'unavailable' ? data.pitch.status.message : 'لم يوفر SportScore إحصائيات تفصيلية لهذه المباراة. ستظهر هنا عند توفرها.'} />
                )}
                {(data?.topScorers.length ?? 0) > 0 && (
                  <article className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-[#1f543e] dark:bg-[#0d3324]">
                    <h2 className="font-extrabold text-[#0B3D2E] dark:text-[#b9df71]">هدافو الاتحاد</h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-emerald-100/65">
                      من مصدر خارجي وقد يتأخر عن آخر الجولات.
                    </p>
                    <ul className="mt-2 space-y-1 text-sm text-slate-800 dark:text-emerald-50">
                      {data!.topScorers.map((scorer, index) => (
                        <li key={`${scorer.player}-${index}`} className="flex justify-between gap-3">
                          <span>
                            {index + 1}. {translatePlayerNameAr(scorer.player)}
                          </span>
                          <strong>{scorer.goals ?? '—'} هدف</strong>
                        </li>
                      ))}
                    </ul>
                  </article>
                )}
                {(data?.extras.ratings.length ?? 0) > 0 && (
                  <article className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-[#1f543e] dark:bg-[#0d3324]">
                    <h2 className="font-extrabold text-[#0B3D2E] dark:text-[#b9df71]">
                      تقييمات لاعبي الاتحاد
                    </h2>
                    <ul className="mt-2 space-y-1 text-sm text-slate-800 dark:text-emerald-50">
                      {data!.extras.ratings.map((row) => (
                        <li key={row.player} className="flex justify-between gap-3">
                          <span>{translatePlayerNameAr(row.player)}</span>
                          <strong>{row.rating}</strong>
                        </li>
                      ))}
                    </ul>
                  </article>
                )}
                {data?.extras.headToHead && (
                  <article className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-[#1f543e] dark:bg-[#0d3324]">
                    <h2 className="font-extrabold text-[#0B3D2E] dark:text-[#b9df71]">
                      المواجهات المباشرة مع {data.extras.headToHead.opponent}
                    </h2>
                    <p className="mt-2 text-sm text-slate-800 dark:text-emerald-50">
                      لعبا {data.extras.headToHead.played ?? '—'} · فوز الاتحاد{' '}
                      {data.extras.headToHead.ittihadWins ?? '—'} · تعادل{' '}
                      {data.extras.headToHead.draws ?? '—'} · فوز المنافس{' '}
                      {data.extras.headToHead.opponentWins ?? '—'}
                    </p>
                  </article>
                )}
              </div>
            )}

          </>
        )}
      </section>

      <footer className="mt-8 text-center text-xs text-slate-500 dark:text-emerald-100/65">
        <a
          href="https://sportscore.com/"
          target="_blank"
          rel="noopener"
          className="font-bold underline transition hover:text-[#0B3D2E] dark:hover:text-[#b9df71]"
        >
          Powered by SportScore
        </a>
      </footer>
    </main>
  );
}

