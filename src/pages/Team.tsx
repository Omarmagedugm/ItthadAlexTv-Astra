import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppStore } from '../store';
import { fetchTeamData, type TeamDataResponse } from '../lib/teamData';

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
                <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead>
                      <tr className="text-white" style={{ background: GREEN }}>
                        {['#', 'الفريق', 'لعب', 'فوز', 'تعادل', 'خسارة', 'له', 'عليه', 'الفرق', 'نقاط'].map((head) => (
                          <th key={head} className="px-3 py-2 text-right font-bold">{head}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data!.standings.map((row, index) => {
                        const isIttihad = /ittihad|الاتحاد/i.test(row.team);
                        return (
                          <tr key={`${row.team}-${index}`} style={isIttihad ? { background: 'rgba(11,61,46,0.10)', fontWeight: 800 } : undefined}>
                            <td className="px-3 py-2">{row.position ?? index + 1}</td>
                            <td className="px-3 py-2">{row.team}</td>
                            <td className="px-3 py-2">{row.played ?? '—'}</td>
                            <td className="px-3 py-2">{row.won ?? '—'}</td>
                            <td className="px-3 py-2">{row.drawn ?? '—'}</td>
                            <td className="px-3 py-2">{row.lost ?? '—'}</td>
                            <td className="px-3 py-2">{row.goalsFor ?? '—'}</td>
                            <td className="px-3 py-2">{row.goalsAgainst ?? '—'}</td>
                            <td className="px-3 py-2">{row.goalDifference ?? '—'}</td>
                            <td className="px-3 py-2 font-bold">{row.points ?? '—'}</td>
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
              (data?.pitch.lineupHome.length || data?.pitch.lineupAway.length) ? (
                <div className="space-y-4">
                  <p className="text-sm font-bold" style={{ color: GREEN }}>
                    {data.pitch.lineupConfirmed === true ? 'تشكيل مؤكد' : data.pitch.lineupConfirmed === false ? 'تشكيل متوقع — ليس رسميًا بعد' : 'تشكيل آخر ماتش متاح'}
                    {data.pitch.matchHomeTeam && data.pitch.matchAwayTeam ? ` — ${data.pitch.matchHomeTeam} × ${data.pitch.matchAwayTeam}` : ''}
                    {data.pitch.matchDate ? ` · ${formatDate(data.pitch.matchDate)}` : ''}
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {[{ title: data.pitch.matchHomeTeam || 'الفريق الأول', names: data.pitch.lineupHome }, { title: data.pitch.matchAwayTeam || 'الفريق الثاني', names: data.pitch.lineupAway }].map((side) => (
                      <article key={side.title} className="rounded-2xl bg-white p-4 shadow-sm">
                        <h2 className="font-extrabold" style={{ color: GREEN }}>{side.title}</h2>
                        <ul className="mt-2 space-y-1 text-sm">
                          {side.names.map((name) => <li key={name}>{name}</li>)}
                        </ul>
                      </article>
                    ))}
                  </div>
                </div>
              ) : <EmptyState message={PUBLIC_PITCH_MESSAGE} />
            )}

            {tab === 'stats' && (
              <div className="space-y-4">
                {(data?.topScorers.length ?? 0) > 0 && (
                  <article className="rounded-2xl bg-white p-4 shadow-sm">
                    <h2 className="font-extrabold" style={{ color: GREEN }}>هدافو الدوري</h2>
                    <p className="mt-1 text-xs text-slate-500">من مصدر خارجي وقد يتأخر عن آخر الجولات.</p>
                    <ul className="mt-2 space-y-1 text-sm">
                      {data!.topScorers.map((scorer, index) => (
                        <li key={`${scorer.player}-${index}`} className="flex justify-between gap-3">
                          <span>{index + 1}. {scorer.player}{scorer.team ? ` (${scorer.team})` : ''}</span>
                          <strong>{scorer.goals ?? '—'} هدف</strong>
                        </li>
                      ))}
                    </ul>
                  </article>
                )}
                {(data?.pitch.stats.length ?? 0) > 0 ? (
                  <article className="rounded-2xl bg-white p-4 shadow-sm">
                    <h2 className="font-extrabold" style={{ color: GREEN }}>إحصائيات آخر ماتش{data.pitch.matchHomeTeam && data.pitch.matchAwayTeam ? ` — ${data.pitch.matchHomeTeam} × ${data.pitch.matchAwayTeam}` : ''}</h2>
                    {data.pitch.matchDate && <p className="mt-1 text-xs text-slate-500">{formatDate(data.pitch.matchDate)}</p>}
                    <ul className="mt-2 space-y-1 text-sm">
                      {data!.pitch.stats.map((stat) => (
                        <li key={stat.label} className="flex justify-between gap-3">
                          <span>{stat.label}</span>
                          <span>{data.pitch.matchHomeTeam || 'المضيف'}: {stat.home ?? '—'} · {data.pitch.matchAwayTeam || 'الضيف'}: {stat.away ?? '—'}</span>
                        </li>
                      ))}
                    </ul>
                  </article>
                ) : (
                  <EmptyState message={PUBLIC_PITCH_MESSAGE} />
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
              videos.length ? (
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
