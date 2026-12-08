import { Readable } from 'node:stream';
import { escapeHtml } from './htmlSafety.js';
import { safeFetchExternal, validateSafeExternalUrl } from './proxySecurity.js';

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

function getQueryParam(req: any, name: string): string | undefined {
  if (req?.query && req.query[name] !== undefined) {
    const val = req.query[name];
    if (Array.isArray(val)) return val[0];
    return typeof val === 'string' ? val : String(val);
  }

  const rawUrl = typeof req?.originalUrl === 'string' ? req.originalUrl : req?.url;
  if (typeof rawUrl === 'string') {
    try {
      const parsed = new URL(rawUrl, 'http://localhost');
      const value = parsed.searchParams.get(name);
      return value ?? undefined;
    } catch {
      return undefined;
    }
  }

  return undefined;
}

function sendResponse(
  res: any,
  statusCode: number,
  body: string,
  contentType = 'text/plain; charset=utf-8'
) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', contentType);
  res.end(body);
}

function sendJson(res: any, statusCode: number, payload: unknown) {
  sendResponse(res, statusCode, JSON.stringify(payload), 'application/json; charset=utf-8');
}

function buildProxiedStreamUrl(
  resolvedUri: string,
  options: { referer?: string; origin?: string; ua?: string }
): string {
  const params = new URLSearchParams({ url: resolvedUri });
  if (options.referer) params.set('referer', options.referer);
  if (options.origin) params.set('origin', options.origin);
  if (options.ua) params.set('ua', options.ua);
  return `/api/m3u-proxy?${params.toString()}`;
}

export function rewriteM3uPlaylist(
  playlistText: string,
  baseUrl: string,
  options: { referer?: string; origin?: string; ua?: string } = {}
): string {
  const lines = playlistText.split(/\r?\n/);
  const rewrittenLines: string[] = [];

  for (const line of lines) {
    const trimmedLine = line.trim();
    if (!trimmedLine) {
      rewrittenLines.push(line);
      continue;
    }

    // Rewrite URI attributes inside HLS tags (#EXT-X-KEY, #EXT-X-MAP, #EXT-X-MEDIA, #EXT-X-PART, #EXT-X-I-FRAME-STREAM-INF, etc.)
    if (trimmedLine.startsWith('#')) {
      if (/URI=/i.test(trimmedLine)) {
        const rewrittenTag = trimmedLine.replace(
          /URI=(?:"([^"]+)"|'([^']+)'|([^,\s]+))/gi,
          (match, doubleQuoted, singleQuoted, unquoted) => {
            const rawUri = doubleQuoted ?? singleQuoted ?? unquoted;
            if (!rawUri) return match;
            try {
              const resolvedUri = new URL(rawUri, baseUrl).href;
              const proxiedUri = buildProxiedStreamUrl(resolvedUri, options);
              return `URI="${proxiedUri}"`;
            } catch {
              return match;
            }
          }
        );
        rewrittenLines.push(rewrittenTag);
      } else {
        rewrittenLines.push(line);
      }
      continue;
    }

    // Non-tag line: nested sub-playlist (.m3u8) or segment (.ts, .m4s, .mp4, .aac)
    try {
      const resolvedUri = new URL(trimmedLine, baseUrl).href;
      rewrittenLines.push(buildProxiedStreamUrl(resolvedUri, options));
    } catch {
      rewrittenLines.push(line);
    }
  }

  return rewrittenLines.join('\n');
}

function safeDecodeUrl(raw: string): string {
  let current = raw.trim();
  // Decode once if it looks percent-encoded (without corrupting URLs that carry valid encoded segments)
  if (/^https?%3A%2F%2F/i.test(current)) {
    try {
      current = decodeURIComponent(current).trim();
    } catch {
      // keep raw
    }
  }
  return current;
}

function pipeWebStream(webBody: ReadableStream<Uint8Array>, res: any) {
  const nodeStream = Readable.fromWeb(webBody as any);
  nodeStream.on('error', () => {
    if (!res.writableEnded) {
      res.end();
    }
  });
  nodeStream.pipe(res);
}

/**
 * Dedicated M3U & Live Stream Proxy:
 * - Routes requests server-side (bypasses viewer-country geo-blocks when accessible from server region)
 * - Bypasses CORS, anti-embedding, and Referer/Hotlink restrictions
 * - Rewrites nested M3U8 playlists, encryption keys (#EXT-X-KEY), and init maps (#EXT-X-MAP)
 */
export async function streamProxyHandler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, Content-Type');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  try {
    const rawTarget = getQueryParam(req, 'url');
    if (!rawTarget || typeof rawTarget !== 'string') {
      return sendJson(res, 400, { error: 'Missing url query parameter' });
    }

    const targetUrl = safeDecodeUrl(rawTarget);
    const parsedTarget = await validateSafeExternalUrl(targetUrl);
    if (!parsedTarget) {
      return sendJson(res, 400, { error: 'Invalid or blocked stream URL' });
    }

    const customRefererParam = getQueryParam(req, 'referer')?.trim();
    const customOriginParam = getQueryParam(req, 'origin')?.trim();
    const customUaParam = getQueryParam(req, 'ua')?.trim();

    let customReferer = parsedTarget.origin + '/';
    let customOrigin = parsedTarget.origin;

    if (customRefererParam) {
      try {
        const refUrl = new URL(customRefererParam);
        if (refUrl.protocol === 'http:' || refUrl.protocol === 'https:') {
          customReferer = refUrl.href;
          customOrigin = refUrl.origin;
        }
      } catch {
        // fallback to target origin
      }
    }

    if (customOriginParam) {
      try {
        const origUrl = new URL(customOriginParam);
        if (origUrl.protocol === 'http:' || origUrl.protocol === 'https:') {
          customOrigin = origUrl.origin;
        }
      } catch {
        // fallback
      }
    }

    const fetchHeaders: Record<string, string> = {
      'User-Agent': customUaParam || DEFAULT_UA,
      'Referer': customReferer,
      'Origin': customOrigin,
      'Accept': '*/*',
      'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
      'Accept-Encoding': 'identity',
    };

    const rangeHeader = req?.headers?.range;
    if (typeof rangeHeader === 'string' && rangeHeader) {
      fetchHeaders['Range'] = rangeHeader;
    }

    const fetched = await safeFetchExternal(
      parsedTarget.href,
      {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers: fetchHeaders,
      },
      5,
      20000
    );

    if (!fetched) {
      return sendJson(res, 502, { error: 'Blocked redirect or unreachable stream URL' });
    }

    const { response, finalUrl } = fetched;
    if (!response.ok && response.status !== 206) {
      console.warn(`[M3U Proxy] Origin server returned status ${response.status} for ${targetUrl}`);
      return sendResponse(res, response.status, `Stream origin responded with HTTP ${response.status}`);
    }

    const contentType = response.headers.get('content-type') || '';
    const lowerCt = contentType.toLowerCase();
    const finalPathnameLower = (() => {
      try {
        return new URL(finalUrl).pathname.toLowerCase();
      } catch {
        return parsedTarget.pathname.toLowerCase();
      }
    })();

    const isM3uHint =
      lowerCt.includes('mpegurl') ||
      lowerCt.includes('application/x-mpegurl') ||
      lowerCt.includes('application/vnd.apple.mpegurl') ||
      finalPathnameLower.endsWith('.m3u8') ||
      finalPathnameLower.endsWith('.m3u') ||
      targetUrl.toLowerCase().includes('.m3u8') ||
      targetUrl.toLowerCase().includes('.m3u');

    if (isM3uHint && req.method !== 'HEAD') {
      const text = await response.text();
      if (text.includes('#EXTM3U') || text.includes('#EXTINF')) {
        const rewrittenPlaylist = rewriteM3uPlaylist(text, finalUrl, {
          referer: customRefererParam,
          origin: customOriginParam,
          ua: customUaParam,
        });
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        return res.end(rewrittenPlaylist);
      }

      // If upstream returned an HTML/error page for an M3U8 URL, return a clear error rather than corrupt HTML as M3U8
      if (lowerCt.includes('text/html') || text.trimStart().startsWith('<')) {
        return sendJson(res, 502, { error: 'Upstream returned HTML instead of an HLS playlist' });
      }

      return sendResponse(res, 200, text, contentType || 'text/plain; charset=utf-8');
    }

    // Binary media segment (.ts, .m4s, .mp4, .aac, encryption key)
    res.statusCode = response.status;
    res.setHeader('Content-Type', contentType || 'application/octet-stream');

    const contentLength = response.headers.get('content-length');
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }
    const contentRange = response.headers.get('content-range');
    if (contentRange) {
      res.setHeader('Content-Range', contentRange);
    }
    const acceptRanges = response.headers.get('accept-ranges');
    res.setHeader('Accept-Ranges', acceptRanges || 'bytes');

    const cacheControl = response.headers.get('cache-control');
    if (cacheControl && !finalPathnameLower.endsWith('.m3u8')) {
      res.setHeader('Cache-Control', cacheControl);
    } else {
      res.setHeader('Cache-Control', 'no-cache');
    }

    if (req.method === 'HEAD' || !response.body) {
      return res.end();
    }

    return pipeWebStream(response.body as any, res);
  } catch (err: any) {
    console.error('[M3U Proxy] Internal error:', err);
    if (!res.headersSent) {
      return sendJson(res, 500, { error: err?.message || 'Stream proxy failed' });
    }
    if (!res.writableEnded) {
      res.end();
    }
  }
}

/**
 * IFrame & WebView anti-embedding bypass proxy:
 * Strips X-Frame-Options, CSP frame-ancestors, and bypasses common JS framebusters.
 */
export async function iframeProxyHandler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  try {
    const rawUrl = getQueryParam(req, 'url');
    if (!rawUrl || typeof rawUrl !== 'string') {
      return sendResponse(res, 400, 'Invalid url parameter');
    }

    const targetUrl = safeDecodeUrl(rawUrl);
    if (!targetUrl.startsWith('http')) {
      return sendResponse(res, 400, 'Invalid url parameter');
    }

    const parsed = await validateSafeExternalUrl(targetUrl);
    if (!parsed) {
      return sendResponse(res, 400, 'Invalid or blocked url parameter');
    }

    const fetched = await safeFetchExternal(parsed.href, {
      headers: {
        'User-Agent': DEFAULT_UA,
        'Referer': parsed.origin + '/',
        'Origin': parsed.origin,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
      },
    });

    if (!fetched) {
      return sendResponse(res, 502, 'Blocked redirect or unreachable URL');
    }

    const { response: resp, finalUrl } = fetched;
    const contentType = resp.headers.get('content-type') || '';

    if (!contentType.includes('text/html')) {
      res.statusCode = resp.status;
      res.setHeader('Content-Type', contentType || 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (resp.body) {
        return pipeWebStream(resp.body as any, res);
      }
      return res.end();
    }

    let html = await resp.text();

    // Bypass common JavaScript framebusters
    html = html.replace(/if\s*\(\s*(?:top|window\.top)\s*!==?\s*(?:self|window\.self)\s*\)/gi, 'if (false)');
    html = html.replace(/(?:top|window\.top)\.location\s*=\s*(?:self|window\.self)\.location/gi, '/* framebuster bypassed */');
    html = html.replace(/(?:top|window\.top)\.location\.href\s*=\s*(?:self|window\.self)\.location\.href/gi, '/* framebuster bypassed */');

    // Inject base tag so relative assets resolve against final origin
    const baseTag = `<base href="${escapeHtml(finalUrl)}">`;
    if (html.includes('<head>')) {
      html = html.replace('<head>', `<head>${baseTag}`);
    } else if (html.includes('<head ')) {
      html = html.replace(/<head([^>]*)>/i, `<head$1>${baseTag}`);
    } else if (html.includes('<html>')) {
      html = html.replace('<html>', `<html><head>${baseTag}</head>`);
    } else {
      html = `${baseTag}${html}`;
    }

    if (typeof res.removeHeader === 'function') {
      res.removeHeader('X-Frame-Options');
    }
    res.setHeader('Content-Security-Policy', 'sandbox allow-scripts allow-forms allow-popups allow-presentation');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return sendResponse(res, 200, html, 'text/html; charset=utf-8');
  } catch (e: any) {
    console.error('[WebView Proxy] Failed to proxy site:', e);
    return sendResponse(res, 500, e?.message || 'WebView proxy failed');
  }
}
