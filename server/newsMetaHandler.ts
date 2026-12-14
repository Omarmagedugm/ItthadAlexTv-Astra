import { escapeHtml, serializeJsonLd } from './htmlSafety.js';
import { fetchPublishedNewsForSitemap, resolveNewsSlug, slugifyArabic } from './sitemapHandler.js';
import fs from 'fs';
import path from 'path';
import https from 'https';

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

let cachedConfig: any = null;
function getFirebaseConfig() {
  if (!cachedConfig) {
    const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      try {
        cachedConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      } catch (_) {}
    }
    if (!cachedConfig || !cachedConfig.apiKey) {
      cachedConfig = {
        projectId: process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_CONFIG.projectId,
        apiKey: process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY || DEFAULT_FIREBASE_CONFIG.apiKey,
        firestoreDatabaseId: process.env.VITE_FIREBASE_DATABASE_ID || process.env.FIREBASE_DATABASE_ID || DEFAULT_FIREBASE_CONFIG.firestoreDatabaseId
      };
    }
  }
  return cachedConfig;
}

function parseDocToMeta(docId: string, json: any): NewsMeta | null {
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
  return { id: docId, slug, title, summary, image, date, updatedAt, author, category, newsType, content };
}

async function fetchDocDirect(config: any, docId: string): Promise<NewsMeta | null> {
  const dbId = config.firestoreDatabaseId || '(default)';
  const docUrl = `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/${dbId}/documents/news/${encodeURIComponent(docId)}?key=${config.apiKey}`;
  return new Promise((resolve) => {
    const req = https.get(docUrl, { timeout: 3500 }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        return resolve(null);
      }
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        try {
          resolve(parseDocToMeta(docId, JSON.parse(raw)));
        } catch {
          resolve(null);
        }
      });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
  });
}

export async function fetchNewsMetadata(idOrSlug: string): Promise<NewsMeta | null> {
  const config = getFirebaseConfig();
  if (!config.projectId || !config.apiKey) return null;
  const cleanId = idOrSlug.trim();
  if (!cleanId) return null;

  const direct = await fetchDocDirect(config, cleanId);
  if (direct) return direct;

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
        const full = await fetchDocDirect(config, matched.id);
        if (full) return full;
        return {
          id: matched.id,
          slug: matched.slug,
          title: matched.title,
          summary: matched.summary,
          image: matched.image,
          date: matched.date,
          updatedAt: matched.updatedAt,
          category: matched.category,
          newsType: 'news'
        };
      }
    } catch {
      break;
    }
  }
  return null;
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

  result = result.replace(/<title>.*?<\/title>/i, () => `<title>${escapeHtml(titleTag)}</title>`);

  if (result.includes('rel="canonical"')) {
    result = result.replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i, () => `<link rel="canonical" href="${escapeHtml(effectiveCanonical)}" />`);
  } else {
    result = result.replace('</head>', () => `  <link rel="canonical" href="${escapeHtml(effectiveCanonical)}" />\n  </head>`);
  }

  const robotsContent = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
  if (result.includes('name="robots"')) {
    result = result.replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i, () => `<meta name="robots" content="${robotsContent}" />`);
  } else {
    result = result.replace('</head>', () => `  <meta name="robots" content="${robotsContent}" />\n  </head>`);
  }

  if (result.includes('name="description"')) {
    result = result.replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i, () => `<meta name="description" content="${escapeHtml(desc)}" />`);
  } else {
    result = result.replace('</head>', () => `  <meta name="description" content="${escapeHtml(desc)}" />\n  </head>`);
  }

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

  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      {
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
      },
      {
        "@type": "BreadcrumbList",
        "itemListElement": [
          { "@type": "ListItem", "position": 1, "name": "الرئيسية", "item": `${siteOrigin}/` },
          { "@type": "ListItem", "position": 2, "name": "أخبار النادي", "item": `${siteOrigin}/news` },
          { "@type": "ListItem", "position": 3, "name": title, "item": effectiveCanonical }
        ]
      }
    ]
  };

  result = result.replace(/<script\b[^>]*id=["']app-structured-data["'][^>]*>[\s\S]*?<\/script>/gi, '');
  const schemaTag = `\n  <script id="app-structured-data" type="application/ld+json">\n${serializeJsonLd(schema)}\n  </script>\n`;
  result = result.replace('</head>', () => `${schemaTag}</head>`);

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
