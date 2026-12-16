import { CLOUDINARY_TO_FIRESTORE_MAP } from './cloudinaryToFirestoreMap';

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
 * Strictly preserves logos untouched while optimizing non-logo images for fast delivery.
 */
const WEBP_MIGRATED_OVERRIDES: Record<string, string> = {
  '/storage/migrated/9_n1mgcfnxwdkelgnifdcx.png': '/storage/migrated/9_n1mgcfnxwdkelgnifdcx.webp',
  '/storage/migrated/18_tjl3wcu2j7txbbnfxqy0.png': '/storage/migrated/18_tjl3wcu2j7txbbnfxqy0.webp',
  '/storage/migrated/19_dnrduspu8bzi7we1tebh.png': '/storage/migrated/19_dnrduspu8bzi7we1tebh.webp',
  '/storage/migrated/40_savueq2a5k1qmk63ac1q.png': '/storage/migrated/40_savueq2a5k1qmk63ac1q.webp',
  '/storage/migrated/62_qjwt4ovfewgsic6eddu8.png': '/storage/migrated/62_qjwt4ovfewgsic6eddu8.webp',
  '/storage/migrated/65_qun1sri6mrwnslyiza3g.png': '/storage/migrated/65_qun1sri6mrwnslyiza3g.webp',
  '/storage/migrated/66_isgeggipdo1djeoyxu98.png': '/storage/migrated/66_isgeggipdo1djeoyxu98.webp',
  '/storage/migrated/68_bl72ji7ckwyxesmw1xo0.png': '/storage/migrated/68_bl72ji7ckwyxesmw1xo0.webp',
  '/storage/migrated/157_ixumezhpiucj4rztruzn.heic': '/storage/migrated/157_ixumezhpiucj4rztruzn.webp',
};

// Pre-compressed WebP siblings that already ship in public/ for the ad
// banners (301 KB -> 19.5 KB and 220 KB -> 19 KB). These are banners,
// not logos; /icon.png and every logo stay exactly as they are.
const LOCAL_WEBP_OVERRIDES: Record<string, string> = {
  '/nada_ad.png': '/nada_ad.png.webp',
  '/ads/ittihad-channel.png': '/ads/ittihad-channel.png.webp',
};

// Widths must match "images.sizes" in vercel.json, otherwise Vercel
// rejects the optimization request.
const VERCEL_IMAGE_SIZES = [320, 480, 640, 828, 1080, 1200];

/**
 * Route a non-logo image through Vercel Image Optimization so it is
 * resized to its display width and re-encoded as WebP on the CDN.
 * Production only: the /_vercel/image endpoint does not exist in local
 * dev. Logos never reach this helper. SafeImage falls back to the
 * original URL if optimization ever fails, so this cannot break images.
 */
const vercelOptimized = (url: string, width?: number): string => {
  if (!import.meta.env.PROD) return url;
  const target = width && width > 0 ? width : 828;
  const size =
    VERCEL_IMAGE_SIZES.find((s) => s >= target) ??
    VERCEL_IMAGE_SIZES[VERCEL_IMAGE_SIZES.length - 1];
  return `/_vercel/image?url=${encodeURIComponent(url)}&w=${size}&q=75`;
};

const isOptimizableRaster = (url: string): boolean =>
  /\.(png|jpe?g|webp|heic)(\?|#|$)/i.test(url);

export const getOptimizedImage = (url: string | undefined | null, width?: number) => {
  if (!url) return '';

  // Logos (including /icon.png) are always served exactly as-is.
  if (isLogoUrl(url)) {
    return url;
  }

  if (LOCAL_WEBP_OVERRIDES[url]) {
    return LOCAL_WEBP_OVERRIDES[url];
  }

  if (WEBP_MIGRATED_OVERRIDES[url]) {
    return vercelOptimized(WEBP_MIGRATED_OVERRIDES[url], width);
  }

  // 1. Local migrated photos: resize + WebP via Vercel instead of
  // serving the full-size original (many are 200-300 KB each).
  if (url.startsWith('/storage/')) {
    return isOptimizableRaster(url) ? vercelOptimized(url, width) : url;
  }
  if (url.startsWith('/api/images/')) {
    return url;
  }

  // 2. Firebase Storage photos (news uploads) get the same treatment;
  // other pass-through sources stay untouched.
  if (
    url.includes('firebasestorage.googleapis.com') ||
    url.includes('storage.googleapis.com')
  ) {
    return vercelOptimized(url, width);
  }
  if (
    url.startsWith('/') ||
    url.startsWith('data:') ||
    url.startsWith('blob:') ||
    url.endsWith('.svg') ||
    url.includes('wikimedia.org') ||
    url.includes('wikipedia.org') ||
    url.includes('ui-avatars.com') ||
    url.includes('lh3.googleusercontent.com')
  ) {
    return url;
  }

  // 3. If it's a legacy Cloudinary URL, resolve it to its local/Firestore storage equivalent
  if (url.includes('cloudinary.com')) {
    // Exact match check
    if (CLOUDINARY_TO_FIRESTORE_MAP[url]) {
      const mapped = CLOUDINARY_TO_FIRESTORE_MAP[url];
      return mapped.startsWith('/storage/') && isOptimizableRaster(mapped)
        ? vercelOptimized(mapped, width)
        : mapped;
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
      if (CLOUDINARY_TO_FIRESTORE_MAP[withoutV]) {
        const mapped = CLOUDINARY_TO_FIRESTORE_MAP[withoutV];
        return mapped.startsWith('/storage/') && isOptimizableRaster(mapped)
          ? vercelOptimized(mapped, width)
          : mapped;
      }

      // Never compress or downscale logos
      if (isLogoUrl(url) || isLogoUrl(withoutV)) {
        return url;
      }

      // Fast WebP/AVIF auto-format + responsive width for non-logo
      // images. Cap at 1080 when the caller gave no width so a
      // full-size original is never downloaded for a card/thumbnail.
      const transforms = ['f_auto', 'q_auto:good', 'dpr_auto'];
      transforms.push(`w_${width && width > 0 ? width : 1080}`, 'c_limit');
      return `${parts[0]}/upload/${transforms.join(',')}/${cleanPath}`;
    }
  }

  // 4. Return URL directly
  return url;
};
