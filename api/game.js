// /api/game: the competition game (/game). GET = where the live link between the screen and the phones is (a public address
// and a public key, by design). POST save / load = the state of the big screen, kept by the upstream so a refresh loses nothing.
import { send, readJson, forward, rateLimited, clientIp } from './_lib.js';

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const url = (process.env.GAME_RT_URL || '').trim(), key = (process.env.GAME_RT_KEY || '').trim();
    if (!url || !key) return send(res, 500, { error: 'server_misconfigured' });
    return send(res, 200, { url, key });
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  if (rateLimited(`game:${clientIp(req)}`, 90)) return send(res, 429, { error: 'rate_limited' });
  try {
    const b = await readJson(req, 64 * 1024);
    if (!['save', 'load'].includes(b.a) || !/^\d{4}$/.test(b.code) || !/^[a-z0-9]{16,40}$/.test(b.token)) return send(res, 400, { error: 'invalid_body' });
    const r = await forward('/api/landing/game', { a: b.a, code: b.code, token: b.token, ...(b.a === 'save' ? { state: b.state } : {}) });
    if (r.status === 200 && r.body?.ok) return send(res, 200, { ok: true, ...(b.a === 'load' ? { state: r.body.state } : {}) });
    if (r.status === 409) return send(res, 409, { error: 'taken' });
    if (r.status === 404) return send(res, 404, { error: 'not_found' });
    return send(res, 502, { error: 'upstream_unavailable' });
  } catch (err) {
    return send(res, err.status || 502, { error: err.code || 'upstream_unavailable' });
  }
}
