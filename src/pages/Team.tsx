import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppStore } from '../store';
import { fetchTeamData, type TeamDataResponse, type TeamLineupPlayer, type TeamMatchEvent } from '../lib/teamData';

const TABS = [
  { id: 'overview', label: 'نظرة عامة' },
  { id: 'matches', label: 'الماتشات' },
  { id: 'standings', label: 'الترتيب' },
  { id: 'lineup', label: 'التشكيل' },
  { id: 'stats', label: 'إحصائيات' },
  { id: 'news', label: 'أخبار' },
  { id: 'videos', label: 'فيديوهات' },
] as const;

type TabId = (typeof TABS)[number]['id'];

const GREEN = '#0B3D2E';

function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-emerald-900/30 bg-white/60 p-6 text-center text-sm text-slate-600" style={{ minHeight: 120 }}>
      {message}
    </div>
  );
}

function Skeleton() {
  return (
    <div aria-label="جارٍ التحميل" className="space-y-3" style={{ minHeight: 320 }}>
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="h-16 animate-pulse rounded-2xl bg-emerald-900/10" />
      ))}
    </div>
  );
}

function formatDate(value?: string): string {
  if (!value) return 'لم يحدد التوقيت بعد';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('ar-EG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Africa/Cairo',
  }).format(date) + ' بتوقيت مصر';
}

function matchTime(value?: string): number {
  const t = value ? new Date(value).getTime() : NaN;
  return Number.isNaN(t) ? NaN : t;
}

function SafeImage({ src, alt }: { src?: string; alt: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return (
      <div role="img" aria-label={alt} className="flex aspect-video w-full items-center justify-center text-2xl font-extrabold text-white" style={{ background: `linear-gradient(135deg, ${GREEN}, #0e5a42)` }}>
        الاتحاد
      </div>
    );
  }
  return <img src={src} alt={alt} width={640} height={360} loading="lazy" onError={() => setBroken(true)} className="aspect-video w-full object-cover" />;
}

const PUBLIC_PITCH_MESSAGE = 'التشكيل والإحصائيات المتقدمة غير متاحين حاليًا، وسيظهران هنا فور توفرهما.';


function Crest({ team, logoUrl }: { team: string; logoUrl?: string }) {
  const [broken, setBroken] = useState(false);
  if (logoUrl && !broken) {
    return <img src={logoUrl} alt="" width={28} height={28} loading="lazy" onError={() => setBroken(true)} className="h-7 w-7 shrink-0 rounded-full bg-white object-contain" />;
  }
  const initials = team.replace(/[^A-Za-z\u0600-\u06FF ]/g, '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('');
  return (
    <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-[10px] font-extrabold text-white">
      {initials || '؟'}
    </span>
  );
}

const EVENT_LABELS: Record<string, string> = {
  goal: 'هدف', yellow: 'كارت أصفر', red: 'كارت أحمر', sub: 'تبديل',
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
    <article dir="rtl" className="rounded-3xl bg-[#0d1526] p-4 text-white shadow">
      <div className="flex items-center justify-between text-xs text-slate-300">
        <span>{pitch.live.isLive ? '🔴 متابعة حية' : 'أحداث الماتش'}</span>
        {pitch.live.isLive && pitch.live.minute !== undefined && <span>الدقيقة {pitch.live.minute}'</span>}
      </div>
      <div className="mt-3 flex items-center justify-center gap-4 text-center">
        <span className="flex-1 font-extrabold">{pitch.matchHomeTeam}</span>
        <span className="rounded-full bg-white/10 px-4 py-1 text-2xl font-extrabold" dir="ltr">
          {pitch.live.homeScore ?? '–'} - {pitch.live.awayScore ?? '–'}
        </span>
        <span className="flex-1 font-extrabold">{pitch.matchAwayTeam}</span>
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
                <span className="w-10 shrink-0 rounded-md bg-emerald-900/70 px-1 text-center font-bold" dir="ltr">{event.minute ?? '–'}'</span>
                <EventIcon type={event.type} />
                <span className="flex-1">
                  {EVENT_LABELS[event.type] ?? event.type}
                  {event.player ? ` · ${event.player}` : ''}
                  {event.type === 'sub' && event.subInPlayer ? ` ← دخل ${event.subInPlayer}` : ''}
                  {event.team ? <span className="text-slate-400"> ({event.team})</span> : null}
                </span>
                {event.score && <strong dir="ltr">{event.score}</strong>}
              </li>
            ))}
          </ul>
        </>
      )}
      {pitch.live.stale && <p className="mt-2 text-xs text-amber-300">آخر لقطة متاحة، والتحديث التالي في الطريق.</p>}
    </article>
  );
}

function pitchPosition(player: TeamLineupPlayer, index: number, total: number, formation?: string): { right: string; bottom: string } {
  if (player.pitchX !== undefined && player.pitchY !== undefined && (player.pitchX > 0 || player.pitchY > 0)) {
    return { right: `${Math.min(92, Math.max(8, player.pitchX * 100))}%`, bottom: `${Math.min(92, Math.max(4, player.pitchY * 100))}%` };
  }
  const rows = (formation ?? '4-3-3').split('-').map((n) => Number(n)).filter((n) => n > 0);
  const lines = [1, ...rows];
  let remaining = index;
  for (let line = 0; line < lines.length; line++) {
    if (remaining < lines[line]) {
      const count = lines[line];
      return {
        right: `${((remaining + 1) / (count + 1)) * 100}%`,
        bottom: `${6 + (line / Math.max(1, lines.length - 1)) * 84}%`,
      };
    }
    remaining -= lines[line];
  }
  return { right: `${((index % 5) + 1) * 16}%`, bottom: `${10 + Math.floor(index / 5) * 18}%` };
}

function LineupPitch({ players, formation }: { players: TeamLineupPlayer[]; formation?: string }) {
  return (
    <div className="relative mx-auto w-full max-w-md overflow-hidden rounded-3xl shadow" style={{ aspectRatio: '3/4', background: 'linear-gradient(180deg,#14532d,#166534 55%,#14532d)' }}>
      <div aria-hidden className="absolute inset-3 rounded-xl border-2 border-white/40" />
      <div aria-hidden className="absolute left-3 right-3 top-1/2 h-0 border-t-2 border-white/40" />
      <div aria-hidden className="absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/40" />
      <div aria-hidden className="absolute bottom-3 left-1/2 h-14 w-40 -translate-x-1/2 border-2 border-b-0 border-white/40" />
      <div aria-hidden className="absolute left-1/2 top-3 h-14 w-40 -translate-x-1/2 border-2 border-t-0 border-white/40" />
      {players.slice(0, 11).map((player, index) => {
        const pos = pitchPosition(player, index, players.length, formation);
        return (
          <div key={`${player.name}-${index}`} className="absolute flex w-20 -translate-x-1/2 translate-y-1/2 flex-col items-center text-center" style={{ right: pos.right, bottom: pos.bottom, transform: 'translate(50%,50%)' }}>
            <span className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-white bg-[#0B3D2E] text-sm font-extrabold text-white shadow">
              {player.number ?? index + 1}
            </span>
            <span className="mt-1 max-w-full truncate rounded bg-black/55 px-1.5 py-0.5 text-[11px] font-bold text-white">{player.name}</span>
            {player.position && <span className="text-[10px] text-emerald-100">{player.position}</span>}
          </div>
        );
      })}
    </div>
  );
}

export default function Team() {
  const news = useAppStore((state) => state.news);
  const media = useAppStore((state) => state.media);
  const matches = useAppStore((state) => state.matches);
  const mediaPlaylists = useAppStore((state) => state.mediaPlaylists);
  const [tab, setTab] = useState<TabId>('overview');
  const [data, setData] = useState<TeamDataResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchTeamData(controller.signal)
      .then((result) => setData(result))
      .catch((err) => {
        if (err?.name !== 'AbortError') setError('تعذر تحميل البيانات الخارجية حاليًا، وبيانات التطبيق المعروضة هنا محدثة من إدارة القناة.');
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);

  const isLive = Boolean(data?.pitch.live.isLive);
  useEffect(() => {
    if (!isLive) return;
    const timer = setInterval(() => {
      fetchTeamData().then(setData).catch(() => undefined);
    }, 30000);
    return () => clearInterval(timer);
  }, [isLive]);

  const footballMatches = useMemo(
    () => (matches || []).filter((match) => match.sport === 'football'),
    [matches],
  );
  const now = Date.now();
  const nextMatch = useMemo(() => {
    const live = footballMatches.filter((m) => m.status === 'live')
      .sort((a, b) => (matchTime(a.date) || 0) - (matchTime(b.date) || 0))[0];
    if (live) return live;
    return footballMatches
      .filter((m) => m.status === 'upcoming' && !m.timeTbd && matchTime(m.date) >= now - 3 * 60 * 60 * 1000)
      .sort((a, b) => matchTime(a.date) - matchTime(b.date))[0];
  }, [footballMatches, now]);
  const lastMatch = useMemo(
    () => footballMatches
      .filter((m) => m.status === 'finished' && !Number.isNaN(matchTime(m.date)) && matchTime(m.date) <= now)
      .sort((a, b) => matchTime(b.date) - matchTime(a.date))[0],
    [footballMatches, now],
  );
  const sortedMatches = useMemo(() => {
    const upcoming = footballMatches
      .filter((m) => m.status !== 'finished' && (m.status === 'live' || Number.isNaN(matchTime(m.date)) || matchTime(m.date) >= now - 3 * 60 * 60 * 1000))
      .sort((a, b) => (matchTime(a.date) || Number.MAX_SAFE_INTEGER) - (matchTime(b.date) || Number.MAX_SAFE_INTEGER));
    const finished = footballMatches
      .filter((m) => m.status === 'finished')
      .sort((a, b) => (matchTime(b.date) || 0) - (matchTime(a.date) || 0));
    return [...upcoming, ...finished];
  }, [footballMatches, now]);
  const videos = useMemo(() => {
    const playlistTitle = new Map((mediaPlaylists || []).map((pl) => [pl.id, pl.title || '']));
    const all = (media || []).filter((item) => item.type === 'video');
    const football = all.filter((item) => /قدم/.test(playlistTitle.get(item.playlistId || '') || ''));
    const pool = football.length ? football : all.filter((item) => {
      const pl = playlistTitle.get(item.playlistId || '') || '';
      return !/سلة|برامج|طائرة|يد/.test(pl) && !/كرة السلة|سلة|طائرة/.test(item.title || '');
    });
    return pool.slice(0, 24);
  }, [media, mediaPlaylists]);
  const latestNews = useMemo(
    () => (news || [])
      .filter((item) => !/سلة|ألعاب أخرى|طائرة|يد/.test(item.category || ''))
      .filter((item) => /قدم|الفريق|انتقالات|تقارير|النادي/.test(item.category || '') || !/كرة السلة|السلة|الطائرة/.test(item.title || ''))
      .slice(0, 24),
    [news],
  );
  const ittihadRow = data?.standings.find((row) => /ittihad|الاتحاد/i.test(row.team));

  return (
    <main dir="rtl" className="mx-auto w-full max-w-5xl px-4 pb-28 pt-6">
      <header className="rounded-3xl p-6 text-white shadow" style={{ background: `linear-gradient(135deg, ${GREEN}, #0e5a42)` }}>
        <h1 className="text-2xl font-extrabold">صفحة الفريق</h1>
        <p className="mt-1 text-sm text-emerald-50/90">الاتحاد السكندري — الماتشات والترتيب والتشكيل والإحصائيات والأخبار والفيديوهات في مكان واحد.</p>
        {ittihadRow && (
          <p className="mt-3 text-sm font-bold">
            المركز في جدول المصدر الخارجي: {ittihadRow.position ?? '—'}
            {ittihadRow.points !== undefined ? ` · ${ittihadRow.points} نقطة` : ''}
          </p>
        )}
        {data?.updatedAt && (
          <p className="mt-1 text-xs text-emerald-50/80">وقت جلب البيانات الخارجية: {formatDate(data.updatedAt)} — وقد يتأخر المصدر عن آخر الجولات</p>
        )}
      </header>

      <nav aria-label="أقسام صفحة الفريق" className="mt-4 flex gap-2 overflow-x-auto pb-1">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            aria-pressed={tab === item.id}
            className="shrink-0 rounded-full px-4 py-2 text-sm font-bold transition"
            style={tab === item.id ? { background: GREEN, color: '#fff' } : { background: 'rgba(11,61,46,0.08)', color: GREEN }}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <section className="mt-4">
        {loading && tab !== 'news' && tab !== 'videos' ? (
          <Skeleton />
        ) : (
          <>
            {error && tab !== 'news' && tab !== 'videos' && (
              <p className="mb-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">{error}</p>
            )}

            {tab === 'overview' && (
              <div className="space-y-4">
                {data && <LiveMatchCard data={data} />}
                <div className="grid gap-3 sm:grid-cols-2">
                  <article className="rounded-2xl bg-white p-4 shadow-sm" style={{ minHeight: 120 }}>
                    <h2 className="font-extrabold" style={{ color: GREEN }}>الماتش الجاي</h2>
                    {nextMatch ? (
                      <p className="mt-2 text-sm">{nextMatch.homeTeam} × {nextMatch.awayTeam}<br />{formatDate(nextMatch.date)}{nextMatch.competition ? ` · ${nextMatch.competition}` : ''}</p>
                    ) : <p className="mt-2 text-sm text-slate-600">لا ماتش قادم مسجل في التطبيق حاليًا.</p>}
                  </article>
                  <article className="rounded-2xl bg-white p-4 shadow-sm" style={{ minHeight: 120 }}>
                    <h2 className="font-extrabold" style={{ color: GREEN }}>آخر نتيجة</h2>
                    {lastMatch ? (
                      <p className="mt-2 text-sm">{lastMatch.homeTeam}: {lastMatch.homeScore}<br />{lastMatch.awayTeam}: {lastMatch.awayScore}<br /><span className="text-slate-600">{formatDate(lastMatch.date)}{lastMatch.competition ? ` · ${lastMatch.competition}` : ''}</span></p>
                    ) : <p className="mt-2 text-sm text-slate-600">لا نتيجة مسجلة في التطبيق حاليًا.</p>}
                  </article>
                </div>
                {data?.wikiExtract ? (
                  <article className="rounded-2xl bg-white p-4 shadow-sm">
                    <h2 className="font-extrabold" style={{ color: GREEN }}>عن النادي</h2>
                    <p className="mt-2 text-sm leading-7 text-slate-700">{data.wikiExtract}</p>
                    <p className="mt-2 text-xs text-slate-500">
                      المصدر: <a href={data.wikiUrl} target="_blank" rel="noopener" className="underline">ويكيبيديا العربية</a> (CC BY-SA)
                    </p>
                  </article>
                ) : (
                  <EmptyState message={data?.sources.wikipedia.message ?? 'النبذة التاريخية غير متاحة حاليًا.'} />
                )}
              </div>
            )}

            {tab === 'matches' && (
              <div className="space-y-3">
                {sortedMatches.length > 0 ? sortedMatches.map((match) => (
                  <article key={match.id} className="rounded-2xl bg-white p-4 shadow-sm">
                    <p className="font-bold">{match.homeTeam} × {match.awayTeam}</p>
                    <p className="mt-1 text-sm text-slate-600">
                      {match.status === 'finished' || match.status === 'live'
                        ? `${match.homeTeam}: ${match.homeScore} · ${match.awayTeam}: ${match.awayScore} · ${formatDate(match.date)}`
                        : formatDate(match.date)}
                      {match.competition ? ` · ${match.competition}` : ''}
                    </p>
                  </article>
                )) : <EmptyState message="لا ماتشات مسجلة في التطبيق حاليًا." />}
              </div>
            )}

            {tab === 'standings' && (
              (data?.standings.length ?? 0) > 0 ? (
                <div>
                  <p className="mb-2 text-xs text-slate-500">
                    الجدول من مصدر خارجي وقد يتأخر عن آخر الجولات، فتحقق من تاريخه قبل الاعتماد عليه.
                    {data?.standingsMeta?.season ? ` الموسم: ${data.standingsMeta.season}.` : ''}
                    {data?.standingsMeta?.round ? ` الجولة: ${data.standingsMeta.round}.` : ''}
                  </p>
                  <div className="overflow-x-auto rounded-3xl bg-[#0d1526] text-white shadow">
                    <table className="w-full min-w-[520px] text-sm">
                      <thead>
                        <tr className="border-b border-white/15 text-slate-400">
                          {['#', 'الفريق', 'ل', 'ف', 'ت', 'خ', '+/-', 'ن'].map((head) => (
                            <th key={head} className="px-3 py-3 text-right font-bold">{head}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {data!.standings.map((row, index) => {
                          const isIttihad = /ittihad|الاتحاد/i.test(row.team);
                          const gd = row.goalDifference ?? (row.goalsFor !== undefined && row.goalsAgainst !== undefined ? row.goalsFor - row.goalsAgainst : undefined);
                          return (
                            <tr key={`${row.team}-${index}`} className="border-b border-white/5" style={isIttihad ? { background: 'rgba(22,163,74,0.22)', fontWeight: 800 } : undefined}>
                              <td className="px-3 py-2.5">
                                <span className="inline-block border-r-4 pr-1" style={{ borderColor: isIttihad ? '#22c55e' : 'transparent' }}>{row.position ?? index + 1}</span>
                              </td>
                              <td className="px-3 py-2.5">
                                <span className="flex items-center gap-2"><Crest team={row.team} logoUrl={row.logoUrl} />{row.team}</span>
                              </td>
                              <td className="px-3 py-2.5 text-slate-300">{row.played ?? '—'}</td>
                              <td className="px-3 py-2.5 text-slate-300">{row.won ?? '—'}</td>
                              <td className="px-3 py-2.5 text-slate-300">{row.drawn ?? '—'}</td>
                              <td className="px-3 py-2.5 text-slate-300">{row.lost ?? '—'}</td>
                              <td className="px-3 py-2.5 text-slate-300" dir="ltr">{gd ?? '—'}</td>
                              <td className="px-3 py-2.5 text-base font-extrabold">{row.points ?? '—'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : <EmptyState message="جدول الترتيب غير متاح حاليًا." />
            )}

            {tab === 'lineup' && (
              (data?.pitch.lineup.length ?? 0) > 0 ? (
                <div className="space-y-4">
                  <p className="text-sm font-bold" style={{ color: GREEN }}>
                    {data!.pitch.lineupSource === 'previous' ? 'تشكيل الاتحاد السكندري في الماتش السابق' : 'تشكيل الاتحاد السكندري'}{data!.pitch.formation ? ` (${data!.pitch.formation})` : ''}
                    {' — '}
                    {data!.pitch.lineupSource === 'previous' ? 'آخر تشكيل لعب به الفريق' : data!.pitch.lineupConfirmed === true ? 'مؤكد' : data!.pitch.lineupConfirmed === false ? 'متوقع، ليس رسميًا بعد' : 'آخر ماتش متاح'}
                    {(data!.pitch.lineupMatchHomeTeam ?? data!.pitch.matchHomeTeam) && (data!.pitch.lineupMatchAwayTeam ?? data!.pitch.matchAwayTeam) ? ` · ${data!.pitch.lineupMatchHomeTeam ?? data!.pitch.matchHomeTeam} × ${data!.pitch.lineupMatchAwayTeam ?? data!.pitch.matchAwayTeam}` : ''}
                    {(data!.pitch.lineupMatchDate ?? data!.pitch.matchDate) ? ` · ${formatDate(data!.pitch.lineupMatchDate ?? data!.pitch.matchDate!)}` : ''}
                  </p>
                  {data && <LiveMatchCard data={data} />}
                  <LineupPitch players={data!.pitch.lineup} formation={data!.pitch.formation} />
                  {(data!.pitch.bench.length ?? 0) > 0 && (
                    <article className="rounded-2xl bg-white p-4 shadow-sm">
                      <h2 className="font-extrabold" style={{ color: GREEN }}>البدلاء</h2>
                      <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                        {data!.pitch.bench.map((player, index) => (
                          <li key={`${player.name}-${index}`}>{player.number !== undefined ? `${player.number}. ` : ''}{player.name}{player.position ? ` (${player.position})` : ''}</li>
                        ))}
                      </ul>
                    </article>
                  )}
                </div>
              ) : <EmptyState message={PUBLIC_PITCH_MESSAGE} />
            )}

            {tab === 'stats' && (
              <div className="space-y-4">
                {data && <LiveMatchCard data={data} />}
                {(data?.pitch.stats.length ?? 0) > 0 ? (
                  <article className="rounded-3xl bg-[#0d1526] p-4 text-white shadow">
                    <h2 className="font-extrabold">إحصائيات الاتحاد السكندري</h2>
                    <p className="mt-1 text-xs text-slate-400">
                      {data!.pitch.matchHomeTeam && data!.pitch.matchAwayTeam ? `${data!.pitch.matchHomeTeam} × ${data!.pitch.matchAwayTeam}` : ''}
                      {data!.pitch.matchDate ? ` · ${formatDate(data!.pitch.matchDate)}` : ''}
                    </p>
                    <ul className="mt-3 space-y-2 text-sm">
                      {data!.pitch.stats.map((stat) => (
                        <li key={stat.label} className="flex items-center justify-between gap-3 border-b border-white/5 pb-2">
                          <span className="text-slate-300">{stat.label}</span>
                          <strong className="text-base">{stat.value ?? '—'}</strong>
                        </li>
                      ))}
                    </ul>
                  </article>
                ) : (
                  <EmptyState message={PUBLIC_PITCH_MESSAGE} />
                )}
                {(data?.topScorers.length ?? 0) > 0 && (
                  <article className="rounded-2xl bg-white p-4 shadow-sm">
                    <h2 className="font-extrabold" style={{ color: GREEN }}>هدافو الاتحاد</h2>
                    <p className="mt-1 text-xs text-slate-500">من مصدر خارجي وقد يتأخر عن آخر الجولات.</p>
                    <ul className="mt-2 space-y-1 text-sm">
                      {data!.topScorers.map((scorer, index) => (
                        <li key={`${scorer.player}-${index}`} className="flex justify-between gap-3">
                          <span>{index + 1}. {scorer.player}</span>
                          <strong>{scorer.goals ?? '—'} هدف</strong>
                        </li>
                      ))}
                    </ul>
                  </article>
                )}
                {(data?.extras.ratings.length ?? 0) > 0 && (
                  <article className="rounded-2xl bg-white p-4 shadow-sm">
                    <h2 className="font-extrabold" style={{ color: GREEN }}>تقييمات لاعبي الاتحاد</h2>
                    <ul className="mt-2 space-y-1 text-sm">
                      {data!.extras.ratings.map((row) => (
                        <li key={row.player} className="flex justify-between gap-3"><span>{row.player}</span><strong>{row.rating}</strong></li>
                      ))}
                    </ul>
                  </article>
                )}
                {data?.extras.headToHead && (
                  <article className="rounded-2xl bg-white p-4 shadow-sm">
                    <h2 className="font-extrabold" style={{ color: GREEN }}>المواجهات المباشرة مع {data.extras.headToHead.opponent}</h2>
                    <p className="mt-2 text-sm">
                      لعبا {data.extras.headToHead.played ?? '—'} · فوز الاتحاد {data.extras.headToHead.ittihadWins ?? '—'} · تعادل {data.extras.headToHead.draws ?? '—'} · فوز المنافس {data.extras.headToHead.opponentWins ?? '—'}
                    </p>
                  </article>
                )}
              </div>
            )}

            {tab === 'news' && (
              latestNews.length ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {latestNews.map((item) => (
                    <Link key={item.id} to={`/news/${item.slug || item.id}`} className="overflow-hidden rounded-2xl bg-white shadow-sm">
                      {<SafeImage src={item.image} alt={item.title} />}
                      <span className="block p-4 font-bold">{item.title}</span>
                    </Link>
                  ))}
                </div>
              ) : <EmptyState message="لا أخبار متاحة حاليًا." />
            )}

            {tab === 'videos' && (
              (data?.extras.highlights.length ?? 0) > 0 ? (
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {data!.extras.highlights.map((clip) => (
                      <a key={clip.url} href={clip.url} target="_blank" rel="noopener" className="overflow-hidden rounded-2xl bg-white shadow-sm">
                        <SafeImage src={clip.thumbnailUrl} alt={clip.title} />
                        <span className="block p-4 font-bold">{clip.title}</span>
                      </a>
                    ))}
                  </div>
                  {videos.length > 0 && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {videos.map((item) => (
                        <a key={item.id} href={item.videoUrl || item.url} target="_blank" rel="noopener" className="overflow-hidden rounded-2xl bg-white shadow-sm">
                          <SafeImage src={item.thumbnailUrl} alt={item.title} />
                          <span className="block p-4 font-bold">{item.title}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ) : videos.length ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {videos.map((item) => (
                    <a key={item.id} href={item.videoUrl || item.url} target="_blank" rel="noopener" className="overflow-hidden rounded-2xl bg-white shadow-sm">
                      {<SafeImage src={item.thumbnailUrl} alt={item.title} />}
                      <span className="block p-4 font-bold">{item.title}</span>
                    </a>
                  ))}
                </div>
              ) : <EmptyState message="لا فيديوهات متاحة حاليًا." />
            )}
          </>
        )}
      </section>

      <footer className="mt-8 text-center text-xs text-slate-500">
        <a href="https://sportscore.com/" target="_blank" rel="noopener" className="font-bold underline">Powered by SportScore</a>
      </footer>
    </main>
  );
}
