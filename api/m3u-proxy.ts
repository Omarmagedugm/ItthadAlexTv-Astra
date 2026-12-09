import { handleStreamProxy } from '../server/streamProxyHandler.js';

export default async function handler(req: any, res: any) {
  return handleStreamProxy(req, res);
}
