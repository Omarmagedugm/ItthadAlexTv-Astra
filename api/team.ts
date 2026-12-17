import teamDataHandler from '../server/teamDataHandler.js';

export default async function handler(req: any, res: any) {
  return teamDataHandler(req, res);
}
