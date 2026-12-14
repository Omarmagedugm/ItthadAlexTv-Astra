import { escapeHtml, serializeJsonLd } from '../server/htmlSafety.js';
export { escapeHtml, serializeJsonLd } from '../server/htmlSafety.js';
import fs from 'fs';
import path from 'path';
import https from 'https';
import { fileURLToPath } from 'url';
import {
  generateSitemapXml,
  generateNewsSitemapXml,
  fetchPublishedNewsForSitemap,
  resolveNewsSlug,
  slugifyArabic
} from '../server/sitemapHandler.js';

function getCurrentDir(): string {
  try {
    if (typeof __dirname !== 'undefined') return __dirname;
  } catch (_) {}
  try {
    if (typeof import.meta?.url === 'string') return path.dirname(fileURLToPath(import.meta.url));
  } catch (_) {}
  return process.cwd();
}

function getSeoType(req: any): string {
  const rawType = Array.isArray(req?.query?.type) ? req.query.type[0] : req?.query?.type;
  if (typeof rawType === 'string' && rawType.trim()) {
    return rawType.trim().toLowerCase();
  }
  try {
    const parsed = new URL(req?.url || '/', 'http://localhost');
    const typeParam = (parsed.searchParams.get('type') || '').trim().toLowerCase();
    if (typeParam) return typeParam;
  } catch (_) {}
  return '';
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

async function handleSitemap(_req: any, res: any) {
  const cacheHeader = 'public, max-age=0, s-maxage=15, must-revalidate';
  try {
    // 1. Live dynamic generation first so newly published news appears immediately
    try {
      const xml = await generateSitemapXml({ fresh: true });
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', cacheHeader);
      return res.status(200).send(xml);
    } catch (dynamicErr: any) {
      console.warn('[Vercel API] Dynamic sitemap generation failed, using static fallback:', dynamicErr?.message || dynamicErr);
    }

    // 2. Fallback to pre-generated static sitemap only if Firestore fails
    const currentDir = getCurrentDir();
    const possiblePaths = [
      path.join(process.cwd(), 'dist', 'sitemap.xml'),
      path.join(process.cwd(), 'public', 'sitemap.xml'),
      path.join(currentDir, '..', 'dist', 'sitemap.xml'),
      path.join(currentDir, '..', 'public', 'sitemap.xml'),
      path.join(currentDir, 'sitemap.xml')
    ];

    for (const p of possiblePaths) {
      try {
        if (fs.existsSync(p)) {
          const content = fs.readFileSync(p, 'utf8');
          if (content && content.includes('<urlset')) {
            res.setHeader('Content-Type', 'application/xml; charset=utf-8');
            res.setHeader('Cache-Control', cacheHeader);
            return res.status(200).send(content);
          }
        }
      } catch (_) {}
    }

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', cacheHeader);
    return res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://itthadalextv.com/</loc><changefreq>always</changefreq><priority>1.0</priority></url></urlset>');
  } catch (error: any) {
    console.error('[Vercel API] Sitemap generation error:', error?.message || error);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    return res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://itthadalextv.com/</loc><changefreq>always</changefreq><priority>1.0</priority></url></urlset>');
  }
}

async function handleNewsSitemap(_req: any, res: any) {
  const cacheHeader = 'public, max-age=0, s-maxage=15, must-revalidate';
  try {
    // 1. Live dynamic generation first so every 48h article appears immediately on publish
    try {
      const xml = await generateNewsSitemapXml({ fresh: true });
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', cacheHeader);
      return res.status(200).send(xml);
    } catch (dynamicErr: any) {
      console.warn('[Vercel API] Dynamic news sitemap generation failed, using static fallback:', dynamicErr?.message || dynamicErr);
    }

    // 2. Fallback to pre-generated static news sitemap only if Firestore fails
    const currentDir = getCurrentDir();
    const possiblePaths = [
      path.join(process.cwd(), 'dist', 'news-sitemap.xml'),
      path.join(process.cwd(), 'public', 'news-sitemap.xml'),
      path.join(currentDir, '..', 'dist', 'news-sitemap.xml'),
      path.join(currentDir, '..', 'public', 'news-sitemap.xml'),
      path.join(currentDir, 'news-sitemap.xml')
    ];

    for (const p of possiblePaths) {
      try {
        if (fs.existsSync(p)) {
          const content = fs.readFileSync(p, 'utf8');
          if (content && content.includes('<urlset')) {
            res.setHeader('Content-Type', 'application/xml; charset=utf-8');
            res.setHeader('Cache-Control', cacheHeader);
            return res.status(200).send(content);
          }
        }
      } catch (_) {}
    }

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', cacheHeader);
    return res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"></urlset>');
  } catch (error: any) {
    console.error('[Vercel API] News sitemap generation error:', error?.message || error);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    return res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"></urlset>');
  }
}

export interface NewsMeta {
  id: string;
  slug?: string;
  title: string;
  summary?: string;
  image?: string;
  date?: string;
  updatedAt?: string;
  author?: string;
  category?: string;
  newsType?: string;
  content?: string;
}

const DEFAULT_FIREBASE_CONFIG = {
  projectId: 'gen-lang-client-0026252792',
  apiKey: 'AIzaSyAjn3P2UUYwSiPtCP-UQUQ-rm5c9y4ymFU',
  firestoreDatabaseId: 'ai-studio-6c80a8df-a84d-4bf3-9327-6de27bc8c8c6'
};

let cachedFirebaseConfig: any = null;

function getFirebaseConfig() {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;

  const envProjectId = process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID;
  const envApiKey = process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY;
  const envDbId = process.env.VITE_FIREBASE_DATABASE_ID || process.env.FIREBASE_DATABASE_ID;

  if (envProjectId && envApiKey) {
    cachedFirebaseConfig = {
      projectId: envProjectId,
      apiKey: envApiKey,
      firestoreDatabaseId: envDbId || DEFAULT_FIREBASE_CONFIG.firestoreDatabaseId
    };
    return cachedFirebaseConfig;
  }

  const currentDir = getCurrentDir();
  const possibleConfigPaths = [
    path.join(process.cwd(), 'firebase-applet-config.json'),
    path.join(currentDir, 'firebase-applet-config.json'),
    path.join(currentDir, '..', 'firebase-applet-config.json')
  ];

  for (const configPath of possibleConfigPaths) {
    try {
      if (fs.existsSync(configPath)) {
        const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        if (parsed.projectId && parsed.apiKey) {
          cachedFirebaseConfig = parsed;
          return cachedFirebaseConfig;
        }
      }
    } catch (_) {}
  }

  cachedFirebaseConfig = DEFAULT_FIREBASE_CONFIG;
  return cachedFirebaseConfig;
}

export type FetchNewsResult =
  | { status: 'found'; meta: NewsMeta }
  | { status: 'not_found' }
  | { status: 'upstream_error'; error: string };

function parseFirestoreNewsDoc(docId: string, json: any): NewsMeta | null {
  const fields = json?.fields || {};
  if (fields.draft?.booleanValue === true || fields.published?.booleanValue === false) {
    return null;
  }
  const title = (fields.title?.stringValue || '').trim();
  if (!title) return null;
  const content = fields.content?.stringValue || fields.body?.stringValue || '';
  const summary = fields.summary?.stringValue || content.slice(0, 160) || '';
  const image = fields.image?.stringValue || '';
  const date = fields.date?.stringValue || fields.createdAt?.stringValue || json.createTime || '';
  const updatedAt = fields.updatedAt?.stringValue || json.updateTime || date || '';
  const author = fields.author?.stringValue || fields.editorName?.stringValue || '';
  const category = fields.category?.stringValue || 'أخبار النادي';
  const newsType = fields.newsType?.stringValue || 'news';
  const slug = fields.slug?.stringValue?.trim() || undefined;
  return {
    id: docId,
    slug,
    title,
    summary,
    image,
    date,
    updatedAt,
    author,
    category,
    newsType,
    content
  };
}

function fetchFirestoreDocById(config: any, docId: string): Promise<FetchNewsResult> {
  const dbId = config.firestoreDatabaseId || '(default)';
  const docUrl = `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/${dbId}/documents/news/${encodeURIComponent(docId)}?key=${config.apiKey}`;

  return new Promise((resolve) => {
    const req = https.get(docUrl, { timeout: 3500 }, (res) => {
      if (res.statusCode === 404) {
        res.resume();
        return resolve({ status: 'not_found' });
      }
      if (res.statusCode !== 200) {
        res.resume();
        return resolve({ status: 'upstream_error', error: `Upstream HTTP ${res.statusCode}` });
      }
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(raw);
          const meta = parseFirestoreNewsDoc(docId, json);
          if (!meta) return resolve({ status: 'not_found' });
          resolve({ status: 'found', meta });
        } catch {
          resolve({ status: 'upstream_error', error: 'Invalid JSON response from upstream' });
        }
      });
    });
    req.on('error', (err) => resolve({ status: 'upstream_error', error: err.message }));
    req.on('timeout', () => {
      req.destroy();
      resolve({ status: 'upstream_error', error: 'Timeout fetching from Firestore' });
    });
  });
}

function queryFirestoreNewsBySlugField(config: any, slugValue: string): Promise<FetchNewsResult> {
  const dbId = config.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/${dbId}/documents:runQuery?key=${config.apiKey}`;
  const queryBody = JSON.stringify({
    structuredQuery: {
      from: [{ collectionId: 'news' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'slug' },
          op: 'EQUAL',
          value: { stringValue: slugValue }
        }
      },
      limit: 1
    }
  });

  return new Promise((resolve) => {
    const req = https.request(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(queryBody)
        },
        timeout: 3500
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return resolve({ status: 'not_found' });
        }
        let raw = '';
        res.on('data', chunk => raw += chunk);
        res.on('end', () => {
          try {
            const list = JSON.parse(raw);
            if (!Array.isArray(list)) return resolve({ status: 'not_found' });
            for (const item of list) {
              if (!item.document) continue;
              const docId = (item.document.name || '').split('/').pop() || '';
              if (!docId) continue;
              const meta = parseFirestoreNewsDoc(docId, item.document);
              if (meta) return resolve({ status: 'found', meta });
            }
            resolve({ status: 'not_found' });
          } catch {
            resolve({ status: 'not_found' });
          }
        });
      }
    );
    req.on('error', () => resolve({ status: 'not_found' }));
    req.on('timeout', () => {
      req.destroy();
      resolve({ status: 'not_found' });
    });
    req.write(queryBody);
    req.end();
  });
}

export async function fetchNewsMetadata(idOrSlug: string): Promise<FetchNewsResult> {
  const config = getFirebaseConfig();
  if (!config.projectId || !config.apiKey) {
    return { status: 'upstream_error', error: 'Missing Firebase configuration' };
  }
  const cleanId = safeDecode(String(idOrSlug || '')).trim();
  if (!cleanId) return { status: 'not_found' };

  // 1. Direct doc ID lookup (supports legacy UUID / Firestore doc ID URLs)
  const direct = await fetchFirestoreDocById(config, cleanId);
  if (direct.status === 'found' || direct.status === 'upstream_error') {
    return direct;
  }

  // 2. Direct stored slug field lookup
  const bySlugField = await queryFirestoreNewsBySlugField(config, cleanId);
  if (bySlugField.status === 'found') {
    return bySlugField;
  }

  // 3. Slug / legacy prefix scan across published news (cached first, then fresh for just-published articles)
  const targetSlug = slugifyArabic(cleanId);
  for (const fresh of [false, true]) {
    try {
      const articles = await fetchPublishedNewsForSitemap(fresh ? { fresh: true } : undefined);
      const matched = articles.find((a) => {
        const canonicalSlug = resolveNewsSlug(a);
        return (
          canonicalSlug === cleanId ||
          (targetSlug && canonicalSlug === targetSlug) ||
          cleanId.startsWith(`${a.id}-`) ||
          (a.id.length > 8 && cleanId.includes(a.id))
        );
      });
      if (matched) {
        const full = await fetchFirestoreDocById(config, matched.id);
        if (full.status === 'found') return full;
        return {
          status: 'found',
          meta: {
            id: matched.id,
            slug: matched.slug,
            title: matched.title,
            summary: matched.summary,
            image: matched.image,
            date: matched.date,
            updatedAt: matched.updatedAt,
            category: matched.category,
            newsType: 'news'
          }
        };
      }
    } catch {
      break;
    }
  }

  return { status: 'not_found' };
}

export function injectNotFoundMetaTags(html: string): string {
  const notFoundTitle = 'الخبر غير موجود | قناة الاتحاد السكندري';
  const notFoundDesc = 'عذراً، هذا الخبر أو المقال غير موجود أو تم حذفه من المنصة.';
  let result = html;

  result = result.replace(/<title>.*?<\/title>/i, () => `<title>${notFoundTitle}</title>`);

  if (result.includes('name="robots"')) {
    result = result.replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i, () => `<meta name="robots" content="noindex, nofollow" />`);
  } else {
    result = result.replace('</head>', () => `  <meta name="robots" content="noindex, nofollow" />\n  </head>`);
  }

  result = result.replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/gi, '');

  if (result.includes('name="description"')) {
    result = result.replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i, () => `<meta name="description" content="${notFoundDesc}" />`);
  } else {
    result = result.replace('</head>', () => `  <meta name="description" content="${notFoundDesc}" />\n  </head>`);
  }

  result = result.replace(/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i, () => `<meta property="og:title" content="${notFoundTitle}" />`);
  result = result.replace(/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i, () => `<meta property="og:description" content="${notFoundDesc}" />`);

  result = result.replace(/<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i, () => `<meta name="twitter:title" content="${notFoundTitle}" />`);
  result = result.replace(/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i, () => `<meta name="twitter:description" content="${notFoundDesc}" />`);

  result = result.replace(/<script\b[^>]*id=["']app-structured-data["'][^>]*>[\s\S]*?<\/script>/gi, '');
  result = result.replace(/<script\s+type="application\/ld\+json">[\s\S]*?"NewsArticle"[\s\S]*?<\/script>/gi, '');

  return result;
}

export function injectBusinessNoindexTags(html: string): string {
  const businessTitle = 'دليل أعمال وخدمات جماهير الاتحاد | قناة الاتحاد السكندري';
  let result = html;

  result = result.replace(/<title>.*?<\/title>/i, () => `<title>${businessTitle}</title>`);

  if (result.includes('name="robots"')) {
    result = result.replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i, () => `<meta name="robots" content="noindex, nofollow" />`);
  } else {
    result = result.replace('</head>', () => `  <meta name="robots" content="noindex, nofollow" />\n  </head>`);
  }

  // Business detail pages must not be indexed or advertise a canonical indexable URL
  result = result.replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/gi, '');
  result = result.replace(/<script\b[^>]*id=["']app-structured-data["'][^>]*>[\s\S]*?<\/script>/gi, '');

  return result;
}

function articleParagraphs(meta: NewsMeta): string[] {
  const plain = String(meta.content || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]+/g, ' ')
    .trim();
  const body = plain.split('\n').map(p => p.trim()).filter(Boolean);
  const summary = String(meta.summary || '').trim();
  const joined = body.join(' ');
  return summary && !joined.includes(summary) ? [summary, ...body] : body;
}

function injectArticleBody(html: string, meta: NewsMeta): string {
  const paragraphs = articleParagraphs(meta);
  if (!meta.title && !paragraphs.length) return html;
  const metaLine = [meta.category, meta.author, meta.date].filter(Boolean).map(v => escapeHtml(String(v))).join(' · ');
  const article = [
    '<article dir="rtl" lang="ar" style="max-width:760px;margin:0 auto;padding:16px;color:inherit;font-size:.95rem;line-height:1.9">',
    `<h1 style="font-size:1.35rem;line-height:1.6;margin:0 0 8px">${escapeHtml(meta.title || '')}</h1>`,
    metaLine ? `<p style="font-size:.8rem;opacity:.7;margin:0 0 12px">${metaLine}</p>` : '',
    ...paragraphs.map(p => `<p style="margin:0 0 10px">${escapeHtml(p)}</p>`),
    '</article>'
  ].filter(Boolean).join('');
  return html.replace(/<div id="root">[\s\S]*?(?=<\/div>\s*(?:<script|<\/body>))<\/div>/i, () => `<div id="root">${article}</div>`);
}

export function injectNewsMetaTags(html: string, meta: NewsMeta, canonicalUrl?: string): string {
  if (!meta.title && !meta.image) return html;

  const siteOrigin = 'https://itthadalextv.com';
  const siteName = 'قناة الاتحاد السكندري';
  const title = (meta.title || siteName).replace(/\s+/g, ' ').trim();
  const titleTag = title.includes(siteName) ? title : `${title} | ${siteName}`;
  const desc = (meta.summary || 'تطبيق قناة الاتحاد السكندري - زعيم الثغر وسيد البلد').replace(/\s+/g, ' ').trim();
  let image = meta.image || '/icon.png';

  if (image && !image.startsWith('http')) {
    image = `${siteOrigin}${image.startsWith('/') ? '' : '/'}${image}`;
  }

  const canonicalSlug = resolveNewsSlug(meta);
  const effectiveCanonical = canonicalUrl || `${siteOrigin}/news/${encodeURIComponent(canonicalSlug)}`;
  const datePublished = meta.date || new Date().toISOString();
  const dateModified = meta.updatedAt || meta.date || datePublished;

  let result = html;

  // 1. Replace <title>
  result = result.replace(/<title>.*?<\/title>/i, () => `<title>${escapeHtml(titleTag)}</title>`);

  // 2. Inject or replace canonical link
  if (result.includes('rel="canonical"')) {
    result = result.replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i, () => `<link rel="canonical" href="${escapeHtml(effectiveCanonical)}" />`);
  } else {
    result = result.replace('</head>', () => `  <link rel="canonical" href="${escapeHtml(effectiveCanonical)}" />\n  </head>`);
  }

  // 2b. Ensure index, follow robots tag on valid article pages
  const robotsContent = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
  if (result.includes('name="robots"')) {
    result = result.replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i, () => `<meta name="robots" content="${robotsContent}" />`);
  } else {
    result = result.replace('</head>', () => `  <meta name="robots" content="${robotsContent}" />\n  </head>`);
  }

  // 3. Meta description
  if (result.includes('name="description"')) {
    result = result.replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i, () => `<meta name="description" content="${escapeHtml(desc)}" />`);
  } else {
    result = result.replace('</head>', () => `  <meta name="description" content="${escapeHtml(desc)}" />\n  </head>`);
  }

  // 4. OpenGraph tags
  const ogTags = [
    { prop: 'og:title', val: title },
    { prop: 'og:description', val: desc },
    { prop: 'og:url', val: effectiveCanonical },
    { prop: 'og:image', val: image },
    { prop: 'og:image:secure_url', val: image },
    { prop: 'og:image:alt', val: title },
    { prop: 'og:type', val: 'article' },
    { prop: 'og:site_name', val: siteName },
    { prop: 'og:locale', val: 'ar_EG' },
    ...(meta.date ? [{ prop: 'article:published_time', val: meta.date }] : []),
    ...(dateModified ? [{ prop: 'article:modified_time', val: dateModified }] : []),
    ...(meta.category ? [{ prop: 'article:section', val: meta.category }] : []),
    ...(meta.author ? [{ prop: 'article:author', val: meta.author }] : [])
  ];

  for (const tag of ogTags) {
    const regex = new RegExp(`<meta\\s+property="${tag.prop}"\\s+content="[^"]*"\\s*\\/?>`, 'i');
    if (result.match(regex)) {
      result = result.replace(regex, () => `<meta property="${tag.prop}" content="${escapeHtml(tag.val)}" />`);
    } else {
      result = result.replace('</head>', () => `  <meta property="${tag.prop}" content="${escapeHtml(tag.val)}" />\n  </head>`);
    }
  }

  // 5. Twitter tags
  const twitterTags = [
    { name: 'twitter:card', val: 'summary_large_image' },
    { name: 'twitter:title', val: title },
    { name: 'twitter:description', val: desc },
    { name: 'twitter:image', val: image },
    { name: 'twitter:image:alt', val: title }
  ];

  for (const tag of twitterTags) {
    const regex = new RegExp(`<meta\\s+name="${tag.name}"\\s+content="[^"]*"\\s*\\/?>`, 'i');
    if (result.match(regex)) {
      result = result.replace(regex, () => `<meta name="${tag.name}" content="${escapeHtml(tag.val)}" />`);
    } else {
      result = result.replace('</head>', () => `  <meta name="${tag.name}" content="${escapeHtml(tag.val)}" />\n  </head>`);
    }
  }

  // 6. Schema.org NewsArticle JSON-LD
  const schema = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    "mainEntityOfPage": {
      "@type": "WebPage",
      "@id": effectiveCanonical
    },
    "headline": title,
    "description": desc,
    "image": [image],
    "datePublished": datePublished,
    "dateModified": dateModified,
    "author": {
      "@type": meta.newsType === 'article' ? "Person" : "Organization",
      "name": meta.author || "المحرر الصحفي",
      "url": siteOrigin
    },
    "publisher": {
      "@type": "Organization",
      "name": siteName,
      "logo": {
        "@type": "ImageObject",
        "url": `${siteOrigin}/icon.png`,
        "width": 512,
        "height": 512
      }
    },
    "articleSection": meta.category || "أخبار النادي",
    "inLanguage": "ar-EG"
  };

  result = result.replace(/<script\b[^>]*id=["']app-structured-data["'][^>]*>[\s\S]*?<\/script>/gi, '');
  const schemaTag = `\n  <script type="application/ld+json">\n${serializeJsonLd(schema)}\n  </script>\n`;
  result = result.replace('</head>', () => `${schemaTag}</head>`);

  // 7. Article data for the client, so the server-rendered text survives a failed client fetch
  const ssrDataTag = `\n  <script type="application/json" id="news-ssr-data">${serializeJsonLd({
    id: meta.id,
    slug: canonicalSlug,
    title: meta.title,
    content: meta.content || '',
    summary: meta.summary || '',
    image: meta.image || '',
    date: meta.date || '',
    updatedAt: meta.updatedAt || '',
    author: meta.author || '',
    category: meta.category || '',
    newsType: meta.newsType || 'news'
  })}</script>\n`;
  result = result.replace('</head>', () => `${ssrDataTag}</head>`);
  result = injectArticleBody(result, meta);

  return result;
}

let cachedIndexHtml: string = '';

function getIndexHtml(): string {
  if (cachedIndexHtml) {
    return cachedIndexHtml;
  }

  const currentDir = getCurrentDir();
  const possiblePaths = [
    path.join(process.cwd(), 'dist', 'index.html'),
    path.join(process.cwd(), 'index.html'),
    path.resolve(process.cwd(), 'dist', 'index.html'),
    path.resolve(process.cwd(), 'index.html'),
    path.join(currentDir, '..', 'dist', 'index.html'),
    path.join(currentDir, '..', 'index.html'),
    path.join(currentDir, 'dist', 'index.html'),
    path.join(currentDir, 'index.html')
  ];

  for (const p of possiblePaths) {
    try {
      if (fs.existsSync(p)) {
        const content = fs.readFileSync(p, 'utf8');
        if (content && content.includes('<html')) {
          cachedIndexHtml = content;
          return content;
        }
      }
    } catch (readErr: any) {
      console.warn(`[news-meta] Could not read index.html at "${p}":`, readErr?.message || readErr);
    }
  }

  console.error('[news-meta] Critical: index.html not found in any candidate path. Checked paths:', possiblePaths, 'process.cwd():', process.cwd());
  return '';
}

async function handleBusinessNoindex(_req: any, res: any) {
  const html = getIndexHtml();
  if (!html) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    return res.status(200).send('<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"/><meta name="robots" content="noindex, nofollow" /><title>قناة الاتحاد السكندري</title></head><body><div id="root"></div></body></html>');
  }
  const patchedHtml = injectBusinessNoindexTags(html);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=86400');
  return res.status(200).send(patchedHtml);
}

async function handleNewsMeta(
  req: any,
  res: any,
  deps: { fetchNewsMetadata?: typeof fetchNewsMetadata } = {}
) {
  try {
    // 1. Extract ID/slug from query params, forwarded headers, or URL
    let id = '';
    let slug = '';

    if (req.query?.id && typeof req.query.id === 'string') {
      id = safeDecode(req.query.id).trim();
      if (req.query.slug && typeof req.query.slug === 'string') {
        slug = safeDecode(req.query.slug).trim();
      }
    }

    const rawUrl = (req.headers?.['x-forwarded-uri'] as string) ||
                   (req.headers?.['x-matched-path'] as string) ||
                   req.url || '';

    if (!id && rawUrl) {
      const cleanPath = rawUrl.split('?')[0];
      const match = cleanPath.match(/\/news\/([^/?#]+)(?:\/([^/?#]+))?/);
      if (match) {
        id = safeDecode(match[1]).trim();
        slug = match[2] ? safeDecode(match[2]).trim() : '';
      }
    }

    // 2. Load base HTML template
    const html = getIndexHtml();

    if (!html) {
      console.error('[news-meta] dist/index.html is missing on disk for news request:', id || '(root)');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.status(500).send('<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"/><title>قناة الاتحاد السكندري</title></head><body>حدث خطأ في تحميل الصفحة</body></html>');
    }

    if (!id) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=86400');
      return res.status(200).send(html);
    }

    // 3. Fetch article first, then enforce permanent 301 redirect from legacy IDs/UUIDs/extra slugs/trailing slashes to canonical slug URL
    try {
      const fetchResult = await (deps.fetchNewsMetadata || fetchNewsMetadata)(id);

      if (fetchResult.status === 'found') {
        const canonicalSlug = resolveNewsSlug(fetchResult.meta);
        const canonicalPath = `/news/${encodeURIComponent(canonicalSlug)}`;
        const cleanPath = rawUrl.split('?')[0];
        const hasTrailingSlash = req.query?.trailing === '1' || (cleanPath.length > 6 && cleanPath.endsWith('/'));

        if (slug || hasTrailingSlash || id !== canonicalSlug) {
          res.setHeader('Location', canonicalPath);
          res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
          return res.status(301).end();
        }

        const canonicalUrl = `https://itthadalextv.com${canonicalPath}`;
        const enrichedHtml = injectNewsMetaTags(html, fetchResult.meta, canonicalUrl);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=86400');
        return res.status(200).send(enrichedHtml);
      }

      if (fetchResult.status === 'not_found') {
        console.warn(`[news-meta] Article not found in Firestore for ID/slug: "${id}"`);
        const notFoundHtml = injectNotFoundMetaTags(html);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=60');
        return res.status(404).send(notFoundHtml);
      }

      console.error(`[news-meta] Upstream Firestore error fetching news "${id}":`, fetchResult.error);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.status(200).send(html);

    } catch (fetchErr: any) {
      console.error(`[news-meta] Unexpected error during metadata lookup for "${id}":`, fetchErr?.message || fetchErr);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.status(200).send(html);
    }
  } catch (err: any) {
    console.error('[news-meta] Unhandled root exception in handler:', err);
    try {
      const fallbackHtml = getIndexHtml();
      if (fallbackHtml) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        return res.status(200).send(fallbackHtml);
      }
    } catch (_) {}
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(500).send('<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"/><title>قناة الاتحاد السكندري</title></head><body>حدث خطأ في معالجة الطلب</body></html>');
  }
}

export default async function handler(
  req: any,
  res: any,
  deps: { fetchNewsMetadata?: typeof fetchNewsMetadata } = {}
) {
  const seoType = getSeoType(req);

  switch (seoType) {
    case 'sitemap':
      return handleSitemap(req, res);
    case 'news-sitemap':
      return handleNewsSitemap(req, res);
    case 'business-noindex':
      return handleBusinessNoindex(req, res);
    case 'meta':
    case '':
      return handleNewsMeta(req, res, deps);
    default:
      return res.status(400).json({ error: 'Invalid SEO type' });
  }
}
