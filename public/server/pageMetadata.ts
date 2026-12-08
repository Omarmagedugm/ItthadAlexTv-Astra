import { escapeHtml, serializeJsonLd } from './htmlSafety';
import { formatPageTitle } from '../src/lib/seo';

export interface PublicPageMetaEntry {
  title: string;
  description: string;
  pageType?: 'WebPage' | 'CollectionPage' | 'AboutPage';
  canonicalPath?: string;
}

export const PUBLIC_PAGE_METADATA: Record<string, PublicPageMetaEntry> = {
  '/news': {
    title: 'أخبار الاتحاد السكندري العاجلة والحصرية',
    description: 'تابع أحدث أخبار نادي الاتحاد السكندري في كرة القدم وكرة السلة وكافة الألعاب الرياضية، وتحليلات ومقالات حصرية عن زعيم الثغر لحظة بلحظة.',
    pageType: 'CollectionPage'
  },
  '/matches': {
    title: 'جدول مباريات ونتائج الاتحاد السكندري',
    description: 'تعرف على مواعيد ونتائج مباريات نادي الاتحاد السكندري القادمة والسابقة في الدوري والكأس ودوري السلة بتحديث فوري وتفاصيل شاملة.',
    pageType: 'CollectionPage'
  },
  '/media': {
    title: 'المركز الإعلامي – صور وفيديوهات الاتحاد السكندري',
    description: 'شاهد أهداف وملخصات مباريات الاتحاد السكندري وألبومات الصور الحصرية من التدريبات والمباريات ومدرجات جماهير زعيم الثغر.',
    pageType: 'CollectionPage'
  },
  '/live': {
    title: 'البث المباشر لمباريات وبرامج الاتحاد السكندري',
    description: 'شاهد البث المباشر لمباريات كرة القدم وكرة السلة وبرامج قناة الاتحاد السكندري والتغطيات الحصرية لحظة بلحظة بجودة عالية.',
    pageType: 'WebPage'
  },
  '/history': {
    title: 'تاريخ وبطولات نادي الاتحاد السكندري منذ 1906',
    description: 'استكشف تاريخ نادي الاتحاد السكندري العريق منذ عام 1906، سجل البطولات والألقاب في القدم والسلة، الخط الزمني والملاعب التاريخية.',
    pageType: 'AboutPage'
  },
  '/fanzone': {
    title: 'مدرج جماهير الاتحاد السكندري – التوقعات والتفاعل',
    description: 'شارك في مدرج جماهير سيد البلد، توقع نتائج مباريات الاتحاد السكندري، تفاعل في الاستفتاءات وتصدّر قائمة المشجعين.',
    pageType: 'CollectionPage'
  },
  '/club-members': {
    title: 'بوابة أعضاء نادي الاتحاد السكندري',
    description: 'الخدمات والإعلانات والرحلات والخصومات الحصرية المخصصة لأعضاء نادي الاتحاد السكندري وعائلاتهم في فرعي الشاطبي وسموحة.',
    pageType: 'WebPage'
  },
  '/discounts': {
    title: 'عروض وخصومات جماهير وأعضاء الاتحاد السكندري',
    description: 'اكتشف أحدث العروض والخصومات الحصرية المقدمة لجماهير وأعضاء نادي الاتحاد السكندري في الإسكندرية ومختلف المحافظات.',
    pageType: 'CollectionPage'
  },
  '/business': {
    title: 'دليل أعمال الاتحداوية – مشروعات وخدمات الجماهير',
    description: 'تصفح دليل أعمال ومشروعات مشجعي نادي الاتحاد السكندري وادعم الأنشطة التجارية والخدمات المقدمة من أبناء زعيم الثغر.',
    pageType: 'CollectionPage'
  },
  '/world-fans': {
    title: 'رابطة مشجعي الاتحاد السكندري حول العالم',
    description: 'تواصل مع روابط ومجموعات مشجعي نادي الاتحاد السكندري في مصر والدول العربية وجميع أنحاء العالم.',
    pageType: 'CollectionPage'
  },
  '/services': {
    title: 'الخدمات العامة لجماهير الاتحاد السكندري',
    description: 'باقة من الخدمات المجتمعية والتعليمية والمبادرات الموجهة لجماهير نادي الاتحاد السكندري وأبناء الإسكندرية.',
    pageType: 'WebPage'
  },
  '/library': {
    title: 'مكتبة نادي الاتحاد السكندري – الأناشيد والكتب والأرشيف',
    description: 'استمع لأناشيد وأهازيج جماهير الاتحاد السكندري وتصفح الكتب والوثائق والأرشيف الثقافي والتاريخي لنادي سيد البلد.',
    pageType: 'CollectionPage'
  },
  '/social': {
    title: 'الصفحة الرسمية لقناة الاتحاد السكندري – آخر المنشورات',
    description: 'تابع أحدث منشورات وتغطيات الصفحة الرسمية لقناة الاتحاد السكندري وحسابات النادي على مواقع التواصل الاجتماعي.',
    pageType: 'CollectionPage'
  },
  '/store': {
    title: 'متجر جماهير الاتحاد السكندري',
    description: 'تصفح منتجات وتيشيرتات وإكسسوارات جماهير نادي الاتحاد السكندري الرسمية بأفضل جودة.',
    pageType: 'CollectionPage'
  },
  '/game': {
    title: 'لعبة الاتحداوي – مغامرة سيد البلد التفاعلية',
    description: 'العب واستمتع بلعبة الاتحداوي الرسمية في شوارع الإسكندرية ونافس جماهير زعيم الثغر على أعلى النقاط.',
    pageType: 'WebPage'
  },
  '/privacy': {
    title: 'سياسة الخصوصية',
    description: 'سياسة الخصوصية وحماية البيانات الشخصية لمستخدمي موقع وتطبيق قناة الاتحاد السكندري.',
    canonicalPath: '/privacy-policy'
  },
  '/privacy-policy': {
    title: 'سياسة الخصوصية',
    description: 'سياسة الخصوصية وحماية البيانات الشخصية لمستخدمي موقع وتطبيق قناة الاتحاد السكندري.'
  },
  '/terms': {
    title: 'شروط الاستخدام والخدمة',
    description: 'الشروط والأحكام المنظمة لاستخدام موقع وتطبيق وخدمات قناة الاتحاد السكندري.'
  },
  '/data-deletion': {
    title: 'حذف بيانات المستخدم',
    description: 'تعليمات وطلب حذف حسابك وبياناتك الشخصية من موقع وتطبيق قناة الاتحاد السكندري.'
  },
  '/': {
    title: 'قناة الاتحاد السكندري – أخبار ومباريات وبث مباشر زعيم الثغر',
    description: 'المنصة الرسمية لجماهير نادي الاتحاد السكندري (سيد البلد): أخبار النادي العاجلة، جدول ونتائج المباريات، البث المباشر، المكتبة الإعلامية وتاريخ زعيم الثغر.',
    pageType: 'WebPage'
  }
};

const HOME_SECTIONS: Array<{ href: string; label: string; text: string }> = [
  { href: '/news', label: 'أخبار الاتحاد السكندري', text: 'آخر أخبار النادي وكرة القدم وكرة السلة وتغطية مستجدات زعيم الثغر على مدار الساعة.' },
  { href: '/matches', label: 'مواعيد ونتائج المباريات', text: 'جدول مباريات الاتحاد السكندري القادمة ونتائج اللقاءات السابقة في الدوري والبطولات.' },
  { href: '/live', label: 'البث المباشر', text: 'تابع البث المباشر لمباريات الاتحاد السكندري وأحداث النادي لحظة بلحظة.' },
  { href: '/library', label: 'صور وفيديوهات', text: 'معرض صور وفيديوهات المباريات والتدريبات والمناسبات الجماهيرية لقناة الاتحاد.' },
  { href: '/history', label: 'تاريخ النادي', text: 'محطات وإنجازات تاريخ نادي الاتحاد السكندري ورموزه وأبرز لاعبيه عبر الزمن.' },
  { href: '/fanzone', label: 'ساحة الجماهير', text: 'مساحة تفاعلية لجماهير زعيم الثغر لمشاركة المنشورات والنقاشات والتصويتات.' },
  { href: '/club-members', label: 'خدمات الأعضاء', text: 'مزايا وخصومات ورحلات وأنشطة أعضاء قناة الاتحاد السكندري وتفاصيل الاشتراك.' },
  { href: '/business', label: 'دليل الأعمال', text: 'دليل المشروعات والخدمات من جماهير الاتحاد السكندري مع بيانات التواصل.' },
];

export function renderHomeContent(): string {
  const description = PUBLIC_PAGE_METADATA['/'].description;
  const sections = HOME_SECTIONS.map(
    ({ href, label, text }) =>
      `<li><a class="ssr-card" href="${href}"><h2>${escapeHtml(label)}</h2><p>${escapeHtml(text)}</p></a></li>`
  ).join('');
  return [
    `<style>`,
    `.ssr-shell{max-width:1280px;margin:0 auto;padding:24px 16px 40px;min-height:100vh;background:#072418;color:#f2f7f3;font-family:'Alexandria',system-ui,-apple-system,sans-serif;line-height:1.7}`,
    `html:not(.dark) .ssr-shell{background:#f5f5ef;color:#18352c}`,
    `.ssr-top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0 18px;border-bottom:1px solid #1f543e;font-size:12px;color:#9dc0b0}`,
    `html:not(.dark) .ssr-top{border-color:#dfe5da;color:#4d5f54}`,
    `.ssr-badge{display:inline-flex;align-items:center;gap:8px;font-weight:700;color:#c5e589}`,
    `html:not(.dark) .ssr-badge{color:#066c53}`,
    `.ssr-hero{padding:26px 0 22px}`,
    `.ssr-hero h1{margin:0 0 12px;font-size:clamp(26px,4vw,42px);font-weight:800;line-height:1.45;color:#fff}`,
    `html:not(.dark) .ssr-hero h1{color:#123c30}`,
    `.ssr-hero h1 span{color:#c5e589}`,
    `html:not(.dark) .ssr-hero h1 span{color:#066c53}`,
    `.ssr-hero p{margin:0 0 10px;max-width:740px;font-size:14px;line-height:1.9;color:#cfe2d6}`,
    `html:not(.dark) .ssr-hero p{color:#4d5f54}`,
    `.ssr-grid{list-style:none;margin:20px 0 0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}`,
    `@media(max-width:960px){.ssr-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}`,
    `@media(max-width:520px){.ssr-grid{grid-template-columns:1fr}}`,
    `.ssr-card{display:block;height:100%;padding:16px;border-radius:12px;background:#0d3324;border:1px solid #1f543e;text-decoration:none;color:inherit}`,
    `html:not(.dark) .ssr-card{background:#fff;border-color:#dfe5da}`,
    `.ssr-card h2{margin:0 0 6px;font-size:14px;font-weight:700;color:#c5e589}`,
    `html:not(.dark) .ssr-card h2{color:#066c53}`,
    `.ssr-card p{margin:0;font-size:12px;line-height:1.75;color:#9dc0b0}`,
    `html:not(.dark) .ssr-card p{color:#4d5f54}`,
    `</style>`,
    `<main class="ssr-shell" dir="rtl" lang="ar">`,
    `<header class="ssr-top"><span class="ssr-badge">قناة الاتحاد السكندري</span><span lang="en">ITTIHAD ALEX TV</span></header>`,
    `<section class="ssr-hero">`,
    `<h1>قناة الاتحاد السكندري <span>- زعيم الثغر</span></h1>`,
    `<p>${escapeHtml(description)}</p>`,
    `<p>قناة الاتحاد السكندري (اتحاد أليكس تيفي) منصة جماهيرية متخصصة تنقل أخبار نادي الاتحاد السكندري`,
    ` ومباريات كرة القدم وكرة السلة ومواعيد المباريات والنتائج مباشرة، مع صور وفيديوهات حصرية`,
    ` وتغطية لجماهير زعيم الثغر في الإسكندرية وحول العالم.</p>`,
    `</section>`,
    `<ul class="ssr-grid">`,
    sections,
    `</ul>`,
    `</main>`,
  ].join('');
}

export function injectPageMetadata(html: string, pathname: string): string {
  const page = PUBLIC_PAGE_METADATA[pathname];
  if (!page) return html;
  const siteOrigin = 'https://itthadalextv.com';
  const siteName = 'قناة الاتحاد السكندري';
  const fullTitle = formatPageTitle(page.title);
  const title = escapeHtml(fullTitle);
  const description = escapeHtml(page.description);
  const canonicalPath = page.canonicalPath || pathname;
  const url = escapeHtml(`${siteOrigin}${canonicalPath}`);
  const ogImage = `${siteOrigin}/icon.png`;

  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': page.pageType || 'WebPage',
        '@id': `${siteOrigin}${canonicalPath}#webpage`,
        url: `${siteOrigin}${canonicalPath}`,
        name: fullTitle,
        description: page.description,
        inLanguage: 'ar-EG',
        isPartOf: { '@id': `${siteOrigin}/#website` }
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${siteOrigin}${canonicalPath}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: `${siteOrigin}/` },
          { '@type': 'ListItem', position: 2, name: page.title, item: `${siteOrigin}${canonicalPath}` }
        ]
      }
    ]
  };

  const tags = [
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${siteName}" />`,
    `<meta property="og:locale" content="ar_EG" />`,
    `<meta property="og:image" content="${ogImage}" />`,
    `<meta property="og:image:secure_url" content="${ogImage}" />`,
    `<meta property="og:image:alt" content="${title}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<meta name="twitter:image" content="${ogImage}" />`,
    `<meta name="twitter:image:alt" content="${title}" />`,
    `<script id="app-structured-data" type="application/ld+json">${serializeJsonLd(schema)}</script>`
  ].join('\n    ');

  const result = html
    .replace(/\s*<link\b[^>]*\brel=["']canonical["'][^>]*>/gi, '')
    .replace(/\s*<meta\b[^>]*(?:name|property)=["'](?:description|og:(?:title|description|url|type|site_name|locale|image|image:secure_url|image:alt)|twitter:(?:card|title|description|image|image:alt))["'][^>]*>/gi, '')
    .replace(/\s*<script\b[^>]*id=["']app-structured-data["'][^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${title}</title>`)
    .replace(/\s*<\/head>/i, () => `\n    ${tags}\n  </head>`);

  if (pathname === '/') {
    return result.replace(/<div id="root">[\s\S]*?(?=<\/div>\s*(?:<script|<\/body>))<\/div>/i, () => `<div id="root">${renderHomeContent()}</div>`);
  }
  return result;
}
