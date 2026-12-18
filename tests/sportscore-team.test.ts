import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPORTSCORE_SYNC_INTERVAL_MS,
  buildSportScoreSnapshot,
  normalizeMatchStatus,
  normalizePlayerPosition,
  normalizeSportScoreMatches,
  normalizeSportScoreStandings,
  normalizeSquad,
  splitMatchesByStatus,
  stripUndefinedDeep,
} from '../src/lib/sportscoreNormalize.ts';

test('normalizePlayerPosition maps SportScore codes and names to Arabic categories', () => {
  assert.equal(normalizePlayerPosition('Goalkeeper', 'G'), 'goalkeeper');
  assert.equal(normalizePlayerPosition('Defender', 'D'), 'defender');
  assert.equal(normalizePlayerPosition('Midfielder', 'M'), 'midfielder');
  assert.equal(normalizePlayerPosition('Forward', 'F'), 'forward');
  assert.equal(normalizePlayerPosition('Unknown', ''), 'other');
});

test('normalizeSquad drops nameless/invalid records and merges real spelling variants', () => {
  const raw = [
    null,
    { name: '   ', slug: 'empty-player', position: 'Forward', position_code: 'F' },
    { name: 'X', slug: 'too-short', position: 'Forward', position_code: 'F' },
    {
      name: 'Mahmoud Genesh',
      slug: 'mahmoud-genesh',
      logo: 'https://img.thesports.com/football/player/genesh.png',
      position: 'Goalkeeper',
      position_code: 'G',
      country: 'Egypt',
      country_logo: 'https://img.thesports.com/football/country/eg.png',
      age: 39,
      height_cm: 188,
    },
    {
      name: 'Mahmoud Gennesh',
      slug: 'mahmoud-gennesh',
      logo: 'https://img.thesports.com/football/player/gennesh.png',
      position: 'Goalkeeper',
      position_code: 'G',
      country: 'Egypt',
      age: 39,
      height_cm: null,
    },
    {
      name: 'Abdel Rahman Ramadan Moussa',
      slug: 'abdel-rahman-ramadan-moussa',
      logo: '',
      position: 'Defender',
      position_code: 'D',
      country: 'Egypt',
      age: 33,
      height_cm: null,
    },
    {
      name: 'Abdelrahman Mousa Ramadan',
      slug: 'abdelrahman-mousa-ramadan',
      logo: 'https://img.thesports.com/football/player/ramadan.png',
      position: 'Defender',
      position_code: 'D',
      country: 'Egypt',
      age: 33,
      height_cm: null,
    },
    {
      name: 'Abdelrahman ramadan',
      slug: 'abdelrahman-ramadan',
      logo: '',
      position: 'Defender',
      position_code: 'D',
      country: null,
      age: 33,
      height_cm: null,
    },
    {
      name: 'Khaled Abdel Fattah',
      slug: 'khaled-abdel-fattah',
      logo: 'https://img.thesports.com/football/player/khaled.png',
      position: 'Defender',
      position_code: 'D',
      country: 'Egypt',
      age: 27,
      height_cm: null,
    },
    {
      name: 'Khalid Abdullfatah',
      slug: 'khalid-abdullfatah',
      logo: '',
      position: 'Defender',
      position_code: 'D',
      country: null,
      age: 25,
      height_cm: null,
    },
    {
      name: 'Abdel Ghani Mohamed',
      slug: 'abdel-ghani-mohamed',
      logo: 'https://img.thesports.com/football/player/ghani.png',
      position: 'Forward',
      position_code: 'F',
      country: 'Egypt',
      age: 24,
      height_cm: null,
    },
    {
      name: 'Abdelghani Mohamed',
      slug: 'abdelghani-mohamed',
      logo: 'https://img.thesports.com/football/player/ghani2.png',
      position: 'Forward',
      position_code: 'F',
      country: null,
      age: 25,
      height_cm: null,
    },
    {
      name: 'Job mabululu',
      slug: 'job-mabululu',
      logo: '',
      position: 'Forward',
      position_code: 'F',
      country: null,
      age: null,
      height_cm: null,
    },
    {
      name: 'Mabululu',
      slug: 'mabululu',
      logo: 'https://img.thesports.com/football/player/mabululu.png',
      position: 'Forward',
      position_code: 'F',
      country: 'Angola',
      age: 34,
      height_cm: 178,
    },
    {
      name: 'Mahmoud Agib',
      slug: 'mahmoud-agib',
      logo: '',
      position: 'Midfielder',
      position_code: 'M',
      country: null,
      age: null,
      height_cm: null,
    },
    {
      name: 'Mahmoud Ajeeb',
      slug: 'mahmoud-ajeeb',
      logo: 'http://insecure.example.com/photo.png',
      position: 'Midfielder',
      position_code: 'M',
      country: null,
      age: 999,
      height_cm: 50,
    },
  ];

  const { players, rawPlayerCount, duplicatesRemoved, needsReviewCount } = normalizeSquad(raw);
  assert.equal(rawPlayerCount, 13);
  assert.equal(players.length, 6);
  assert.equal(duplicatesRemoved, 7);
  assert.equal(needsReviewCount, 1);

  const genesh = players.find((p) => p.slug === 'mahmoud-genesh');
  assert.ok(genesh);
  assert.equal(genesh.positionLabelAr, 'حراسة المرمى');
  assert.equal(genesh.heightCm, 188);
  assert.equal(genesh.countryLogo, 'https://img.thesports.com/football/country/eg.png');
  assert.deepEqual(genesh.mergedSlugs, ['mahmoud-gennesh']);

  const mabululu = players.find((p) => p.slug === 'mabululu');
  assert.ok(mabululu);
  assert.equal(mabululu.country, 'Angola');
  assert.equal(mabululu.age, 34);
  assert.equal(mabululu.heightCm, 178);
  assert.equal(mabululu.needsReview, false);
  assert.deepEqual(mabululu.mergedSlugs, ['job-mabululu']);

  const agib = players.find((p) => p.slug === 'mahmoud-agib');
  assert.ok(agib);
  assert.equal(agib.photoUrl, undefined, 'insecure http:// URL must be dropped');
  assert.equal(agib.age, undefined, 'out-of-range age must be omitted');
  assert.equal(agib.heightCm, undefined, 'out-of-range height must be omitted');
  assert.equal(agib.country, undefined, 'null country must be omitted');
  assert.equal(agib.needsReview, true);
});

test('normalizeSportScoreMatches parses logos, scores, statuses, deduplicates, and splits correctly', () => {
  const rawMatches = [
    {
      home: 'Ittihad Alexandria SC',
      away: 'ZED FC',
      home_logo: 'https://img.thesports.com/team/ittihad.png',
      away_logo: 'https://img.thesports.com/team/zed.png',
      home_score: null,
      away_score: null,
      status: 'upcoming',
      status_text: 'Not started',
      time: '2026-12-28T18:00:00+00:00',
      competition: 'Egyptian Premier League',
      competition_logo: 'https://img.thesports.com/comp/epl.png',
      url: '/football/match/ittihad-vs-zed/match-later/',
    },
    {
      home: 'Al Ahly FC',
      away: 'Ittihad Alexandria SC',
      home_logo: 'https://img.thesports.com/team/ahly.png',
      away_logo: 'https://img.thesports.com/team/ittihad.png',
      home_score: null,
      away_score: null,
      status: 'upcoming',
      status_text: 'Not started',
      time: '2026-12-24T15:00:00+00:00',
      competition: 'Egyptian Premier League',
      competition_logo: 'https://img.thesports.com/comp/epl.png',
      url: '/football/match/ahly-vs-ittihad/match-next/',
    },
    // Duplicate of match-next
    {
      home: 'Al Ahly FC',
      away: 'Ittihad Alexandria SC',
      status: 'upcoming',
      status_text: 'Not started',
      time: '2026-12-24T15:00:00+00:00',
      url: '/football/match/ahly-vs-ittihad/match-next/',
    },
    {
      home: 'Ittihad Alexandria SC',
      away: 'Smouha SC',
      home_score: '1',
      away_score: '0',
      status: 'live',
      status_text: '2H',
      live_minute: 72,
      time: '2026-12-18T16:00:00+00:00',
      competition: 'Egyptian Premier League',
      url: '/football/match/ittihad-vs-smouha/match-live/',
    },
    {
      home: 'Zamalek SC',
      away: 'Ittihad Alexandria SC',
      home_score: '0',
      away_score: '2',
      status: 'finished',
      status_text: 'Finished',
      time: '2026-12-10T18:00:00+00:00',
      competition: 'Egypt Cup',
      competition_logo: 'https://img.thesports.com/comp/cup.png',
      url: '/football/match/zamalek-vs-ittihad/match-prev/',
    },
    // Invalid record missing away team
    {
      home: 'Ittihad Alexandria SC',
      away: '',
      status: 'upcoming',
    },
  ];

  const normalized = normalizeSportScoreMatches(rawMatches);
  assert.equal(normalized.length, 4);

  const split = splitMatchesByStatus(normalized);
  assert.equal(split.live.length, 1);
  assert.equal(split.live[0].statusTextAr, 'جارية');
  assert.equal(split.live[0].liveMinute, 72);

  assert.equal(split.upcoming.length, 2);
  assert.equal(split.upcoming[0].id, 'match-next', 'nearest upcoming match must appear first');
  assert.equal(split.upcoming[0].statusTextAr, 'لم تبدأ');
  assert.equal(split.upcoming[0].competitionLogo, 'https://img.thesports.com/comp/epl.png');

  assert.equal(split.previous.length, 1);
  assert.equal(split.previous[0].statusTextAr, 'انتهت');
  assert.equal(split.previous[0].homeScore, '0');
  assert.equal(split.previous[0].awayScore, '2');
});

test('normalizeMatchStatus handles postponed and cancelled cleanly', () => {
  assert.equal(normalizeMatchStatus('postponed', 'Postponed').statusTextAr, 'مؤجلة');
  assert.equal(normalizeMatchStatus('cancelled', 'Cancelled').statusTextAr, 'ملغاة');
});

test('normalizeSportScoreStandings parses tables[0].rows shape accurately', () => {
  const { standings, standingsMeta } = normalizeSportScoreStandings({
    competition: 'Egyptian Premier League',
    competition_logo: 'https://img.thesports.com/comp/epl.png',
    tables: [
      {
        group: '',
        rows: [
          {
            pos: 5,
            team: 'Ittihad Alexandria SC',
            team_logo: 'https://img.thesports.com/team/ittihad.png',
            p: 11,
            w: 5,
            d: 4,
            l: 2,
            gf: 14,
            ga: 9,
            gd: 5,
            pts: 19,
            form: 'LDDDW',
          },
        ],
      },
    ],
  });

  assert.equal(standings.length, 1);
  assert.equal(standings[0].position, 5);
  assert.equal(standings[0].played, 11);
  assert.equal(standings[0].won, 5);
  assert.equal(standings[0].drawn, 4);
  assert.equal(standings[0].lost, 2);
  assert.equal(standings[0].goalsFor, 14);
  assert.equal(standings[0].goalsAgainst, 9);
  assert.equal(standings[0].goalDifference, 5);
  assert.equal(standings[0].points, 19);
  assert.equal(standingsMeta.competition, 'Egyptian Premier League');
});

test('buildSportScoreSnapshot sets 6-hour sync interval and strips undefined values for Firestore', () => {
  assert.equal(SPORTSCORE_SYNC_INTERVAL_MS, 6 * 60 * 60 * 1000);
  const syncedAt = '2026-12-18T12:00:00.000Z';
  const snapshot = buildSportScoreSnapshot({
    teamRaw: {
      team: { name: 'Ittihad Alexandria SC', slug: 'ittihad-alexandria-sc' },
      squad: [{ name: 'Amr Khalil', slug: 'amr-khalil', position: 'Goalkeeper', position_code: 'G' }],
      matches: [],
    },
    syncedAt,
  });
  assert.equal(snapshot.cacheMeta.lastSyncedAt, syncedAt);
  assert.equal(snapshot.cacheMeta.nextSyncAt, '2026-12-18T18:00:00.000Z');
  assert.equal(snapshot.cacheMeta.syncIntervalHours, 6);

  const stripped = stripUndefinedDeep({ a: 1, b: undefined, c: { d: 'ok', e: undefined } });
  assert.equal('b' in stripped, false);
  assert.equal('e' in stripped.c, false);
});

test('translateTeamNameAr and translateCompetitionNameAr translate SportScore names cleanly', async () => {
  const { translateTeamNameAr, translateCompetitionNameAr } = await import('../src/lib/teamNamesAr.ts');

  const pairs: Array<[string, string, string]> = [
    ['Abou Qir Fertilizers SC', 'abou-qir-fertilizers-sc', 'أبو قير للأسمدة'],
    ['Al Ahly FC', 'al-ahly-fc', 'الأهلي'],
    ['Al Masry', 'al-masry', 'المصري'],
    ['Asyut Petroleum', 'asyut-petroleum', 'بترول أسيوط'],
    ['Bank El Ahly', 'bank-el-ahly', 'البنك الأهلي'],
    ['Ceramica Cleopatra FC', 'ceramica-cleopatra-fc', 'سيراميكا كليوباترا'],
    ['El Gounah', 'el-gounah', 'الجونة'],
    ['El Mokawloon El Arab', 'el-mokawloon-el-arab', 'المقاولون العرب'],
    ['Enppi', 'enppi', 'إنبي'],
    ['Ghazl El Mahallah', 'ghazl-el-mahallah', 'غزل المحلة'],
    ['Ittihad Alexandria SC', 'ittihad-alexandria-sc', 'الاتحاد السكندري'],
    ['Modern Sport FC', 'modern-sport-fc', 'مودرن سبورت'],
    ['Olympic El Qanal', 'olympic-el-qanal', 'القناة'],
    ['Petrojet', 'petrojet', 'بتروجيت'],
    ['Pyramids FC', 'pyramids-fc', 'بيراميدز'],
    ['Smouha SC', 'smouha-sc', 'سموحة'],
    ["Tala'ea El Gaish", 'talaea-el-gaish', 'طلائع الجيش'],
    ['Wadi Degla SC', 'wadi-degla-sc', 'وادي دجلة'],
    ['Zamalek SC', 'zamalek-sc', 'الزمالك'],
    ['ZED FC', 'zed-fc', 'زد'],
  ];

  for (const [name, slug, expected] of pairs) {
    assert.equal(translateTeamNameAr(name, slug), expected);
    assert.equal(translateTeamNameAr(name), expected);
    assert.equal(translateTeamNameAr('Unknown Alias', slug), expected);
  }

  assert.equal(translateTeamNameAr('الاتحاد السكندري'), 'الاتحاد السكندري');
  assert.equal(translateTeamNameAr('Some Future Club FC'), 'Some Future Club FC');

  assert.equal(translateCompetitionNameAr('Egyptian Premier League', 'egyptian-premier-league'), 'الدوري المصري الممتاز');
  assert.equal(translateCompetitionNameAr('Egypt League Cup', 'egypt-league-cup'), 'كأس رابطة الأندية المصرية');
  assert.equal(translateCompetitionNameAr('Egyptian Scores Cup', 'egyptian-scores-cup'), 'كأس مصر');
});
