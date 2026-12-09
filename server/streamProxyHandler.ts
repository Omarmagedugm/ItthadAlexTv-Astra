import { Readable } from 'node:stream';
import { escapeHtml } from './htmlSafety.js';
import { safeFetchExternal, validateSafeExternalUrl } from './proxySecurity.js';

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

function normalizeQueryUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (/^https?%3a/i.test(trimmed)) {
    try {
      return decodeURIComponent(trimmed).trim();
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

function getQueryString(req: any, key: string): string {
  const val = req?.query?.[key];
  if (Array.isArray(val)) return typeof val[0] === 'string' ? val[0].trim() : '';
  return typeof val === 'string' ? val.trim() : '';
}

function buildProxySegmentUrl(
  resolvedUri: string,
  refererParam: string,
  uaParam: string
): string {
  const params = new URLSearchParams({ url: resolvedUri });
  if (refererParam) params.set('referer', refererParam);
  if (uaParam) params.set('ua', uaParam);
  return `/api/m3u-proxy?${params.toString()}`;
}

function rewriteM3uPlaylist(
  text: string,
  baseUrl: string,
  refererParam: string,
  uaParam: string
): string {
  const lines = text.split(/\r?\n/);
  const rewrittenLines: string[] = [];

  for (const line of lines) {
    const trimmedLine = line.trim();
    if (!trimmedLine) {
      rewrittenLines.push(line);
      continue;
    }

    if (trimmedLine.startsWith('#')) {
      if (trimmedLine.includes('URI=')) {
        const rewrittenTag = trimmedLine.replace(
          /URI=(?:"([^"]+)"|'([^']+)'|([^,\s]+))/g,
          (match, dqUri, sqUri, bareUri) => {
            const uriValue = dqUri || sqUri || bareUri || '';
            if (!uriValue || uriValue.startsWith('data:') || uriValue.startsWith('skd://')) {
              return match;
            }
            try {
              const resolvedUri = new URL(uriValue, baseUrl).href;
              return `URI="${buildProxySegmentUrl(resolvedUri, refererParam, uaParam)}"`;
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

    try {
      const resolvedUri = new URL(trimmedLine, baseUrl).href;
      rewrittenLines.push(buildProxySegmentUrl(resolvedUri, refererParam, uaParam));
    } catch {
      rewrittenLines.push(line);
    }
  }

  return rewrittenLines.join('\n');
}

function pipeWebStreamToResponse(body: ReadableStream<Uint8Array>, req: any, res: any) {
  const nodeStream = Readable.fromWeb(body as any);
  let closed = false;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    try {
      nodeStream.destroy();
    } catch {
      // ignore destroy errors
    }
  };

  req?.on?.('close', cleanup);
  res?.on?.('close', cleanup);

  nodeStream.on('error', (err) => {
    console.warn('[M3U Proxy] Upstream stream error:', err?.message || err);
    cleanup();
    if (!res.headersSent) {
      res.status(502).json({ error: 'Upstream stream interrupted' });
    } else if (!res.writableEnded) {
      res.end();
    }
  });

  nodeStream.pipe(res);
}

/**
 * Dedicated M3U & Live Stream Proxy:
 * Hides original stream domain, bypasses anti-embedding, CORS, and hotlinking restrictions
 */
export async function handleStreamProxy(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  try {
    const targetUrl = normalizeQueryUrl(req?.query?.url);
    if (!targetUrl) {
      return res.status(400).json({ error: 'Missing url query parameter' });
    }

    const parsedTarget = await validateSafeExternalUrl(targetUrl);
    if (!parsedTarget) {
      return res.status(400).json({ error: 'Invalid or blocked stream URL' });
    }

    const refererParam = getQueryString(req, 'referer');
    const originParam = getQueryString(req, 'origin');
    const uaParam = getQueryString(req, 'ua');

    const buildHeaders = (withOriginReferer: boolean): Record<string, string> => {
      const headers: Record<string, string> = {
        'User-Agent': uaParam || DEFAULT_USER_AGENT,
        Accept: '*/*',
        'Accept-Language': 'ar,en-US,en;q=0.9',
        'Accept-Encoding': 'identity',
      };

      if (refererParam) {
        headers['Referer'] = refererParam;
        try {
          headers['Origin'] = originParam || new URL(refererParam).origin;
        } catch {
          if (originParam) headers['Origin'] = originParam;
        }
      } else if (withOriginReferer) {
        headers['Referer'] = parsedTarget.origin + '/';
        headers['Origin'] = originParam || parsedTarget.origin;
      }

      if (req?.headers?.range) {
        headers['Range'] = String(req.headers.range);
      }
      return headers;
    };

    const method = req.method === 'HEAD' ? 'HEAD' : 'GET';
    let fetched = await safeFetchExternal(
      parsedTarget.href,
      { method, headers: buildHeaders(true) },
      4,
      14000
    );

    // If upstream blocked Origin/Referer (401/403) and no custom referer was explicitly specified, retry clean without Referer/Origin
    if (
      fetched &&
      !refererParam &&
      (fetched.response.status === 401 || fetched.response.status === 403)
    ) {
      try {
        await fetched.response.body?.cancel();
      } catch {
        // ignore cancel error
      }
      const cleanFetched = await safeFetchExternal(
        parsedTarget.href,
        { method, headers: buildHeaders(false) },
        4,
        14000
      );
      if (cleanFetched) {
        fetched = cleanFetched;
      }
    }

    if (!fetched) {
      return res.status(502).json({ error: 'Blocked redirect or unreachable stream URL' });
    }

    const { response, finalUrl } = fetched;

    if (!response.ok && response.status !== 206) {
      console.warn(`[M3U Proxy] Origin server returned status ${response.status} for ${targetUrl}`);
      try {
        await response.body?.cancel();
      } catch {
        // ignore cancel error
      }
      return res.status(response.status).json({
        error: `Stream origin responded with HTTP ${response.status}`,
      });
    }

    if (method === 'HEAD') {
      const headType = response.headers.get('content-type');
      if (headType) res.setHeader('Content-Type', headType);
      return res.status(response.status).end();
    }

    const contentType = response.headers.get('content-type') || '';
    const lowerCt = contentType.toLowerCase();
    const lowerFinal = finalUrl.toLowerCase();
    const lowerTarget = targetUrl.toLowerCase();

    const maybeM3U =
      lowerCt.includes('mpegurl') ||
      lowerFinal.includes('.m3u8') ||
      lowerFinal.includes('.m3u') ||
      lowerTarget.includes('.m3u8') ||
      lowerTarget.includes('.m3u');

    const isExplicitHtml = lowerCt.includes('text/html') || lowerCt.includes('application/xhtml');

    // If upstream returned an HTML page (e.g. anti-bot block or webpage instead of stream), do not feed HTML to hls.js as 200
    if (isExplicitHtml) {
      const preview = await response.text().catch(() => '');
      const trimmedPreview = preview.trimStart();
      if (trimmedPreview.startsWith('#EXTM3U') || trimmedPreview.includes('#EXT-X-')) {
        const rewrittenPlaylist = rewriteM3uPlaylist(preview, finalUrl, refererParam, uaParam);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        return res.status(200).send(rewrittenPlaylist);
      }
      return res.status(502).json({
        error: 'Upstream returned an HTML page instead of a media stream',
      });
    }

    if (maybeM3U) {
      const arrayBuf = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);

      // Verify first bytes aren't MPEG-TS binary (0x47 sync byte) or MP4/media binary before treating as text playlist
      const headText = buffer.subarray(0, Math.min(buffer.length, 4096)).toString('utf8');
      const isTextPlaylist =
        headText.includes('#EXTM3U') ||
        headText.includes('#EXT-X-') ||
        headText.includes('#EXTINF');

      if (isTextPlaylist) {
        const text = buffer.toString('utf8');
        const rewrittenPlaylist = rewriteM3uPlaylist(text, finalUrl, refererParam, uaParam);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        return res.status(200).send(rewrittenPlaylist);
      }

      // It had .m3u/.m3u8 in path or header, but returned raw binary segment/media — forward cleanly
      res.status(response.status);
      res.setHeader(
        'Content-Type',
        contentType && !lowerCt.includes('mpegurl') ? contentType : 'video/mp2t'
      );
      res.setHeader('Content-Length', String(buffer.length));
      return res.send(buffer);
    }

    // Binary stream (video segment .ts, video file .mp4, encryption key, etc.)
    res.status(response.status);
    res.setHeader('Content-Type', contentType || 'application/octet-stream');

    // Only forward Content-Length if Node fetch did not transparently decompress an encoded body
    const contentEncoding = response.headers.get('content-encoding');
    const contentLength = response.headers.get('content-length');
    if (contentLength && !contentEncoding) {
      res.setHeader('Content-Length', contentLength);
    }
    const contentRange = response.headers.get('content-range');
    if (contentRange) {
      res.setHeader('Content-Range', contentRange);
    }
    const acceptRanges = response.headers.get('accept-ranges');
    res.setHeader('Accept-Ranges', acceptRanges || 'bytes');

    if (response.body) {
      pipeWebStreamToResponse(response.body as ReadableStream<Uint8Array>, req, res);
    } else {
      res.end();
    }
  } catch (err: any) {
    console.error('[M3U Proxy] Internal error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: err?.message || 'Stream proxy failed' });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}

function renderIframeErrorHtml(title: string, message: string, targetUrl?: string): string {
  const safeLink = targetUrl ? escapeHtml(targetUrl) : '';
  return `<!doctype html>
<html dir="rtl" lang="ar">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #020617; color: #f8fafc; font-family: system-ui, -apple-system, sans-serif; text-align: center; padding: 20px; box-sizing: border-box; }
    .card { max-width: 380px; background: rgba(15, 23, 42, 0.9); border: 1px solid rgba(255,255,255,0.1); border-radius: 16px; padding: 22px; }
    h3 { margin: 0 0 8px; font-size: 16px; color: #fbbf24; }
    p { margin: 0; font-size: 13px; line-height: 1.7; color: #cbd5e1; }
    a { display: inline-block; margin-top: 14px; padding: 9px 16px; border-radius: 10px; background: #059669; color: #fff; text-decoration: none; font-size: 12px; font-weight: 700; }
  </style>
</head>
<body>
  <div class="card">
    <h3>${escapeHtml(title)}</h3>
    <p>${escapeHtml(message)}</p>
    ${safeLink ? `<a href="${safeLink}" target="_blank" rel="noopener noreferrer">فتح المصدر في نافذة جديدة</a>` : ''}
  </div>
</body>
</html>`;
}

/**
 * IFrame & WebView anti-embedding bypass proxy
 * Strips X-Frame-Options, Content-Security-Policy frame-ancestors, and bypasses JS framebusters
 */
export async function handleIframeProxy(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const targetUrl = normalizeQueryUrl(req?.query?.url);
  if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
    return res.status(400).send('Invalid url parameter');
  }

  try {
    const parsed = await validateSafeExternalUrl(targetUrl);
    if (!parsed) {
      return res.status(400).send('Invalid or blocked url parameter');
    }

    const fetched = await safeFetchExternal(
      parsed.href,
      {
        headers: {
          'User-Agent': DEFAULT_USER_AGENT,
          Referer: parsed.origin + '/',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'ar,en-US,en;q=0.9',
          'Accept-Encoding': 'identity',
        },
      },
      4,
      14000
    );

    if (!fetched) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res
        .status(502)
        .send(
          renderIframeErrorHtml(
            'تعذر الاتصال بالموقع عبر البروكسي',
            'انتهت مهلة الاتصال أو تعذر الوصول إلى رابط البث المطلوب.',
            parsed.href
          )
        );
    }

    const { response: resp, finalUrl } = fetched;
    const contentType = resp.headers.get('content-type') || '';

    if (!resp.ok) {
      try {
        await resp.body?.cancel();
      } catch {
        // ignore cancel
      }
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res
        .status(502)
        .send(
          renderIframeErrorHtml(
            `رفض الموقع المصدر الطلب (${resp.status})`,
            'قد يفرض الموقع حماية Cloudflare أو يمنع الوصول من الخوادم الوسيطة. يمكنك تجربة التشغيل المباشر بدون بروكسي.',
            finalUrl
          )
        );
    }

    // Non-HTML (video/audio/stream/image): pass through directly
    if (!contentType.toLowerCase().includes('text/html') && !contentType.toLowerCase().includes('application/xhtml')) {
      res.setHeader('Content-Type', contentType || 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      const contentEncoding = resp.headers.get('content-encoding');
      const contentLength = resp.headers.get('content-length');
      if (contentLength && !contentEncoding) {
        res.setHeader('Content-Length', contentLength);
      }
      if (resp.body) {
        return pipeWebStreamToResponse(resp.body as ReadableStream<Uint8Array>, req, res);
      }
      return res.end();
    }

    let html = await resp.text();

    // Strip meta tags that restrict framing inside the browser
    html = html.replace(/<meta[^>]+http-equiv=["']?(?:X-Frame-Options|Content-Security-Policy)["']?[^>]*>/gi, '');

    // Bypass common JavaScript framebusters
    html = html.replace(/if\s*\(\s*(?:top|window\.top)\s*!==?\s*(?:self|window\.self)\s*\)/gi, 'if (false)');
    html = html.replace(/if\s*\(\s*(?:self|window\.self)\s*!==?\s*(?:top|window\.top)\s*\)/gi, 'if (false)');
    html = html.replace(/(?:top|window\.top)\.location\s*=\s*(?:self|window\.self)\.location/gi, '/* framebuster bypassed */');
    html = html.replace(/(?:top|window\.top)\.location\.href\s*=\s*(?:self|window\.self)\.location\.href/gi, '/* framebuster bypassed */');

    // Inject base tag so relative links, images, stylesheets, scripts resolve from original site
    const baseTag = `<base href="${escapeHtml(finalUrl)}">`;
    if (html.includes('<head>')) {
      html = html.replace('<head>', `<head>${baseTag}`);
    } else if (/<head\s/i.test(html)) {
      html = html.replace(/<head([^>]*)>/i, `<head$1>${baseTag}`);
    } else if (/<html/i.test(html)) {
      html = html.replace(/<html([^>]*)>/i, `<html$1><head>${baseTag}</head>`);
    } else {
      html = `${baseTag}${html}`;
    }

    res.removeHeader('X-Frame-Options');
    res.setHeader('Content-Security-Policy', 'sandbox allow-scripts allow-forms allow-popups allow-presentation');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(200).send(html);
  } catch (e: any) {
    console.error('[WebView Proxy] Failed to proxy site:', e);
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res
        .status(502)
        .send(
          renderIframeErrorHtml(
            'تعذر تحميل الموقع عبر البروكسي',
            'حدث خطأ غير متوقع أثناء تحميل الصفحة. يمكنك المحاولة مرة أخرى أو التشغيل المباشر بدون بروكسي.',
            targetUrl
          )
        );
    }
  }
}
