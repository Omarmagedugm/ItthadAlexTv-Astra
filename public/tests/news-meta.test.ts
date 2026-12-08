import assert from 'assert';
import handler, { fetchNewsMetadata, injectNewsMetaTags } from '../api/news-meta.js';
import type { FetchNewsResult, NewsMeta } from '../api/news-meta.js';

const FIXTURE: NewsMeta = {
  id: 'fixture-article-id',
  title: 'الاتحاد السكندري يختتم استعداداته لمباراة الأهلي',
  summary: 'الفريق أنهى تدريباته استعداداً للقاء المرتقب يوم الجمعة.',
  author: 'قسم الأخبار',
  category: 'كرة القدم',
  date: '2026-12-01T10:00:00.000Z',
  image: 'https://firebasestorage.googleapis.com/fixture.jpg',
  content: `<p>اختتم الفريق الأول لكرة القدم بنادي الاتحاد السكندري تدريباته اليومية استعداداً لمباراة الأهلي المقررة يوم الجمعة القادمة على استاد الإسكندرية.</p>
<p>وقاد المدير الفني التدريب على ملعب النادي بحضور جميع اللاعبين باستثناء المصابين الذين يواصلون برنامجهم التأهيلي تحت إشراف الجهاز الطبي.</p>
<p>ويعقد الجهاز الفني محاضرة فنية للاعبين مساء الخميس لتحديد التشكيل الذي سيخوض اللقاء وطريقة اللعب المناسبة أمام الفريق المنافس.</p>`
};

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
        end: () => {}
      };
    }
  };
  return { state, res };
}

async function runNewsMetaTests() {
  console.log('--- STARTING VERCEL NEWS-META SERVERLESS FUNCTION TESTS ---');

  // TEST 1: handler renders a found article deterministically (no network)
  const first = createResponse();
  await handler({ url: '/news/fixture-article-id', headers: {} }, first.res, {
    fetchNewsMetadata: stubFetch({ status: 'found', meta: FIXTURE })
  });
  assert.strictEqual(first.state.status, 200, 'Response status must be 200');
  assert(first.state.headers['Content-Type']?.includes('text/html'), 'Content-Type must be text/html');
  assert(first.state.body.includes(FIXTURE.title), 'Response HTML must contain the article headline');
  assert(first.state.body.includes('<meta property="og:title"'), 'Response HTML must contain Open Graph title');
  assert(first.state.body.includes('rel="canonical"'), 'Response HTML must contain canonical link');
  assert(
    first.state.body.includes('https://itthadalextv.com/news/fixture-article-id'),
    'Canonical URL must be accurate'
  );
  assert(first.state.body.includes('"@type": "NewsArticle"'), 'Response HTML must contain NewsArticle schema');
  assert(first.state.body.includes('<div id="root">'), 'Response HTML must preserve client SPA root element');
  assert(
    first.state.body.includes('<div id="root"><article'),
    'Response HTML must server-render the article body inside the SPA root'
  );
  const rootHtml = first.state.body.split('<div id="root">')[1] || '';
  const rootWords = rootHtml.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  assert(rootWords > 45, `Server-rendered article must carry more text than the 45-word SPA shell (got ${rootWords})`);

  // TEST 2: req.query.id path renders the same article
  const second = createResponse();
  await handler(
    { url: '/api/news-meta?id=fixture-article-id', query: { id: 'fixture-article-id' }, headers: {} },
    second.res,
    { fetchNewsMetadata: stubFetch({ status: 'found', meta: FIXTURE }) }
  );
  assert.strictEqual(second.state.status, 200, 'Response status must be 200 with req.query.id');
  assert(second.state.body.includes(FIXTURE.title), 'HTML must contain headline');

  // TEST 3: 301 canonical redirect for a non-canonical slug
  const redirect = createResponse();
  await handler({ url: '/news/fixture-article-id/extra-slug', headers: {} }, redirect.res, {
    fetchNewsMetadata: stubFetch({ status: 'found', meta: FIXTURE })
  });
  assert.strictEqual(redirect.state.status, 301, 'Should return 301 redirect for non-canonical slug');
  assert.strictEqual(
    redirect.state.headers['Location'],
    '/news/fixture-article-id',
    'Should redirect to canonical path'
  );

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
  await handler({ url: '/news/fixture-article-id', headers: {} }, upstream.res, {
    fetchNewsMetadata: stubFetch({ status: 'upstream_error', error: 'Upstream HTTP 503' })
  });
  assert.strictEqual(upstream.state.status, 200, 'Upstream error must still render a page');
  assert(upstream.state.body.includes('<div id="root">'), 'Upstream error must serve the SPA shell');

  // TEST 6: injectNewsMetaTags keeps the article out of the <head> only
  const injected = injectNewsMetaTags(
    '<!doctype html><html><head><title>shell</title></head><body><div id="root"></div></body></html>',
    FIXTURE,
    'https://itthadalextv.com/news/fixture-article-id'
  );
  assert(injected.includes('<article'), 'Injected HTML must contain the article body');
  assert(injected.indexOf('<article') > injected.indexOf('<div id="root">'), 'Article must be inside the SPA root');
  const ssrData = injected.split('id="news-ssr-data">')[1]?.split('</script>')[0];
  assert(ssrData, 'Injected HTML must expose the article to the client as JSON');
  const parsed = JSON.parse(ssrData);
  assert.strictEqual(parsed.id, FIXTURE.id, 'SSR article data must carry the article id');
  assert.strictEqual(parsed.title, FIXTURE.title, 'SSR article data must carry the headline so the page survives a failed client fetch');

  // TEST 7 (opt-in integration): live Firestore read, enabled with NEWS_META_LIVE=1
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
