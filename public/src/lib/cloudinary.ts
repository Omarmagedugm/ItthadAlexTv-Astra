let cloudinaryMapCache: Record<string, string> | null = null;
let cloudinaryMapPromise: Promise<void> | null = null;

function ensureCloudinaryMapLoaded() {
  if (cloudinaryMapCache || cloudinaryMapPromise) return;
  cloudinaryMapPromise = import('./cloudinaryToFirestoreMap')
    .then((mod) => {
      cloudinaryMapCache = mod.CLOUDINARY_TO_FIRESTORE_MAP;
    })
    .catch(() => {
      cloudinaryMapCache = {};
    });
}

const CONVERTED_MIGRATED_WEBP_STEMS = new Set([
  '66_isgeggipdo1djeoyxu98',
  '40_savueq2a5k1qmk63ac1q',
  '62_qjwt4ovfewgsic6eddu8',
  '65_qun1sri6mrwnslyiza3g',
  '9_n1mgcfnxwdkelgnifdcx',
  '18_tjl3wcu2j7txbbnfxqy0',
  '68_bl72ji7ckwyxesmw1xo0',
  '19_dnrduspu8bzi7we1tebh',
]);

const VERCEL_IMAGE_WIDTHS = [128, 256, 384, 640, 750, 828, 1080, 1200] as const;

function normalizeMigratedUrl(url: string): string {
  const match = url.match(/^\/storage\/migrated\/([^/?#]+)\.png([?#].*)?$/i);
  if (match && CONVERTED_MIGRATED_WEBP_STEMS.has(match[1])) {
    return `/storage/migrated/${match[1]}.webp${match[2] || ''}`;
  }
  return url;
}

function canUseVercelImageOptimizer(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  if (!host || host === 'localhost' || host === '127.0.0.1' || window.location.protocol === 'file:') {
    return false;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  return true;
}

function pickVercelImageWidth(requested: number): number {
  const target = requested <= 200 ? requested * 2 : requested;
  return VERCEL_IMAGE_WIDTHS.find((w) => w >= target) ?? 1200;
}

function toVercelStorageUrl(url: string, width?: number): string {
  const normalized = normalizeMigratedUrl(url);
  if (
    normalized.startsWith('/storage/') &&
    width &&
    width > 0 &&
    !normalized.toLowerCase().endsWith('.svg') &&
    canUseVercelImageOptimizer()
  ) {
    const w = pickVercelImageWidth(width);
    return `/_vercel/image?url=${encodeURIComponent(normalized)}&w=${w}&q=85`;
  }
  return normalized;
}

const LOGO_URL_REGEX = /(?:^|\/)(?:icon\.png|favicon\.[^/?#]+|admin_(?:home)?logo\/|(?:7[0-9]|8[0-9])_)|(?:logo|crest|badge|emblem|shield)/i;

/**
 * Identifies whether an image URL points to a club/team/app logo so it is never compressed or downscaled.
 */
export const isLogoUrl = (url: string | undefined | null): boolean => {
  if (!url) return false;
  return LOGO_URL_REGEX.test(url);
};

/**
 * Image URL resolution utility.
 * Prioritizes local/Firestore storage (/storage/migrated/...) over Cloudinary.
 * Uses Vercel Image Optimization for /storage/... URLs when width is specified in production.
 */
export const getOptimizedImage = (url: string | undefined | null, width?: number) => {
  if (!url) return '';

  // 1. Local storage URLs: normalize converted WebPs and resize via Vercel Image Optimization when applicable
  if (url.startsWith('/storage/')) {
    return toVercelStorageUrl(url, width);
  }
  if (url.startsWith('/api/images/')) {
    return url;
  }

  // 2. Pass-through for data URLs, blobs, and non-Cloudinary assets
  if (
    url.startsWith('/') ||
    url.startsWith('data:') || 
    url.startsWith('blob:') || 
    url.endsWith('.svg') ||
    url.includes('firebasestorage.googleapis.com') ||
    url.includes('storage.googleapis.com') ||
    url.includes('wikimedia.org') ||
    url.includes('wikipedia.org') ||
    url.includes('ui-avatars.com') ||
    url.includes('lh3.googleusercontent.com')
  ) {
    return url;
  }

  // 3. If it's a legacy Cloudinary URL, dynamically load the map and resolve if cached
  if (url.includes('cloudinary.com')) {
    ensureCloudinaryMapLoaded();
    if (cloudinaryMapCache?.[url]) {
      return toVercelStorageUrl(cloudinaryMapCache[url], width);
    }

    // Try finding by path segment (without query or transformations)
    const parts = url.split('/upload/');
    if (parts.length === 2) {
      let cleanPath = parts[1];
      const pathSegments = cleanPath.split('/');
      // Remove transformation tokens if any
      if (pathSegments.length > 1 && (pathSegments[0].includes('q_auto') || pathSegments[0].includes('f_auto') || pathSegments[0].includes('w_') || pathSegments[0].startsWith('c_'))) {
        cleanPath = pathSegments.slice(1).join('/');
      }
      // Strip version number (e.g. v1783876135/...)
      const withoutV = cleanPath.replace(/^v\d+\//, '');
      if (cloudinaryMapCache?.[withoutV]) {
        return toVercelStorageUrl(cloudinaryMapCache[withoutV], width);
      }

      // Never compress or downscale logos
      if (isLogoUrl(url) || isLogoUrl(withoutV)) {
        return url;
      }

      // Fast WebP/AVIF auto-format + responsive width for non-logo images
      const transforms = ['f_auto', 'q_auto:good', 'dpr_auto'];
      if (width && width > 0) {
        transforms.push(`w_${width}`, 'c_limit');
      }
      return `${parts[0]}/upload/${transforms.join(',')}/${cleanPath}`;
    }
  }

  // 4. Return URL directly
  return url;
};
