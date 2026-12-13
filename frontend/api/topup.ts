// Vercel serverless function: POST /api/topup { address }. See server/topup.ts.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { topUp } from '../server/topup.js'; // ESM on Vercel: a relative import needs its extension

export default async function handler(req: IncomingMessage & { body?: { address?: unknown } }, res: ServerResponse) {
  res.setHeader('content-type', 'application/json');
  if (req.method !== 'POST') { res.statusCode = 405; res.end('{"error":"POST only"}'); return; }
  const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
  try {
    const out = await topUp(req.body?.address, ip);
    res.statusCode = out.status; res.end(JSON.stringify(out.body));
  } catch {
    res.statusCode = 502; res.end('{"error":"Could not reach Sepolia. Try again."}');
  }
}
