import { calculateMatchStatistics } from '../src/lib/matchStatistics';
import { resolveBottomNavigation, DEFAULT_BOTTOM_NAV_ITEMS } from '../src/lib/bottomNavigation';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyPollVote } from '../src/lib/pollVote';
import { memberUploadPath } from '../src/lib/uploadPath';
import { resolveHomeSections } from '../src/lib/homeSections';
import { injectPageMetadata, PUBLIC_PAGE_METADATA } from '../server/pageMetadata';
import { buildWebsiteSchema } from '../src/lib/seo';
assert.deepEqual(resolveHomeSections([]), []);
const sections = [{ id: 'news', type: 'news', enabled: false, order: 1 }] as any;
assert.deepEqual(resolveHomeSections(sections), sections);
assert.notEqual(resolveHomeSections(sections)[0], sections[0]);
const poll = { options: ['a', 'b'], votes: { 0: 1, 1: 0 }, voters: ['alice'], voterChoices: { alice: 0 } };
assert.equal(applyPollVote(poll, 'alice', 0), null);
assert.deepEqual(applyPollVote(poll, 'alice', 1)?.votes, { 0: 0, 1: 1 });
assert.deepEqual(applyPollVote(poll, 'bob', 0)?.votes, { 0: 2, 1: 0 });
assert.throws(() => applyPollVote(poll, 'alice', 3));
assert.equal(poll.votes[0], 1);
assert.equal(memberUploadPath('alice', 'images', 'x.png'), 'uploads/alice/images/x.png');
assert.throws(() => memberUploadPath(undefined, 'images', 'x.png'));
assert.throws(() => memberUploadPath('../bob', 'images', 'x.png'));
assert.ok(!memberUploadPath('alice', '../images', '../x.png').includes('/../'));
const html = readFileSync('index.html', 'utf8');
assert.ok(!html.includes('search_term_string'), 'index.html must not leak SearchAction placeholder');
assert.ok(!JSON.stringify(buildWebsiteSchema()).includes('search_term_string'), 'WebSite schema must not leak SearchAction placeholder');
for (const pathname of Object.keys(PUBLIC_PAGE_METADATA)) {
 const result = injectPageMetadata(html, pathname);
 assert.equal((result.match(/rel="canonical"/g) || []).length, 1);
 assert.ok(result.includes(`href="https://itthadalextv.com${pathname}"`), `Canonical for ${pathname} must match self`);
 assert.equal((result.match(/<title>/g) || []).length, 1);
 assert.ok(result.includes('name="apple-mobile-web-app-title" content="قناة الاتحاد"'));
}
assert.equal(injectPageMetadata(html, '/unknown'), html);
console.log('Audit regressions passed');

assert.deepEqual(resolveBottomNavigation([]), []);
assert.equal(resolveBottomNavigation()[0].path, '/');
const savedNav = [{...DEFAULT_BOTTOM_NAV_ITEMS[1], label:'أخباري',active:false}, {...DEFAULT_BOTTOM_NAV_ITEMS[0]}];
assert.deepEqual(resolveBottomNavigation(savedNav).map(item=>item.path), ['/news','/']);
assert.equal(resolveBottomNavigation(savedNav)[0].active, false);
assert.notEqual(resolveBottomNavigation(savedNav)[0], savedNav[0]);
assert.equal(resolveBottomNavigation([...savedNav,savedNav[0]]).length, 2);

const results = [
 {status:'finished',sport:'football',homeTeam:'الاتحاد السكندري',awayTeam:'الأهلي',homeScore:'2',awayScore:'0'},
 {status:'finished',sport:'basketball',homeTeam:'الأهلي',awayTeam:'الاتحاد السكندري',homeScore:'80',awayScore:'70'},
 {status:'finished',homeTeam:'الاتحاد السكندري',awayTeam:'سموحة',homeScore:'1',awayScore:'1'},
 {status:'upcoming',sport:'football',homeTeam:'الاتحاد السكندري',awayTeam:'الأهلي',homeScore:'0',awayScore:'0'},
 {status:'finished',sport:'football',homeTeam:'الاتحاد السكندري',awayTeam:'سموحة',homeScore:'',awayScore:''},
];
assert.deepEqual(calculateMatchStatistics(results,'football'),{wins:1,draws:1,losses:0});
assert.deepEqual(calculateMatchStatistics(results,'basketball'),{wins:0,draws:0,losses:1});
assert.deepEqual(calculateMatchStatistics(results,'all'),{wins:1,draws:1,losses:1});
