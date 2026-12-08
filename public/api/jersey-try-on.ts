import { authenticateUser } from '../server/authMiddleware.js';
import { jerseyTryOnHandler } from '../server/jerseyTryOnHandler.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'method-not-allowed' });
  }

  return authenticateUser(req, res, async () => {
    return jerseyTryOnHandler(req, res);
  });
}
