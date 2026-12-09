import { handleIframeProxy, handleStreamProxy } from '../server/streamProxyHandler.js';

function getProxyType(req: any): string {
  const rawType = Array.isArray(req?.query?.type) ? req.query.type[0] : req?.query?.type;
  if (typeof rawType === 'string' && rawType.trim()) {
    return rawType.trim().toLowerCase();
  }
  try {
    const parsed = new URL(req?.url || '/', 'http://localhost');
    return (parsed.searchParams.get('type') || '').trim().toLowerCase();
  } catch {
    return '';
  }
}

export default async function handler(req: any, res: any) {
  const proxyType = getProxyType(req);

  switch (proxyType) {
    case 'iframe':
    case 'webview':
      return handleIframeProxy(req, res);
    case 'live':
    case 'm3u':
    case 'stream':
      return handleStreamProxy(req, res);
    default:
      return res.status(400).json({ error: 'Invalid proxy type' });
  }
}
