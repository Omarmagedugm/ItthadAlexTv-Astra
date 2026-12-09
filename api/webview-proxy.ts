import { handleIframeProxy } from '../server/streamProxyHandler.js';

export default async function handler(req: any, res: any) {
  return handleIframeProxy(req, res);
}
