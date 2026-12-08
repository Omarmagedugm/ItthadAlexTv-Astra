import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { injectPageMetadata, PUBLIC_PAGE_METADATA } from '../server/pageMetadata';
import { formatPageTitle, SITE_NAME, SITE_ORIGIN } from '../src/lib/seo';
import { escapeHtml } from '../server/htmlSafety';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));

for (const [path, page] of Object.entries(PUBLIC_PAGE_METADATA)) {
  test(`metadata is present without JavaScript for ${path}`, () => {
    const output = injectPageMetadata(html, path);
    const title = escapeHtml(formatPageTitle(page.title));
    const canonical = `${SITE_ORIGIN}${page.canonicalPath || path}`;
    assert.ok(output.includes(`<title>${title}</title>`));
    assert.ok(output.includes(`<meta name="description" content="${escapeHtml(page.description)}" />`));
    assert.ok(output.includes(`<meta property="og:title" content="${title}" />`));
    assert.ok(output.includes(`<meta name="twitter:title" content="${title}" />`));
    assert.ok(output.includes(`<meta property="og:url" content="${canonical}" />`));
    assert.ok(output.includes(`<link rel="canonical" href="${canonical}" />`));
    assert.equal(output.match(/rel="canonical"/g)?.length, 1);
    assert.equal(output.match(/<title>/g)?.length, 1);
    assert.equal(injectPageMetadata(output, path), output);
    for (const pattern of [/<link[^>]*rel="apple-touch-icon"[^>]*>/, /<meta[^>]*name="apple-mobile-web-app-title"[^>]*>/]) {
      assert.equal(output.match(pattern)?.[0], html.match(pattern)?.[0]);
    }
    if (path !== '/') {
      assert.ok(config.rewrites.some((rule: { source: string; destination: string }) => rule.source === path && rule.destination === `/seo${path}.html`));
    }
  });
}

test('homepage contains accurate website and publisher structured data', () => {
  const output = injectPageMetadata(html, '/');
  const match = output.match(/<script id="app-structured-data" type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(match);
  const nodes = JSON.parse(match[1])['@graph'];
  assert.equal(nodes[0]['@type'], 'WebPage');
  assert.equal(nodes[0].url, `${SITE_ORIGIN}/`);
  assert.ok(!injectPageMetadata(output, '/matches').includes(`${SITE_ORIGIN}/#webpage`));
});

test('page title does not repeat the site name', () => {
  assert.equal(formatPageTitle(SITE_NAME), SITE_NAME);
  assert.equal(formatPageTitle('المباريات'), `المباريات | ${SITE_NAME}`);
});

test('unknown and private routes are not given public metadata', () => {
  for (const path of ['/admin', '/auth', '/profile', '/unknown']) {
    assert.equal(injectPageMetadata(html, path), html);
  }
});

test('home page ships crawlable text in #root without JavaScript', () => {
  const output = injectPageMetadata(html, '/');
  const root = output.match(/<div id="root">([\s\S]*?)<\/div>/);
  assert.ok(root, 'home HTML must contain #root content');
  const words = root[1].replace(/<[^>]+>/g, ' ').trim().split(/\s+/).filter(Boolean);
  assert.ok(words.length >= 100, `home #root must have >=100 words for crawlers, got ${words.length}`);
  assert.ok(root[1].includes('<h1'), 'home #root must include a heading');
  assert.ok(root[1].includes('href="/news"'), 'home #root must link to main sections');
});
