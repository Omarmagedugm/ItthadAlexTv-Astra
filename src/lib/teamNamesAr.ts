/**
 * Arabic display name dictionary for Egyptian football clubs & competitions
 * returned by SportScore API (original English names and slugs stay intact).
 */

const TEAM_NAMES_BY_SLUG: Record<string, string> = {
  // Current Egyptian Premier League & Cup clubs from SportScore
  'ittihad-alexandria-sc': 'الاتحاد السكندري',
  'al-ittihad-alexandria': 'الاتحاد السكندري',
  'abou-qir-fertilizers-sc': 'أبو قير للأسمدة',
  'al-ahly-fc': 'الأهلي',
  'al-ahly': 'الأهلي',
  'al-masry': 'المصري',
  'al-masry-sc': 'المصري',
  'asyut-petroleum': 'بترول أسيوط',
  'bank-el-ahly': 'البنك الأهلي',
  'national-bank-of-egypt': 'البنك الأهلي',
  'ceramica-cleopatra-fc': 'سيراميكا كليوباترا',
  'ceramica-cleopatra': 'سيراميكا كليوباترا',
  'el-gounah': 'الجونة',
  'el-gouna': 'الجونة',
  'el-mokawloon-el-arab': 'المقاولون العرب',
  'arab-contractors': 'المقاولون العرب',
  'enppi': 'إنبي',
  'enppi-sc': 'إنبي',
  'ghazl-el-mahallah': 'غزل المحلة',
  'ghazl-el-mahalla': 'غزل المحلة',
  'modern-sport-fc': 'مودرن سبورت',
  'modern-future-fc': 'مودرن سبورت',
  'olympic-el-qanal': 'القناة',
  'el-qanah': 'القناة',
  'petrojet': 'بتروجيت',
  'pyramids-fc': 'بيراميدز',
  'pyramids': 'بيراميدز',
  'smouha-sc': 'سموحة',
  'smouha': 'سموحة',
  'talaea-el-gaish': 'طلائع الجيش',
  'talaea-el-geish': 'طلائع الجيش',
  'wadi-degla-sc': 'وادي دجلة',
  'wadi-degla': 'وادي دجلة',
  'zamalek-sc': 'الزمالك',
  'zamalek': 'الزمالك',
  'zed-fc': 'زد',
  'zed': 'زد',

  // Additional common Egyptian clubs that may appear in league/cup fixtures
  'ismaily-sc': 'الإسماعيلي',
  'ismaily': 'الإسماعيلي',
  'pharco-fc': 'فاركو',
  'pharco': 'فاركو',
  'haras-el-hodood': 'حرس الحدود',
  'haras-el-hedoud': 'حرس الحدود',
  'el-dakhlia': 'الداخلية',
  'el-dakhleya': 'الداخلية',
  'baladiyat-el-mahalla': 'بلدية المحلة',
  'baladiyat-el-mahallah': 'بلدية المحلة',
  'kahraba-ismailia': 'كهرباء الإسماعيلية',
  'el-geish': 'طلائع الجيش',
  'misr-lel-makkasa': 'مصر للمقاصة',
  'aswan-sc': 'أسوان',
  'aswan': 'أسوان',
  'eastern-company': 'إيسترن كومباني',
  'olympic-alexandria': 'الأوليمبي',
  'tersana-sc': 'الترسانة',
  'la-viena-fc': 'لافيينا',
  'suez-sc': 'منتخب السويس',
  'raya-sc': 'راية',
};

const TEAM_NAMES_BY_NORMALIZED_NAME: Record<string, string> = {
  'ittihad alexandria sc': 'الاتحاد السكندري',
  'ittihad alexandria': 'الاتحاد السكندري',
  'al ittihad alexandria': 'الاتحاد السكندري',
  'al ittihad alexandria club': 'الاتحاد السكندري',
  'abou qir fertilizers sc': 'أبو قير للأسمدة',
  'abu qir fertilizers': 'أبو قير للأسمدة',
  'al ahly fc': 'الأهلي',
  'al ahly sc': 'الأهلي',
  'al ahly': 'الأهلي',
  'al masry': 'المصري',
  'al masry sc': 'المصري',
  'asyut petroleum': 'بترول أسيوط',
  'bank el ahly': 'البنك الأهلي',
  'national bank of egypt': 'البنك الأهلي',
  'national bank': 'البنك الأهلي',
  'ceramica cleopatra fc': 'سيراميكا كليوباترا',
  'ceramica cleopatra': 'سيراميكا كليوباترا',
  'el gounah': 'الجونة',
  'el gouna': 'الجونة',
  'el mokawloon el arab': 'المقاولون العرب',
  'arab contractors': 'المقاولون العرب',
  'enppi': 'إنبي',
  'enppi sc': 'إنبي',
  'ghazl el mahallah': 'غزل المحلة',
  'ghazl el mahalla': 'غزل المحلة',
  'modern sport fc': 'مودرن سبورت',
  'modern sport': 'مودرن سبورت',
  'modern future fc': 'مودرن سبورت',
  'future fc': 'مودرن سبورت',
  'olympic el qanal': 'القناة',
  'el qanah': 'القناة',
  'el qanal': 'القناة',
  'petrojet': 'بتروجيت',
  'pyramids fc': 'بيراميدز',
  'pyramids': 'بيراميدز',
  'smouha sc': 'سموحة',
  'smouha': 'سموحة',
  'talaea el gaish': 'طلائع الجيش',
  'tala ea el gaish': 'طلائع الجيش',
  'talaea el geish': 'طلائع الجيش',
  'wadi degla sc': 'وادي دجلة',
  'wadi degla': 'وادي دجلة',
  'zamalek sc': 'الزمالك',
  'zamalek': 'الزمالك',
  'zed fc': 'زد',
  'zed': 'زد',
  'ismaily sc': 'الإسماعيلي',
  'ismaily': 'الإسماعيلي',
  'pharco fc': 'فاركو',
  'pharco': 'فاركو',
  'haras el hodood': 'حرس الحدود',
  'haras el hedoud': 'حرس الحدود',
  'el dakhlia': 'الداخلية',
  'el dakhleya': 'الداخلية',
  'baladiyat el mahalla': 'بلدية المحلة',
  'baladiyat el mahallah': 'بلدية المحلة',
  'kahraba ismailia': 'كهرباء الإسماعيلية',
  'aswan sc': 'أسوان',
  'aswan': 'أسوان',
  'misr lel makkasa': 'مصر للمقاصة',
  'eastern company': 'إيسترن كومباني',
  'olympic alexandria': 'الأوليمبي',
  'tersana sc': 'الترسانة',
  'la viena fc': 'لافيينا',
};

const COMPETITION_NAMES_BY_SLUG: Record<string, string> = {
  'egyptian-premier-league': 'الدوري المصري الممتاز',
  'egypt-league-cup': 'كأس رابطة الأندية المصرية',
  'egyptian-scores-cup': 'كأس مصر',
  'egypt-cup': 'كأس مصر',
  'egypt-super-cup': 'كأس السوبر المصري',
  'egyptian-super-cup': 'كأس السوبر المصري',
};

const COMPETITION_NAMES_BY_NORMALIZED_NAME: Record<string, string> = {
  'egyptian premier league': 'الدوري المصري الممتاز',
  'egypt league cup': 'كأس رابطة الأندية المصرية',
  'egyptian scores cup': 'كأس مصر',
  'egypt cup': 'كأس مصر',
  'egyptian cup': 'كأس مصر',
  'egypt super cup': 'كأس السوبر المصري',
  'egyptian super cup': 'كأس السوبر المصري',
};

function normalizeLookupKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’`\-_./]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function translateTeamNameAr(name?: string, slug?: string): string {
  if (!name && !slug) return '';
  if (name && /[\u0600-\u06FF]/.test(name)) return name;
  if (slug) {
    const bySlug = TEAM_NAMES_BY_SLUG[slug.toLowerCase().trim()];
    if (bySlug) return bySlug;
  }
  if (name) {
    const normalized = normalizeLookupKey(name);
    const byName = TEAM_NAMES_BY_NORMALIZED_NAME[normalized];
    if (byName) return byName;
    const strippedSuffix = normalized.replace(/\s+(fc|sc|cf|club)$/, '').trim();
    const byBase = TEAM_NAMES_BY_NORMALIZED_NAME[strippedSuffix];
    if (byBase) return byBase;
    return name;
  }
  return slug ?? '';
}

export function translateCompetitionNameAr(name?: string, slug?: string): string {
  if (!name && !slug) return '';
  if (name && /[\u0600-\u06FF]/.test(name)) return name;
  if (slug) {
    const bySlug = COMPETITION_NAMES_BY_SLUG[slug.toLowerCase().trim()];
    if (bySlug) return bySlug;
  }
  if (name) {
    const normalized = normalizeLookupKey(name);
    const byName = COMPETITION_NAMES_BY_NORMALIZED_NAME[normalized];
    if (byName) return byName;
    return name;
  }
  return slug ?? '';
}
