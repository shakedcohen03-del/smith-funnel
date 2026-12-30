// POST /api/funnel: the 7 question quiz on the home page (index.html). Passes the details on, server to server (./_lib.js),
// so the browser never sees the upstream address. Validation and the honeypot are upstream.
import { proxy } from './_lib.js';

const WHATSAPP = new Set(['sent', 'skipped', 'failed']);
export default async function handler(req, res) {
  return proxy(req, res, { name: 'funnel', path: '/api/funnel/lead', rateMax: 8, build: (payload) => ({ payload }), back: (b) => (WHATSAPP.has(b.whatsapp) ? { whatsapp: b.whatsapp } : {}) });
}
