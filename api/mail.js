// The links at the bottom of Smith's personal mails.
// POST /api/mail?b=<token>: this person wants a call back. Used by the button on /hazara.
// POST /api/mail?t=<token>: take this address off the list. Used by the button on /hasar and by the "unsubscribe" button of the mail apps (List-Unsubscribe-Post, a form body).
// GET /api/mail?w=<token>: note that the WhatsApp link was pressed, then open WhatsApp. It opens even when the note fails.
// GET never removes anybody: link scanners open every link in a mail.
import { send, clip, rateLimited, clientIp, forward } from './_lib.js';

const TOKEN_RE = /^[a-f0-9]{12}$/;
const WHATSAPP = `https://wa.me/972552854148?text=${encodeURIComponent('היי סמית, קיבלתי ממך מייל')}`;
const go = (res, to) => { res.statusCode = 302; res.setHeader('location', to); res.setHeader('cache-control', 'no-store'); res.end(); };

export default async function handler(req, res) {
  const q = new URL(req.url, 'http://x').searchParams, t = clip(q.get('t'), 12), w = clip(q.get('w'), 12), b = clip(q.get('b'), 12);
  if (req.method === 'GET' || req.method === 'HEAD') {
    if (t) return go(res, `/hasar?t=${encodeURIComponent(t)}`);
    if (req.method === 'GET' && TOKEN_RE.test(w) && !rateLimited(`mail-w:${clientIp(req)}`, 20)) {
      try { await forward('/api/landing/mail', { stage: 'whatsapp', token: w }, 3000); } catch (err) { console.error(`[mail] upstream unreachable: ${err?.name || 'Error'}`); }
    }
    return go(res, WHATSAPP);
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
  const stage = b ? 'back' : 'unsub', token = b || t;
  if (!TOKEN_RE.test(token)) return send(res, 400, { error: 'invalid_token' });
  // The mail apps send every removal from a few addresses of their own, so the limit is wide
  if (rateLimited(`mail-t:${clientIp(req)}`, 60)) return send(res, 429, { error: 'rate_limited' });
  let r;
  try { r = await forward('/api/landing/mail', { stage, token }); } catch (err) {
    console.error(`[mail] upstream unreachable: ${err?.name || 'Error'}`);
    return send(res, 502, { error: 'upstream_unavailable' });
  }
  if (r.status === 200 && r.body?.ok === true) return send(res, 200, { ok: true });
  if (r.status === 400) return send(res, 400, { error: 'invalid_token' });
  console.error(`[mail] upstream answered ${r.status}`);
  return send(res, 502, { error: 'upstream_unavailable' });
}
