import assert from 'assert';
import handler, {
  fetchNewsMetadata,
  injectNewsMetaTags,
  injectBusinessNoindexTags
} from '../api/seo.js';
import type { FetchNewsResult, NewsMeta } from '../api/seo.js';
import { resolveNewsSlug } from '../server/sitemapHandler.js';

const LONG_TAIL = 'فقرة إضافية طويلة لاختبار عدم اقتطاع نص الخبر بعد ثلاثة آلاف حرف في الخادم. '.repeat(60);

const FIXTURE: NewsMeta = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  title: 'الاتحاد السكندري يختتم استعداداته لمباراة الأهلي',
  summary: 'الفريق أنهى تدريباته استعداداً للقاء المرتقب يوم الجمعة.',
  author: 'قسم الأخبار',
  category: 'كرة القدم',
  date: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T12:30:00.000Z',
  image: 'https://firebasestorage.googleapis.com/fixture.jpg',
  content: `<p>اختتم الفريق الأول لكرة القدم بنادي الاتحاد السكندري تدريباته اليومية استعداداً لمباراة الأهلي المقررة يوم الجمعة القادمة على استاد الإسكندرية.</p>
<p>وقاد المدير الفني التدريب على ملعب النادي بحضور جميع اللاعبين باستثناء المصابين الذين يواصلون برنامجهم التأهيلي تحت إشراف الجهاز الطبي.</p>
<p>ويعقد الجهاز الفني محاضرة فنية للاعبين مساء الخميس لتحديد التشكيل الذي سيخوض اللقاء وطريقة اللعب المناسبة أمام الفريق المنافس.</p>
<p>${LONG_TAIL}نهاية_المقال_الكامل</p>`
};

const CANONICAL_SLUG = resolveNewsSlug(FIXTURE);
const CANONICAL_PATH = `/news/${encodeURIComponent(CANONICAL_SLUG)}`;
const CANONICAL_URL = `https://itthadalextv.com${CANONICAL_PATH}`;

function stubFetch(result: FetchNewsResult) {
  return async () => result;
}

function createResponse() {
  const state = { status: 0, headers: {} as Record<string, string>, body: '' };
  const res = {
    setHeader: (key: string, value: string) => {
      state.headers[key] = value;
    },
    status: (code: number) => {
      state.status = code;
      return {
        send: (body: string) => {
          state.body = body;
        },
        json: (body: any) => {
          state.body = JSON.stringify(body);
        },
        end: () => {}
      };
    }
  };
  return { state, res };
}

async function runNewsMetaTests() {
  console.log('--- STARTING VERCEL NEWS-META & SEO SERVERLESS FUNCTION TESTS ---');

  // TEST 1: handler renders canonical slug article deterministically with 200 and full body + NewsArticle JSON-LD
  const first = createResponse();
  await handler({ url: CANONICAL_PATH, headers: {} }, first.res, {
    fetchNewsMetadata: stubFetch({ status: 'found', meta: FIXTURE })
  });
  assert.strictEqual(first.state.status, 200, 'Canonical slug response status must be 200');
  assert(first.state.headers['Content-Type']?.includes('text/html'), 'Content-Type must be text/html');
  assert(first.state.body.includes(FIXTURE.title), 'Response HTML must contain the article headline');
  assert(first.state.body.includes('<meta property="og:title"'), 'Response HTML must contain Open Graph title');
  assert(first.state.body.includes('rel="canonical"'), 'Response HTML must contain canonical link');
  assert(
    first.state.body.includes(CANONICAL_URL),
    `Canonical URL must be slug URL (${CANONICAL_URL})`
  );
  assert(first.state.body.includes('"@type": "NewsArticle"'), 'Response HTML must contain NewsArticle schema');
  assert(first.state.body.includes(FIXTURE.updatedAt!), 'NewsArticle schema must carry dateModified');
  assert(first.state.body.includes('<div id="root">'), 'Response HTML must preserve client SPA root element');
  assert(
    first.state.body.includes('<div id="root"><article'),
    'Response HTML must server-render the article body inside the SPA root'
  );
  assert(
    first.state.body.includes('نهاية_المقال_الكامل'),
    'Server-rendered article body must include FULL text beyond 3000 characters'
  );

  // TEST 2: req.query.id with canonical slug renders the same article with 200
  const second = createResponse();
  await handler(
    { url: `/api/seo?type=meta&id=${encodeURIComponent(CANONICAL_SLUG)}`, query: { type: 'meta', id: CANONICAL_SLUG }, headers: {} },
    second.res,
    { fetchNewsMetadata: stubFetch({ status: 'found', meta: FIXTURE }) }
  );
  assert.strictEqual(second.state.status, 200, 'Response status must be 200 with canonical slug in req.query.id');
  assert(second.state.body.includes(FIXTURE.title), 'HTML must contain headline');

  // TEST 3a: 301 permanent redirect from legacy UUID URL to canonical slug URL
  const legacyUuidRedirect = createResponse();
  await handler({ url: `/news/${FIXTURE.id}`, headers: {} }, legacyUuidRedirect.res, {
    fetchNewsMetadata: stubFetch({ status: 'found', meta: FIXTURE })
  });
  assert.strictEqual(legacyUuidRedirect.state.status, 301, 'Should return 301 redirect for legacy UUID URL');
  assert.strictEqual(
    legacyUuidRedirect.state.headers['Location'],
    CANONICAL_PATH,
    'Legacy UUID URL must redirect 301 to canonical slug path'
  );

  // TEST 3b: 301 canonical redirect for extra slug segment or trailing slash
  const extraSlugRedirect = createResponse();
  await handler({ url: `/news/${FIXTURE.id}/extra-slug`, headers: {} }, extraSlugRedirect.res, {
    fetchNewsMetadata: stubFetch({ status: 'found', meta: FIXTURE })
  });
  assert.strictEqual(extraSlugRedirect.state.status, 301, 'Should return 301 redirect for extra slug');
  assert.strictEqual(
    extraSlugRedirect.state.headers['Location'],
    CANONICAL_PATH,
    'Should redirect to canonical slug path'
  );

  const trailingSlashRedirect = createResponse();
  await handler({ url: `${CANONICAL_PATH}/`, query: { type: 'meta', id: CANONICAL_SLUG, trailing: '1' }, headers: {} }, trailingSlashRedirect.res, {
    fetchNewsMetadata: stubFetch({ status: 'found', meta: FIXTURE })
  });
  assert.strictEqual(trailingSlashRedirect.state.status, 301, 'Should return 301 redirect for trailing slash');
  assert.strictEqual(trailingSlashRedirect.state.headers['Location'], CANONICAL_PATH);

  // TEST 4: 404 + noindex for a missing article
  const missing = createResponse();
  await handler({ url: '/news/NON_EXISTENT_ID_999999', headers: {} }, missing.res, {
    fetchNewsMetadata: stubFetch({ status: 'not_found' })
  });
  assert.strictEqual(missing.state.status, 404, 'Non-existent article must return 404');
  assert(missing.state.body.includes('الخبر غير موجود'), 'Must include not found title');
  assert(missing.state.body.includes('noindex, nofollow'), 'Must include noindex robots tag');

  // TEST 5: upstream Firestore error falls back to the SPA shell, never a broken page
  const upstream = createResponse();
  await handler({ url: CANONICAL_PATH, headers: {} }, upstream.res, {
    fetchNewsMetadata: stubFetch({ status: 'upstream_error', error: 'Upstream HTTP 503' })
  });
  assert.strictEqual(upstream.state.status, 200, 'Upstream error must still render a page');
  assert(upstream.state.body.includes('<div id="root">'), 'Upstream error must serve the SPA shell');

  // TEST 6: injectNewsMetaTags keeps full article in #root and exposes slug + updatedAt in #news-ssr-data
  const injected = injectNewsMetaTags(
    '<!doctype html><html><head><title>shell</title></head><body><div id="root"></div></body></html>',
    FIXTURE
  );
  assert(injected.includes('<article'), 'Injected HTML must contain the article body');
  assert(injected.includes('نهاية_المقال_الكامل'), 'Injected HTML must not truncate body text at 3000 chars');
  assert(injected.includes(CANONICAL_URL), 'Default canonical URL must use slug');
  const ssrData = injected.split('id="news-ssr-data">')[1]?.split('</script>')[0];
  assert(ssrData, 'Injected HTML must expose the article to the client as JSON');
  const parsed = JSON.parse(ssrData);
  assert.strictEqual(parsed.id, FIXTURE.id, 'SSR article data must carry the article id');
  assert.strictEqual(parsed.slug, CANONICAL_SLUG, 'SSR article data must carry canonical slug');
  assert.strictEqual(parsed.title, FIXTURE.title, 'SSR article data must carry headline');

  // TEST 7: Business detail SSR noindex injection & handler
  const businessHtml = injectBusinessNoindexTags(
    '<!doctype html><html><head><title>Old</title><meta name="robots" content="index, follow" /><link rel="canonical" href="https://itthadalextv.com/" /><script id="app-structured-data" type="application/ld+json">{}</script></head><body><div id="root"></div></body></html>'
  );
  assert(businessHtml.includes('<meta name="robots" content="noindex, nofollow" />'), 'Business detail must have noindex, nofollow');
  assert(!businessHtml.includes('rel="canonical"'), 'Business detail must strip homepage canonical');
  assert(!businessHtml.includes('app-structured-data'), 'Business detail must strip homepage JSON-LD');
  assert(businessHtml.includes('<div id="root"></div>'), 'Business detail must keep SPA root intact for visitors');

  const bizRes = createResponse();
  await handler({ url: '/api/seo?type=business-noindex', query: { type: 'business-noindex' }, headers: {} }, bizRes.res);
  assert.strictEqual(bizRes.state.status, 200, 'Business detail handler must return 200 so visitors see page normally');
  assert(bizRes.state.body.includes('noindex, nofollow'), 'Business detail SSR response must contain noindex, nofollow');

  // TEST 8 (opt-in integration): live Firestore read, enabled with NEWS_META_LIVE=1
  if (process.env.NEWS_META_LIVE === '1') {
    const live = await fetchNewsMetadata('RLcnf0SYOuddvqYDY8KC');
    assert.notStrictEqual(live.status, 'upstream_error', 'Live Firestore read must not error');
    if (live.status === 'found') {
      assert(live.meta.title.length > 0, 'Live article must have a title');
    }
    console.log('✅ PASS: live Firestore fetch:', live.status);
  } else {
    console.log('ℹ Skipped live Firestore integration check (set NEWS_META_LIVE=1 to run it).');
  }

  console.log('\n🎉 ALL VERCEL NEWS-META TESTS PASSED SUCCESSFULLY!');
}

runNewsMetaTests().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
